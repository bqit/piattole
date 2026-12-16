import { loseCountNow } from './game/engine.ts';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  CHAT_HISTORY,
  CHAT_MAX_LENGTH,
  CHAT_RATE_MS,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  PLAYER_COLORS,
  ROOM_CODE_LENGTH,
  BOT_LEVEL_NAMES,
  DEFAULT_RULES,
  countAnimal,
  loseCountFor,
  type BotLevel,
  type RoomRules,
  reactionText,
  type ChatMessage,
  type GameResult,
  type LogEntry,
  type ReactionId,
  type RoomPhase,
} from '@piattole/shared';
import type { GameState } from './game/engine.ts';

export interface RoomPlayer {
  id: string;
  token: string;
  name: string;
  color: number;
  ready: boolean;
  socketId: string | null;
  connected: boolean;
  disconnectedAt: number | null;
  /** Ultimo messaggio in chat (ms), per il limite di frequenza. */
  lastChatAt: number;
  /** Giocatore guidato dal server: sempre connesso e pronto. */
  isBot: boolean;
  /** Partite vinte in questa stanza. */
  wins: number;
  level?: number;
}

export interface Room {
  code: string;
  hostId: string;
  players: RoomPlayer[];
  phase: RoomPhase;
  game: GameState | null;
  result: GameResult | null;
  resultName: string;
  log: LogEntry[];
  logSeq: number;
  chat: ChatMessage[];
  chatSeq: number;
  rules: RoomRules;
  /** Aperta: compare nella lista delle stanze. Chiusa: si entra solo col codice (e la password, se c'è). */
  open: boolean;
  password: string;
  gamesPlayed: number;
  /** Timer della prossima mossa di un bot. */
  botTimer: ReturnType<typeof setTimeout> | null;
  /** Tempo del turno: allo scadere si gioca al posto di chi è di turno. */
  turnTimer?: ReturnType<typeof setTimeout> | null;
  /** Epoch ms in cui scade il turno attuale. */
  deadline?: number | null;
  turnMs?: number;
  /** Il turno a cui si riferisce il timer (giocatore, carta, fase). */
  timedFor?: string;
}

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: string };

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // niente I e O

export const rooms = new Map<string, Room>();

export function newRoomCode(): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) code += CODE_LETTERS[randomInt(CODE_LETTERS.length)];
    if (!rooms.has(code)) return code;
  }
}

/** Toglie i caratteri di controllo e gli spazi ai bordi. */
function stripControl(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
}

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = stripControl(raw).replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
  return name.length > 0 ? name : null;
}

export function uniqueName(room: Room, name: string): string {
  const taken = new Set(room.players.map((p) => p.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) {
    const candidate = `${name.slice(0, MAX_NAME_LENGTH - 2)} ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** Il primo colore libero della stanza. */
export function freeColor(room: Room | null): number {
  const used = new Set(room?.players.map((p) => p.color) ?? []);
  for (let i = 0; i < PLAYER_COLORS.length; i++) if (!used.has(i)) return i;
  return 0;
}

export function newPlayer(name: string, socketId: string, color = 0): RoomPlayer {
  return {
    id: randomUUID(),
    token: randomBytes(18).toString('base64url'),
    name,
    color,
    ready: false,
    socketId,
    connected: true,
    disconnectedAt: null,
    lastChatAt: 0,
    isBot: false,
    wins: 0,
    level: 1,
  };
}

export function createRoom(host: RoomPlayer): Room {
  const room: Room = {
    code: newRoomCode(),
    hostId: host.id,
    players: [host],
    phase: 'lobby',
    game: null,
    result: null,
    resultName: '',
    log: [],
    logSeq: 0,
    chat: [],
    chatSeq: 0,
    rules: { ...DEFAULT_RULES },
    open: true,
    password: '',
    gamesPlayed: 0,
    botTimer: null,
  };
  host.ready = true; // l'host è pronto per definizione: avvia lui
  rooms.set(room.code, room);
  addLog(room, `${host.name} ha creato la stanza.`);
  return room;
}

export function isFull(room: Room): boolean {
  return room.players.length >= MAX_PLAYERS;
}

/** Perché non si può entrare in questa stanza adesso (null = si può). */
export function joinError(room: Room): string | null {
  if (room.phase === 'playing') return 'La partita in questa stanza è già iniziata.';
  if (isFull(room)) return `La stanza è piena: al massimo ${MAX_PLAYERS} giocatori.`;
  return null;
}

/** Aggiunge un nuovo giocatore alla stanza, se c'è posto. */
export function addPlayer(room: Room, rawName: string, socketId: string): Outcome<RoomPlayer> {
  const err = joinError(room);
  if (err) return { ok: false, error: err };
  const player = newPlayer(uniqueName(room, rawName), socketId, freeColor(room));
  room.players.push(player);
  if (room.phase === 'over') {
    room.phase = 'lobby';
    room.game = null;
    room.result = null;
  }
  return { ok: true, value: player };
}

const BOT_NAMES = ['Zecca', 'Tarlo', 'Pulce', 'Cimicione', 'Blatta', 'Moscone', 'Grillo', 'Tafano'];

/** Aggiunge un bot (sempre pronto) al primo posto libero. */
export function addBot(room: Room, level: BotLevel): Outcome<RoomPlayer> {
  if (room.phase === 'playing') return { ok: false, error: 'La partita è già iniziata.' };
  if (isFull(room)) return { ok: false, error: `La stanza è piena: al massimo ${MAX_PLAYERS} giocatori.` };
  const base = BOT_NAMES.find((n) => !room.players.some((p) => p.name.startsWith(n))) ?? 'Bot';
  const bot = newPlayer(uniqueName(room, base), '', freeColor(room));
  bot.socketId = null;
  bot.isBot = true;
  bot.ready = true;
  room.players.push(bot);
  addLog(room, `${bot.name} (bot ${BOT_LEVEL_NAMES[level].toLowerCase()}) si siede al tavolo.`);
  return { ok: true, value: bot };
}

export function humans(room: Room): RoomPlayer[] {
  return room.players.filter((p) => !p.isBot);
}

/** Tutti tranne l'host devono essere pronti per iniziare. */
export function notReady(room: Room): RoomPlayer[] {
  return room.players.filter((p) => p.id !== room.hostId && !p.ready);
}

export function addLog(room: Room, text: string): void {
  room.log.push({ seq: ++room.logSeq, text });
  if (room.log.length > 200) room.log.splice(0, room.log.length - 200);
}

export function nameOf(room: Room, playerId: string): string {
  return room.players.find((p) => p.id === playerId)?.name ?? '?';
}

/** Toglie un giocatore dalla stanza. Restituisce false se la stanza è vuota (e la chiude). */
export function removePlayer(room: Room, playerId: string): boolean {
  room.players = room.players.filter((p) => p.id !== playerId);
  // senza persone al tavolo la stanza si chiude, anche se restano dei bot
  if (humans(room).length === 0) {
    if (room.botTimer) clearTimeout(room.botTimer);
    if (room.turnTimer) clearTimeout(room.turnTimer);
    rooms.delete(room.code);
    return false;
  }
  if (room.hostId === playerId) {
    const people = humans(room);
    const next = people.find((p) => p.connected) ?? people[0];
    if (next) {
      room.hostId = next.id;
      next.ready = true;
      addLog(room, `${next.name} ora è l'host.`);
    }
  }
  return true;
}

export function describeResult(room: Room, r: GameResult): string {
  const name = nameOf(room, r.loserId);
  switch (r.reason) {
    case 'same-animal': {
      const count = room.game ? loseCountNow(room.game) : 4;
      return `${name} perde: ha davanti ${r.animal ? countAnimal(count, r.animal) : `${count} carte uguali`}.`;
    }
    case 'empty-hand':
      return `${name} perde: deve iniziare il turno ma non ha più carte in mano.`;
    case 'left':
      return `${name} perde: ha abbandonato la partita.`;
  }
}

export function describeWinner(room: Room, r: GameResult): string {
  return r.winnerId ? ` Vince ${nameOf(room, r.winnerId)}, l'ultimo rimasto!` : '';
}

// ---------- chat ----------

/** Testo di un messaggio: solo testo semplice, senza caratteri di controllo, max 200 caratteri. */
export function cleanChatText(raw: unknown): Outcome<string> {
  if (typeof raw !== 'string') return { ok: false, error: 'Messaggio non valido.' };
  const text = stripControl(raw);
  if (!text) return { ok: false, error: 'Il messaggio è vuoto.' };
  if ([...text].length > CHAT_MAX_LENGTH) return { ok: false, error: `Massimo ${CHAT_MAX_LENGTH} caratteri.` };
  return { ok: true, value: text };
}

/** Limite di frequenza: un messaggio ogni 600 ms per giocatore. Se passa, segna l'orario. */
export function takeChatSlot(player: RoomPlayer, now: number): boolean {
  if (now - player.lastChatAt < CHAT_RATE_MS) return false;
  player.lastChatAt = now;
  return true;
}

function pushChat(room: Room, m: Omit<ChatMessage, 'id'>): ChatMessage {
  const msg: ChatMessage = { id: ++room.chatSeq, ...m };
  room.chat.push(msg);
  if (room.chat.length > CHAT_HISTORY) room.chat.splice(0, room.chat.length - CHAT_HISTORY);
  return msg;
}

export function playerChat(room: Room, player: RoomPlayer, text: string, now = Date.now(), reaction?: ReactionId): ChatMessage {
  return pushChat(room, {
    kind: 'player',
    playerId: player.id,
    name: player.name,
    color: player.color,
    text: reaction ? reactionText(reaction) : text,
    at: now,
    ...(reaction ? { reaction } : {}),
  });
}

export function systemChat(room: Room, text: string, now = Date.now()): ChatMessage {
  return pushChat(room, { kind: 'system', playerId: null, name: '', color: null, text, at: now });
}
