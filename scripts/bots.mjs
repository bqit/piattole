#!/usr/bin/env node
/**
 * Giocatori finti per provare da soli le partite affollate.
 *
 *   npm run bots -- ABCD 3        → 3 bot entrano nella stanza ABCD, si dichiarano pronti e giocano
 *   npm run bots -- ABCD 6 --idle → 6 bot che restano fermi (utile per vedere il tavolo a 8)
 *
 * I bot giocano a caso ma rispettano le regole: rifilano una carta, a volte bluffano,
 * a volte passano (se si può), altrimenti rispondono «vero» o «non vero».
 * Server: SERVER_URL (default http://localhost:3001).
 */
import { io } from 'socket.io-client';

const [code, countRaw, ...flags] = process.argv.slice(2);
if (!code || !/^[A-Za-z]{4}$/.test(code)) {
  console.error('Uso: npm run bots -- CODICE [quanti=1] [--idle]');
  process.exit(1);
}
const count = Math.min(7, Math.max(1, Number(countRaw ?? 1) || 1));
const idle = flags.includes('--idle');
const URL = process.env.SERVER_URL ?? 'http://localhost:3001';
const ANIMALS = ['cockroach', 'bat', 'toad', 'rat', 'fly', 'stinkbug', 'scorpion', 'spider'];
const NAMES = ['Topo Gigio', 'Nonna Pina', 'Er Baffo', 'Lucertola', 'Zio Tano', 'La Volpe', 'Mago Otto'];
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function bot(i) {
  const name = NAMES[i % NAMES.length];
  const socket = io(URL, { transports: ['websocket'] });
  let busy = false;
  let lastKey = '';

  const act = async (view) => {
    const g = view.game;
    if (idle || busy || view.phase !== 'playing' || !g) return;
    const me = view.meId;
    const t = g.transit;
    const key = `${g.activePlayerId}|${g.turnPhase}|${t?.serial}|${t?.toId}|${t?.peeked}|${view.myHand.length}|${view.log.length}`;
    if (key === lastKey) return;

    if (g.turnPhase === 'offer' && g.activePlayerId === me && view.myHand.length) {
      lastKey = key;
      busy = true;
      await wait(2200 + Math.random() * 1500);
      const card = pick(view.myHand);
      const to = pick(view.players.filter((p) => p.id !== me));
      const claim = Math.random() < 0.55 ? card.animal : pick(ANIMALS);
      socket.emit('card:offer', { cardId: card.id, toId: to.id, claim }, (r) => r.ok || console.log(`${name}: ${r.error}`));
      busy = false;
    } else if (t && t.toId === me) {
      lastKey = key;
      busy = true;
      await wait(2000 + Math.random() * 1500);
      if (t.peeked) {
        const targets = view.players.filter((p) => p.id !== me && !t.seenBy.includes(p.id));
        const claim = Math.random() < 0.5 && t.card ? t.card.animal : pick(ANIMALS);
        socket.emit('card:pass', { toId: pick(targets).id, claim }, (r) => r.ok || console.log(`${name}: ${r.error}`));
      } else if (t.canPass && Math.random() < 0.4) {
        socket.emit('card:peek', (r) => r.ok || console.log(`${name}: ${r.error}`));
      } else {
        socket.emit('card:challenge', { guess: Math.random() < 0.5 ? 'true' : 'false' }, (r) => r.ok || console.log(`${name}: ${r.error}`));
      }
      busy = false;
    }
  };

  socket.on('connect', () => {
    socket.emit('room:join', { name, code: code.toUpperCase() }, (r) => {
      if (!r.ok) {
        console.log(`${name}: non entro (${r.error})`);
        socket.close();
        return;
      }
      console.log(`${name} è entrato in ${code.toUpperCase()}`);
      socket.emit('room:ready', { ready: true }, () => {});
    });
  });
  socket.on('state:update', (view) => {
    if (view.phase === 'lobby' && !view.players.find((p) => p.id === view.meId)?.ready) {
      socket.emit('room:ready', { ready: true }, () => {});
    }
    void act(view);
  });
  return socket;
}

const sockets = [];
for (let i = 0; i < count; i++) {
  sockets.push(bot(i));
  await wait(250);
}
console.log(idle ? 'Bot fermi. Ctrl+C per farli uscire.' : 'Bot in gioco. Ctrl+C per farli uscire.');
process.on('SIGINT', () => {
  for (const s of sockets) s.emit('room:leave', () => {});
  setTimeout(() => process.exit(0), 300);
});
