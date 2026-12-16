/**
 * Discord Rich Presence: mostra su Discord «Sta giocando a Piattole» con cosa stai facendo.
 * Parla direttamente con il client Discord aperto sul PC (pipe locale discord-ipc-N): niente
 * rete, niente token. Se Discord non è aperto non succede niente e riprova ogni tanto.
 */
const net = require('node:net');
const crypto = require('node:crypto');

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
const OP_CLOSE = 2;

function pipePath(i) {
  if (process.platform === 'win32') return `\\\\?\\pipe\\discord-ipc-${i}`;
  const dir = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || '/tmp';
  return `${dir.replace(/\/$/, '')}/discord-ipc-${i}`;
}

function encode(op, data) {
  const json = Buffer.from(JSON.stringify(data), 'utf8');
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(json.length, 4);
  return Buffer.concat([head, json]);
}

function connectAny(i = 0) {
  return new Promise((resolve, reject) => {
    if (i > 9) return reject(new Error('Discord non è aperto'));
    const sock = net.createConnection(pipePath(i));
    sock.once('connect', () => resolve(sock));
    sock.once('error', () => connectAny(i + 1).then(resolve, reject));
  });
}

function createPresence(clientId) {
  let sock = null;
  let ready = false;
  let wanted = null; // ultima attività chiesta dal gioco, rimandata quando si riconnette
  let retry = null;
  let closed = false;

  const send = () => {
    if (!sock || !ready) return;
    sock.write(
      encode(OP_FRAME, {
        cmd: 'SET_ACTIVITY',
        args: { pid: process.pid, activity: wanted },
        nonce: crypto.randomUUID(),
      }),
    );
  };

  const schedule = () => {
    if (closed || retry) return;
    retry = setTimeout(() => {
      retry = null;
      void connect();
    }, 15000);
  };

  async function connect() {
    if (closed || sock) return;
    try {
      const s = await connectAny();
      sock = s;
      let buf = Buffer.alloc(0);
      s.on('data', (chunk) => {
        buf = Buffer.concat([buf, chunk]);
        while (buf.length >= 8) {
          const op = buf.readInt32LE(0);
          const len = buf.readInt32LE(4);
          if (buf.length < 8 + len) break;
          let msg = null;
          try {
            msg = JSON.parse(buf.subarray(8, 8 + len).toString('utf8'));
          } catch {}
          buf = buf.subarray(8 + len);
          if (op === OP_CLOSE) return s.destroy();
          if (msg && msg.evt === 'READY') {
            ready = true;
            send();
          }
        }
      });
      const drop = () => {
        if (sock === s) {
          sock = null;
          ready = false;
          schedule();
        }
      };
      s.on('close', drop);
      s.on('error', drop);
      s.write(encode(OP_HANDSHAKE, { v: 1, client_id: clientId }));
    } catch {
      schedule();
    }
  }

  void connect();

  return {
    /** activity: { details, state, startTimestamp, partySize, partyMax } oppure null per toglierla. */
    set(a) {
      if (!a) {
        wanted = null;
      } else {
        const act = {
          details: String(a.details || '').slice(0, 128) || undefined,
          state: String(a.state || '').slice(0, 128) || undefined,
          assets: { large_image: 'logo', large_text: 'Piattole' },
          instance: false,
        };
        if (a.startTimestamp) act.timestamps = { start: Math.floor(Number(a.startTimestamp)) };
        if (a.partySize && a.partyMax) act.party = { size: [Math.floor(a.partySize), Math.floor(a.partyMax)] };
        wanted = act;
      }
      send();
    },
    close() {
      closed = true;
      if (retry) clearTimeout(retry);
      if (sock) sock.destroy();
      sock = null;
    },
  };
}

module.exports = { createPresence };
