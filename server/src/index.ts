import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server, type Socket } from 'socket.io';
import {
  ANIMAL_NAMES,
  BOT_LEVELS,
  BOT_LEVEL_NAMES,
  MAX_LOSE_COUNT,
  MIN_HAND_SIZE,
  MIN_LOSE_COUNT,
  effectiveHandSize,
  effectiveLoseCount,
  maxHandSizeFor,
  MAX_PLAYERS,
  MIN_PLAYERS,
  claimPhrase,
  isAnimal,
  isReaction,
  type ChatMessage,
  type ClientToServerEvents,
  type GameEvent,
  type Animal,
  type BotLevel,
  type Guess,
  type ServerToClientEvents,
  type Session,
  GAME_MODES,
  TURN_MS,
  TURN_MS_AWAY,
  MODE_NAMES,
  TURN_ORDER_NAMES,
  type GameMode,
  type TurnOrder,
  MAX_PASSWORD_LENGTH,
  NEEDS_PASSWORD,
  WRONG_PASSWORD,
  type RoomSummary,
} from '@piattole/shared';
import { decide } from './game/bot.ts';
import { challenge, giftCard, loseCountNow, mutateCard, offerCard, passCard, peekCard, setupGame, stealCard, timeoutTurn, type GameState } from './game/engine.ts';
import {
  addBot,
  addLog,
  addPlayer,
  humans,
  cleanChatText,
  cleanName,
  createRoom,
  describeResult,
  describeWinner,
  joinError,
  nameOf,
  newPlayer,
  notReady,
  playerChat,
  removePlayer,
  rooms,
  systemChat,
  takeChatSlot,
  type Room,
  type RoomPlayer,
} from './room.ts';
import { buildView } from './view.ts';

interface SocketData {
  playerId?: string;
  roomCode?: string;
}

type IO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;
type PSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

// PORT è quella che assegnano gli hosting (Render, Railway, Fly...)
const PORT = Number(process.env.PORT ?? process.env.SERVER_PORT ?? 3001);
const LOBBY_GRACE_MS = 45_000;
const ROOM_IDLE_MS = 30 * 60_000;

// ---------- static file server per la build del client (npm start) ----------
const here = fileURLToPath(new URL('.', import.meta.url));
const clientDist = [resolve(here, '../../client/dist'), resolve(here, '../client/dist')].find((p) => existsSync(p));
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const http = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  if (!clientDist) {
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Server di Piattole attivo. Il client gira su Vite (porta 5173).');
    return;
  }
  let file = normalize(join(clientDist, decodeURIComponent(url.pathname)));
  if (!file.startsWith(clientDist)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(clientDist, 'index.html');
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
});

const io: IO = new Server(http, { cors: { origin: true } });

// ---------- helpers ----------
function ctx(socket: PSocket): { room: Room; player: RoomPlayer } | null {
  const { roomCode, playerId } = socket.data;
  if (!roomCode || !playerId) return null;
  const room = rooms.get(roomCode);
  const player = room?.players.find((p) => p.id === playerId);
  return room && player ? { room, player } : null;
}

function playing(socket: PSocket): { room: Room; player: RoomPlayer; game: GameState } | null {
  const c = ctx(socket);
  if (!c || c.room.phase !== 'playing' || !c.room.game) return null;
  return { ...c, game: c.room.game };
}

/** Manda a ciascuno la sua vista, insieme all'evento che l'ha prodotta (se c'è). */
function broadcast(room: Room, event: GameEvent | null = null): void {
  scheduleTurnTimer(room, event);
  for (const p of room.players) {
    if (p.socketId) io.to(p.socketId).emit('state:update', buildView(room, p.id), event);
  }
  scheduleBot(room, event);
}

// ---------- bot ----------
/** Quanto aspetta un bot prima di muovere: il tempo delle animazioni sul client, più una pausa "umana". */
/** Quanto dura sul client l'animazione dell'evento: il timer del turno parte dopo. */
function animDelay(event: GameEvent | null): number {
  if (!event) return 0;
  switch (event.type) {
    case 'deal':
      return 2500 + event.order.length * 60;
    case 'offered':
    case 'passed':
      return 1400;
    case 'peeked':
      return 900;
    case 'resolved':
      return 3600;
    case 'stolen':
    case 'mutated':
      return 1300;
    case 'gifted':
      return 3000;
    case 'timeout':
      return 1800;
  }
}

/**
 * Timer del turno: se chi è di turno non gioca (anche perché è uscito o disconnesso), allo scadere
 * gli finisce davanti una carta e si passa a chi siede dopo. I bot non ne hanno bisogno.
 */
function scheduleTurnTimer(room: Room, event: GameEvent | null): void {
  if (room.turnTimer) clearTimeout(room.turnTimer);
  room.turnTimer = null;
  const g = room.game;
  // dopo «guarda», o per un aggiornamento senza mosse (chat, riconnessioni), il turno è lo stesso: il tempo continua
  if ((event?.type === 'peeked' || !event) && room.deadline && g && room.timedFor === g.activePlayerId + ':' + g.nextSerial + ':' + g.turnPhase) {
    const p = room.players.find((x) => x.id === g.activePlayerId);
    // chi si è disconnesso mentre toccava a lui ha poco tempo
    if (p && !p.connected && room.deadline - Date.now() > TURN_MS_AWAY) {
      room.deadline = Date.now() + TURN_MS_AWAY;
      room.turnMs = TURN_MS_AWAY;
    }
    arm(room, g, room.deadline - Date.now());
    return;
  }
  room.deadline = null;
  if (room.phase !== 'playing' || !g || g.turnPhase === 'over') return;
  const p = room.players.find((x) => x.id === g.activePlayerId);
  if (p?.isBot) return;
  const ms = !p || !p.connected ? TURN_MS_AWAY : TURN_MS;
  room.turnMs = ms;
  room.deadline = Date.now() + animDelay(event) + ms;
  room.timedFor = g.activePlayerId + ':' + g.nextSerial + ':' + g.turnPhase;
  arm(room, g, room.deadline - Date.now());
}

function arm(room: Room, g: GameState, ms: number): void {
  room.turnTimer = setTimeout(() => {
    room.turnTimer = null;
    if (!rooms.has(room.code) || room.game !== g || room.phase !== 'playing') return;
    const r = timeoutTurn(g, rng);
    if (!r.ok) return;
    const name = nameOf(room, r.value.playerId);
    room.game = r.value.state;
    addLog(room, `Tempo scaduto per ${name}` + (r.value.card ? `: si prende davanti ${ANIMAL_NAMES[r.value.card.animal]}.` : '.'));
    if (r.value.outId) addLog(room, `${nameOf(room, r.value.outId)} è fuori!`);
    finishIfOver(room, r.value.state);
    broadcast(room, { type: 'timeout', playerId: r.value.playerId, card: r.value.card, outId: r.value.outId });
  }, Math.max(0, ms));
}

function botDelay(event: GameEvent | null): number {
  const think = 700 + Math.random() * 900;
  if (!event) return think;
  switch (event.type) {
    case 'deal':
      return 2500 + event.order.length * 60 + think;
    case 'offered':
    case 'passed':
      return 1400 + think;
    case 'peeked':
      return 900 + think * 0.6;
    case 'resolved':
      return 3600 + think;
    case 'stolen':
    case 'mutated':
      return 1300 + think;
    case 'gifted':
      return 3000 + think;
    case 'timeout':
      return 1800 + think;
  }
}

function scheduleBot(room: Room, event: GameEvent | null): void {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  const g = room.game;
  if (room.phase !== 'playing' || !g || g.turnPhase === 'over') return;
  const bot = room.players.find((p) => p.id === g.activePlayerId && p.isBot);
  if (!bot) return;
  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (!rooms.has(room.code) || room.game !== g) return;
    const a = decide(g, bot.id, room.rules.botLevel, rng);
    if (!a) return;
    const err =
      a.type === 'offer'
        ? doOffer(room, bot, a.cardId, a.toId, a.claim)
        : a.type === 'pass'
          ? doPass(room, bot, a.toId, a.claim)
          : a.type === 'peek'
            ? doPeek(room, bot)
            : a.type === 'steal'
              ? doSteal(room, bot, a.fromId)
              : a.type === 'mutate'
                ? doMutate(room, bot, a.cardId, a.animal)
                : a.type === 'gift'
                  ? doGift(room, bot, a.cardId)
                  : doChallenge(room, bot, a.guess, a.animal);
    if (err) console.warn(`[piattole] bot ${bot.name}: ${err}`);
  }, botDelay(event));
}

// ---------- azioni di gioco (le stesse per persone e bot); restituiscono un errore o null ----------
function doOffer(room: Room, player: RoomPlayer, cardId: number, toId: string, claim: Animal): string | null {
  if (!room.game || room.phase !== 'playing') return 'Nessuna partita in corso.';
  const r = offerCard(room.game, player.id, cardId, toId, claim);
  if (!r.ok) return r.error;
  room.game = r.value;
  const t = r.value.transit!;
  addLog(room, `${player.name} dà una carta a ${nameOf(room, t.toId)}: «${claimPhrase(t.claim)}».`);
  broadcast(room, { type: 'offered', serial: t.serial, fromId: t.fromId, toId: t.toId, claim: t.claim });
  return null;
}

function doPeek(room: Room, player: RoomPlayer): string | null {
  if (!room.game || room.phase !== 'playing') return 'Nessuna partita in corso.';
  const alreadyPeeked = room.game.transit?.peeked ?? false;
  const r = peekCard(room.game, player.id);
  if (!r.ok) return r.error;
  room.game = r.value.state;
  if (!alreadyPeeked) {
    addLog(room, `${player.name} guarda la carta per passarla.`);
    broadcast(room, { type: 'peeked', serial: room.game.transit!.serial, byId: player.id });
  }
  return null;
}

function doPass(room: Room, player: RoomPlayer, toId: string, claim: Animal): string | null {
  if (!room.game || room.phase !== 'playing') return 'Nessuna partita in corso.';
  const r = passCard(room.game, player.id, toId, claim);
  if (!r.ok) return r.error;
  room.game = r.value;
  const t = r.value.transit!;
  addLog(room, `${player.name} la passa a ${nameOf(room, t.toId)}: «${claimPhrase(t.claim)}».`);
  broadcast(room, { type: 'passed', serial: t.serial, fromId: t.fromId, toId: t.toId, claim: t.claim });
  return null;
}

function doChallenge(room: Room, player: RoomPlayer, guess: Guess, named?: Animal): string | null {
  if (!room.game || room.phase !== 'playing') return 'Nessuna partita in corso.';
  const r = challenge(room.game, player.id, guess, named);
  if (!r.ok) return r.error;
  room.game = r.value.state;
  const res = r.value.resolution;
  const said = guess === 'true' ? '«È vero»' : res.named ? `«Non è vero, è ${ANIMAL_NAMES[res.named]}»` : '«Non è vero»';
  addLog(
    room,
    `${player.name} dice ${said}: era ${ANIMAL_NAMES[res.card.animal]}. ` +
      (res.correct ? `Ha indovinato! La carta va a ${nameOf(room, res.takerId)}.` : `Ha sbagliato! La carta resta a ${player.name}.`) +
      (res.bonus ? ` Ha indovinato anche l'animale: regala una carta a ${nameOf(room, res.takerId)}.` : ''),
  );
  if (res.outId) addLog(room, `${nameOf(room, res.outId)} è fuori!`);
  finishIfOver(room, r.value.state);
  broadcast(room, { type: 'resolved', ...res });
  return null;
}

function doSteal(room: Room, player: RoomPlayer, fromId: string): string | null {
  if (!room.game || room.phase !== 'playing') return 'Nessuna partita in corso.';
  const r = stealCard(room.game, player.id, fromId, rng);
  if (!r.ok) return r.error;
  room.game = r.value.state;
  addLog(room, `${player.name} ruba una carta a ${nameOf(room, fromId)}.`);
  broadcast(room, { type: 'stolen', byId: player.id, fromId });
  return null;
}

function doMutate(room: Room, player: RoomPlayer, cardId: number, animal: Animal): string | null {
  if (!room.game || room.phase !== 'playing') return 'Nessuna partita in corso.';
  const r = mutateCard(room.game, player.id, cardId, animal);
  if (!r.ok) return r.error;
  room.game = r.value.state;
  addLog(room, `${player.name} trasforma ${ANIMAL_NAMES[r.value.from]} in ${ANIMAL_NAMES[animal]}.`);
  broadcast(room, { type: 'mutated', byId: player.id, cardId, from: r.value.from, to: animal });
  return null;
}

function doGift(room: Room, player: RoomPlayer, cardId: number): string | null {
  if (!room.game || room.phase !== 'playing') return 'Nessuna partita in corso.';
  const r = giftCard(room.game, player.id, cardId);
  if (!r.ok) return r.error;
  room.game = r.value.state;
  addLog(room, `${player.name} regala ${ANIMAL_NAMES[r.value.card.animal]} a ${nameOf(room, r.value.toId)}.`);
  if (r.value.outId) addLog(room, `${nameOf(room, r.value.outId)} è fuori!`);
  finishIfOver(room, r.value.state);
  broadcast(room, { type: 'gifted', fromId: player.id, toId: r.value.toId, card: r.value.card, outId: r.value.outId });
  return null;
}

function sendChat(room: Room, m: ChatMessage): void {
  io.to(room.code).emit('chat:message', m);
}

function announce(room: Room, text: string): void {
  sendChat(room, systemChat(room, text));
}

function sessionOf(room: Room, p: RoomPlayer): Session {
  return { playerId: p.id, token: p.token, roomCode: room.code, name: p.name };
}

function bind(socket: PSocket, room: Room, player: RoomPlayer): void {
  if (player.socketId && player.socketId !== socket.id) {
    // Stessa identità aperta altrove (es. tab duplicata): vince l'ultima.
    const old = io.sockets.sockets.get(player.socketId);
    if (old) {
      old.emit('session:invalid');
      old.data = {};
      old.leave(room.code);
    }
  }
  player.socketId = socket.id;
  player.connected = true;
  player.disconnectedAt = null;
  socket.data = { playerId: player.id, roomCode: room.code };
  void socket.join(room.code);
  socket.emit('chat:history', room.chat);
}

function detach(socket: PSocket): void {
  const c = ctx(socket);
  socket.data = {};
  if (!c) return;
  void socket.leave(c.room.code);
  if (c.player.socketId === socket.id) c.player.socketId = null;
}

/** Un giocatore lascia volontariamente la stanza. */
function leave(room: Room, player: RoomPlayer): void {
  if (room.phase === 'playing' && room.game) {
    room.game = { ...room.game, turnPhase: 'over', transit: null };
    room.result = { loserId: player.id, reason: 'left', animal: null };
    room.resultName = player.name;
    room.phase = 'over';
    addLog(room, describeResult(room, room.result));
    room.gamesPlayed++;
    for (const p of room.players) if (p.id !== player.id) p.wins++;
  }
  addLog(room, `${player.name} ha lasciato la stanza.`);
  if (removePlayer(room, player.id)) {
    announce(room, `${player.name} è uscito.`);
    broadcast(room);
  }
}

function finishIfOver(room: Room, g: GameState): void {
  if (g.turnPhase === 'over' && g.result) {
    room.phase = 'over';
    room.result = g.result;
    room.resultName = nameOf(room, g.result.loserId);
    addLog(room, describeResult(room, g.result) + describeWinner(room, g.result));
    room.gamesPlayed++;
    // Battle Royale: vince solo l'ultimo rimasto
    for (const p of room.players)
      if (g.result.winnerId ? p.id === g.result.winnerId : p.id !== g.result.loserId) p.wins++;
  }
}

const rng = () => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return (buf[0] as number) / 2 ** 32;
};

// ---------- eventi ----------
io.on('connection', (socket: PSocket) => {
  socket.on('room:create', (p, ack) => {
    const name = cleanName(p?.name);
    if (!name) return ack({ ok: false, error: 'Inserisci un nickname.' });
    const c = ctx(socket);
    if (c) {
      detach(socket);
      leave(c.room, c.player);
    }
    const player = newPlayer(name, socket.id);
    const room = createRoom(player);
    systemChat(room, `${player.name} ha aperto la stanza ${room.code}.`);
    bind(socket, room, player);
    ack({ ok: true, data: sessionOf(room, player) });
    broadcast(room);
  });

  socket.on('room:join', (p, ack) => {
    const name = cleanName(p?.name);
    if (!name) return ack({ ok: false, error: 'Inserisci un nickname.' });
    const code = String(p?.code ?? '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) return ack({ ok: false, error: `La stanza ${code || '?'} non esiste.` });
    const err = joinError(room);
    if (err) return ack({ ok: false, error: err });
    if (room.password) {
      const pw = String(p?.password ?? '');
      if (!pw) return ack({ ok: false, error: NEEDS_PASSWORD });
      if (pw !== room.password) return ack({ ok: false, error: WRONG_PASSWORD });
    }
    const c = ctx(socket);
    if (c) {
      detach(socket);
      leave(c.room, c.player);
    }
    const r = addPlayer(room, name, socket.id);
    if (!r.ok) return ack({ ok: false, error: r.error });
    const player = r.value;
    addLog(room, `${player.name} entra nella stanza.`);
    announce(room, `${player.name} è entrato.`);
    bind(socket, room, player);
    ack({ ok: true, data: sessionOf(room, player) });
    broadcast(room);
  });

  socket.on('rooms:list', (ack) => {
    if (typeof ack !== 'function') return;
    const list: RoomSummary[] = [];
    for (const room of rooms.values()) {
      if (!room.open || room.password || joinError(room)) continue;
      if (!room.players.some((x) => !x.isBot && x.connected)) continue;
      const host = room.players.find((x) => x.id === room.hostId);
      list.push({ code: room.code, host: host?.name ?? '?', players: room.players.length, max: MAX_PLAYERS, mode: room.rules.mode });
    }
    list.sort((a, b) => b.players - a.players || a.code.localeCompare(b.code));
    ack({ ok: true, data: list.slice(0, 50) });
  });

  socket.on('session:resume', (p, ack) => {
    const room = rooms.get(String(p?.roomCode ?? ''));
    const player = room?.players.find((x) => x.id === p?.playerId && x.token === p?.token);
    if (!room || !player) return ack({ ok: false, error: 'Sessione scaduta: la stanza non esiste più.' });
    const wasAway = !player.connected;
    if (wasAway) announce(room, `${player.name} è tornato.`);
    bind(socket, room, player);
    ack({ ok: true });
    broadcast(room);
  });

  socket.on('room:leave', (ack) => {
    const c = ctx(socket);
    detach(socket);
    if (c) leave(c.room, c.player);
    ack({ ok: true });
  });

  socket.on('room:ready', (p, ack) => {
    const c = ctx(socket);
    if (!c) return ack({ ok: false, error: 'Non sei in una stanza.' });
    if (c.room.phase !== 'lobby') return ack({ ok: false, error: 'La partita è già iniziata.' });
    c.player.ready = p?.ready === true;
    ack({ ok: true });
    broadcast(c.room);
  });

  socket.on('game:start', (ack) => {
    const c = ctx(socket);
    if (!c) return ack({ ok: false, error: 'Non sei in una stanza.' });
    const { room, player } = c;
    if (room.hostId !== player.id) return ack({ ok: false, error: 'Solo l’host può avviare la partita.' });
    if (room.phase === 'playing') return ack({ ok: false, error: 'La partita è già in corso.' });
    const n = room.players.length;
    if (n < MIN_PLAYERS || n > MAX_PLAYERS)
      return ack({ ok: false, error: `Servono da ${MIN_PLAYERS} a ${MAX_PLAYERS} giocatori.` });
    const offline = room.players.filter((x) => !x.connected);
    if (offline.length) return ack({ ok: false, error: `Aspetta: ${offline.map((x) => x.name).join(', ')} non è connesso.` });
    const waiting = notReady(room);
    if (waiting.length) return ack({ ok: false, error: `Aspetta: ${waiting.map((x) => x.name).join(', ')} non è ancora pronto.` });

    const r = setupGame(room.players.map((x) => x.id), rng, undefined, {
      handSize: effectiveHandSize(room.rules, n),
      loseCount: room.rules.loseCount == null ? undefined : effectiveLoseCount(room.rules, n),
      mode: room.rules.mode,
      turnOrder: room.rules.turnOrder,
    });
    if (!r.ok) return ack({ ok: false, error: r.error });
    room.game = { ...r.value.state, startedAt: Date.now() };
    room.phase = 'playing';
    room.result = null;
    room.log = [];
    addLog(
      room,
      `${MODE_NAMES[room.rules.mode]}${room.rules.turnOrder === 'rotate' ? ', a turni' : ''}. ` +
      `Partita iniziata con ${n} giocatori: ${r.value.deal.order.length / n} carte a testa.` +
        (r.value.deal.removedCount ? ` ${r.value.deal.removedCount} messe da parte coperte.` : '') +
        ` Inizia ${nameOf(room, room.game.activePlayerId)}.`,
    );
    ack({ ok: true });
    broadcast(room, { type: 'deal', ...r.value.deal });
  });

  socket.on('game:rematch', (ack) => {
    const c = ctx(socket);
    if (!c) return ack({ ok: false, error: 'Non sei in una stanza.' });
    const { room, player } = c;
    if (room.phase !== 'over') return ack({ ok: false, error: 'La partita non è finita.' });
    room.phase = 'lobby';
    room.game = null;
    room.result = null;
    for (const x of room.players) x.ready = x.isBot || x.id === room.hostId || x.id === player.id;
    addLog(room, `${player.name} chiede la rivincita.`);
    announce(room, `${player.name} vuole la rivincita.`);
    ack({ ok: true });
    broadcast(room);
  });

  socket.on('card:offer', (p, ack) => {
    const c = playing(socket);
    if (!c) return ack({ ok: false, error: 'Nessuna partita in corso.' });
    if (!isAnimal(p?.claim)) return ack({ ok: false, error: 'Animale non valido.' });
    const err = doOffer(c.room, c.player, Number(p.cardId), String(p.toId), p.claim);
    ack(err ? { ok: false, error: err } : { ok: true });
  });

  socket.on('card:peek', (ack) => {
    const c = playing(socket);
    if (!c) return ack({ ok: false, error: 'Nessuna partita in corso.' });
    const err = doPeek(c.room, c.player);
    if (err) return ack({ ok: false, error: err });
    ack({ ok: true, data: c.room.game!.transit!.card });
  });

  socket.on('card:pass', (p, ack) => {
    const c = playing(socket);
    if (!c) return ack({ ok: false, error: 'Nessuna partita in corso.' });
    if (!isAnimal(p?.claim)) return ack({ ok: false, error: 'Animale non valido.' });
    const err = doPass(c.room, c.player, String(p.toId), p.claim);
    ack(err ? { ok: false, error: err } : { ok: true });
  });

  socket.on('card:challenge', (p, ack) => {
    const c = playing(socket);
    if (!c) return ack({ ok: false, error: 'Nessuna partita in corso.' });
    const guess = p?.guess;
    if (guess !== 'true' && guess !== 'false') return ack({ ok: false, error: 'Risposta non valida.' });
    const err = doChallenge(c.room, c.player, guess, isAnimal(p?.animal) ? p.animal : undefined);
    ack(err ? { ok: false, error: err } : { ok: true });
  });

  socket.on('card:steal', (p, ack) => {
    const c = playing(socket);
    if (!c) return ack({ ok: false, error: 'Nessuna partita in corso.' });
    const err = doSteal(c.room, c.player, String(p?.fromId));
    ack(err ? { ok: false, error: err } : { ok: true });
  });

  socket.on('card:mutate', (p, ack) => {
    const c = playing(socket);
    if (!c) return ack({ ok: false, error: 'Nessuna partita in corso.' });
    if (!isAnimal(p?.animal)) return ack({ ok: false, error: 'Animale non valido.' });
    const err = doMutate(c.room, c.player, Number(p.cardId), p.animal);
    ack(err ? { ok: false, error: err } : { ok: true });
  });

  socket.on('card:gift', (p, ack) => {
    const c = playing(socket);
    if (!c) return ack({ ok: false, error: 'Nessuna partita in corso.' });
    const err = doGift(c.room, c.player, Number(p?.cardId));
    ack(err ? { ok: false, error: err } : { ok: true });
  });

  // ---------- lobby: regole e bot (solo l'host) ----------
  const hostInLobby = (): { room: Room; player: RoomPlayer } | string => {
    const c = ctx(socket);
    if (!c) return 'Non sei in una stanza.';
    if (c.room.hostId !== c.player.id) return 'Solo chi ha aperto la stanza può cambiarlo.';
    if (c.room.phase === 'playing') return 'La partita è già iniziata.';
    return c;
  };

  socket.on('room:access', (p, ack) => {
    const c = hostInLobby();
    if (typeof c === 'string') return ack({ ok: false, error: c });
    const open = p?.open !== false;
    const password = open ? '' : String(p?.password ?? '').trim().slice(0, MAX_PASSWORD_LENGTH);
    const changed = c.room.open !== open;
    c.room.open = open;
    c.room.password = password;
    if (changed) announce(c.room, open ? 'La stanza ora è aperta: compare nella lista.' : 'La stanza ora è chiusa: si entra solo col codice.');
    ack({ ok: true });
    broadcast(c.room);
  });

  socket.on('room:rules', (p, ack) => {
    const c = hostInLobby();
    if (typeof c === 'string') return ack({ ok: false, error: c });
    const { room } = c;
    const n = Math.max(2, room.players.length);
    if (p && 'handSize' in p) {
      const v = p.handSize;
      if (v === null) room.rules.handSize = null;
      else if (Number.isInteger(v) && (v as number) >= MIN_HAND_SIZE && (v as number) <= maxHandSizeFor(2)) room.rules.handSize = v as number;
      else return ack({ ok: false, error: `Carte a testa: da ${MIN_HAND_SIZE} a ${maxHandSizeFor(n)}.` });
    }
    if (p && 'loseCount' in p) {
      const v = p.loseCount;
      if (v === null) room.rules.loseCount = null;
      else if (Number.isInteger(v) && (v as number) >= MIN_LOSE_COUNT && (v as number) <= MAX_LOSE_COUNT) room.rules.loseCount = v as number;
      else return ack({ ok: false, error: `Carte uguali per perdere: da ${MIN_LOSE_COUNT} a ${MAX_LOSE_COUNT}.` });
    }
    if (p && 'mode' in p) {
      if (!GAME_MODES.includes(p.mode as GameMode)) return ack({ ok: false, error: 'Modalità non valida.' });
      room.rules.mode = p.mode as GameMode;
      announce(room, `Modalità: ${MODE_NAMES[room.rules.mode]}.`);
    }
    if (p && 'turnOrder' in p) {
      if (p.turnOrder !== 'taker' && p.turnOrder !== 'rotate') return ack({ ok: false, error: 'Ordine dei turni non valido.' });
      room.rules.turnOrder = p.turnOrder as TurnOrder;
      announce(room, `Turni: ${TURN_ORDER_NAMES[room.rules.turnOrder].toLowerCase()}.`);
    }
    if (p && 'botLevel' in p) {
      if (!BOT_LEVELS.includes(p.botLevel as BotLevel)) return ack({ ok: false, error: 'Difficoltà non valida.' });
      room.rules.botLevel = p.botLevel as BotLevel;
      if (room.players.some((x) => x.isBot)) announce(room, `Bot: difficoltà ${BOT_LEVEL_NAMES[room.rules.botLevel].toLowerCase()}.`);
    }
    if (room.phase === 'over') {
      room.phase = 'lobby';
      room.game = null;
      room.result = null;
    }
    ack({ ok: true });
    broadcast(room);
  });

  socket.on('room:addBot', (p, ack) => {
    const c = hostInLobby();
    if (typeof c === 'string') return ack({ ok: false, error: c });
    const { room } = c;
    if (p?.level && BOT_LEVELS.includes(p.level)) room.rules.botLevel = p.level;
    if (room.phase === 'over') {
      room.phase = 'lobby';
      room.game = null;
      room.result = null;
    }
    const r = addBot(room, room.rules.botLevel);
    if (!r.ok) return ack({ ok: false, error: r.error });
    announce(room, `${r.value.name} (bot) si è seduto.`);
    ack({ ok: true });
    broadcast(room);
  });

  socket.on('room:removeBot', (p, ack) => {
    const c = hostInLobby();
    if (typeof c === 'string') return ack({ ok: false, error: c });
    const { room } = c;
    const bot = room.players.find((x) => x.id === p?.id && x.isBot);
    if (!bot) return ack({ ok: false, error: 'Bot non trovato.' });
    removePlayer(room, bot.id);
    addLog(room, `${bot.name} (bot) si alza dal tavolo.`);
    ack({ ok: true });
    broadcast(room);
  });

  socket.on('player:level', (p) => {
    const c = ctx(socket);
    const lv = Math.floor(Number(p?.level));
    if (!c || !Number.isFinite(lv)) return;
    c.player.level = Math.max(1, Math.min(99, lv));
    broadcast(c.room);
  });

  socket.on('chat:send', (p, ack) => {
    const c = ctx(socket);
    if (!c) return ack({ ok: false, error: 'Non sei in una stanza.' });
    const text = cleanChatText(p?.text);
    if (!text.ok) return ack({ ok: false, error: text.error });
    if (!takeChatSlot(c.player, Date.now())) return ack({ ok: false, error: 'Piano: un messaggio alla volta.' });
    sendChat(c.room, playerChat(c.room, c.player, text.value));
    ack({ ok: true });
  });

  socket.on('chat:react', (p, ack) => {
    const c = ctx(socket);
    if (!c) return ack({ ok: false, error: 'Non sei in una stanza.' });
    if (!isReaction(p?.reaction)) return ack({ ok: false, error: 'Reazione non valida.' });
    if (!takeChatSlot(c.player, Date.now())) return ack({ ok: false, error: 'Piano: una reazione alla volta.' });
    sendChat(c.room, playerChat(c.room, c.player, '', Date.now(), p.reaction));
    ack({ ok: true });
  });

  socket.on('disconnect', () => {
    const c = ctx(socket);
    if (!c || c.player.socketId !== socket.id) return;
    c.player.socketId = null;
    c.player.connected = false;
    c.player.disconnectedAt = Date.now();
    announce(c.room, `${c.player.name} si è disconnesso.`);
    broadcast(c.room);
  });
});

// In lobby chi resta disconnesso troppo a lungo viene tolto; le stanze vuote vengono chiuse.
setInterval(() => {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    if (humans(room).every((p) => !p.connected && p.disconnectedAt && now - p.disconnectedAt > ROOM_IDLE_MS)) {
      rooms.delete(room.code);
      continue;
    }
    if (room.phase !== 'lobby') continue;
    const stale = room.players.filter((p) => !p.connected && p.disconnectedAt && now - p.disconnectedAt > LOBBY_GRACE_MS);
    if (!stale.length) continue;
    let alive = true;
    for (const p of stale) {
      addLog(room, `${p.name} ha lasciato la stanza (disconnesso).`);
      alive = removePlayer(room, p.id);
      if (alive) announce(room, `${p.name} è stato tolto dalla stanza: non è tornato.`);
    }
    if (alive) broadcast(room);
  }
}, 5_000).unref();

http.listen(PORT, '0.0.0.0', () => {
  console.log(`[piattole] server su http://0.0.0.0:${PORT}${clientDist ? ' (serve anche client/dist)' : ''}`);
});
