import { io, type Socket } from 'socket.io-client';
import type { Animal, Card, ClientToServerEvents, Guess, ReactionId, RoomRules, RoomSummary, ServerToClientEvents, Session } from '@piattole/shared';
import { NEEDS_PASSWORD } from '@piattole/shared';
import { enqueue, resetQueue } from '../anim/queue.ts';
import { sfx } from '../audio/sfx.ts';
import { useGame } from '../store.ts';
import { levelOf, loadXp } from '../progress.ts';

// in produzione il server serve anche il client: stesso indirizzo; in sviluppo il server è sulla 3001
const SERVER_URL = import.meta.env.VITE_SERVER_URL || (import.meta.env.PROD ? location.origin : `${location.protocol}//${location.hostname}:3001`);
const SESSION_KEY = 'piattole.session';
const NAME_KEY = 'piattole.name';

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(SERVER_URL, {
  autoConnect: false,
  transports: ['websocket', 'polling'],
});

// ---------- sessione (sessionStorage: ogni tab è un giocatore diverso) ----------
export function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Session>;
    if (typeof s.playerId === 'string' && typeof s.token === 'string' && typeof s.roomCode === 'string' && typeof s.name === 'string') {
      return s as Session;
    }
  } catch {
    /* ignora */
  }
  return null;
}

function saveSession(s: Session | null): void {
  if (s) sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else sessionStorage.removeItem(SESSION_KEY);
  useGame.setState({ session: s });
  if (s) sendLevel();
}

/** Manda al server il mio livello (salvato in questo browser). */
export function sendLevel(): void {
  if (socket.connected) socket.emit('player:level', { level: levelOf(loadXp()).level });
}

/** Il nickname è solo una comodità: lo ricordiamo tra le sessioni. */
export const lastName = () => localStorage.getItem(NAME_KEY) ?? '';
export const rememberName = (n: string) => localStorage.setItem(NAME_KEY, n);

// ---------- chiamate con ack ----------
type Res<T = undefined> = T extends undefined ? { ok: true } | { ok: false; error: string } : { ok: true; data: T } | { ok: false; error: string };

function report<R extends { ok: boolean }>(r: R): R {
  if (!r.ok) {
    sfx('ui_error');
    useGame.getState().toast((r as unknown as { error: string }).error, 'error');
  }
  return r;
}

function requireConnection(): boolean {
  if (socket.connected) return true;
  useGame.getState().toast('Non sei connesso al server. Riprovo…', 'error');
  return false;
}

export const api = {
  async create(name: string): Promise<boolean> {
    if (!requireConnection()) return false;
    rememberName(name);
    const r = await new Promise<Res<Session>>((res) => socket.emit('room:create', { name }, res));
    if (report(r).ok && r.ok) saveSession(r.data);
    return r.ok;
  },
  /** Entra in una stanza. Se serve la password risponde 'password' (e non mostra l'errore). */
  async join(name: string, code: string, password?: string): Promise<boolean | 'password'> {
    if (!requireConnection()) return false;
    rememberName(name);
    const r = await new Promise<Res<Session>>((res) => socket.emit('room:join', { name, code, password }, res));
    if (!r.ok && r.error === NEEDS_PASSWORD) return 'password';
    if (report(r).ok && r.ok) saveSession(r.data);
    return r.ok;
  },
  rooms: () => new Promise<Res<RoomSummary[]>>((res) => socket.emit('rooms:list', res)),
  access: (open: boolean, password: string) => new Promise<Res>((res) => socket.emit('room:access', { open, password }, res)).then(report),
  async leave(): Promise<void> {
    if (socket.connected) await new Promise<Res>((res) => socket.emit('room:leave', res));
    saveSession(null);
    resetQueue();
    useGame.getState().setView(null);
  },
  rules: (p: Partial<RoomRules>) => new Promise<Res>((res) => socket.emit('room:rules', p, res)).then(report),
  addBot: () => new Promise<Res>((res) => socket.emit('room:addBot', {}, res)).then(report),
  removeBot: (id: string) => new Promise<Res>((res) => socket.emit('room:removeBot', { id }, res)).then(report),
  ready: (ready: boolean) => new Promise<Res>((res) => socket.emit('room:ready', { ready }, res)).then(report),
  start: () => new Promise<Res>((res) => socket.emit('game:start', res)).then(report),
  rematch: () => new Promise<Res>((res) => socket.emit('game:rematch', res)).then(report),
  offer: (cardId: number, toId: string, claim: Animal) =>
    new Promise<Res>((res) => socket.emit('card:offer', { cardId, toId, claim }, res)).then(report),
  peek: () => new Promise<Res<Card>>((res) => socket.emit('card:peek', res)).then(report),
  pass: (toId: string, claim: Animal) => new Promise<Res>((res) => socket.emit('card:pass', { toId, claim }, res)).then(report),
  challenge: (guess: Guess, animal?: Animal) => new Promise<Res>((res) => socket.emit('card:challenge', { guess, animal }, res)).then(report),
  steal: (fromId: string) => new Promise<Res>((res) => socket.emit('card:steal', { fromId }, res)).then(report),
  mutate: (cardId: number, animal: Animal) => new Promise<Res>((res) => socket.emit('card:mutate', { cardId, animal }, res)).then(report),
  gift: (cardId: number) => new Promise<Res>((res) => socket.emit('card:gift', { cardId }, res)).then(report),
  say: (text: string) => new Promise<Res>((res) => socket.emit('chat:send', { text }, res)).then(report),
  react: (reaction: ReactionId) => new Promise<Res>((res) => socket.emit('chat:react', { reaction }, res)).then(report),
};

// ---------- eventi dal server ----------
function resume(): void {
  const s = loadSession();
  if (!s) {
    useGame.setState({ resuming: false });
    return;
  }
  useGame.setState({ resuming: true, session: s });
  socket.emit('session:resume', { playerId: s.playerId, token: s.token, roomCode: s.roomCode }, (r) => {
    useGame.setState({ resuming: false });
    if (!r.ok) {
      saveSession(null);
      resetQueue();
      useGame.getState().setView(null);
      useGame.getState().toast(r.error, 'error');
    } else sendLevel();
  });
}

let started = false;
export function startNetwork(): void {
  if (started) return;
  started = true;
  const g = useGame.getState;
  useGame.setState({ session: loadSession(), resuming: !!loadSession() });

  socket.on('connect', () => {
    useGame.setState({ connected: true });
    resume();
  });
  socket.on('disconnect', () => useGame.setState({ connected: false }));
  socket.on('connect_error', () => useGame.setState({ connected: false, resuming: false }));

  socket.on('state:update', (view, event) => {
    // il conto alla rovescia del turno parte da quando arriva la vista, con l'orologio di questo browser
    const gm = view.game;
    useGame.setState({
      turnClock:
        gm && gm.timeLeftMs != null && view.phase === 'playing'
          ? { until: performance.now() + gm.timeLeftMs, total: gm.turnMs, playerId: gm.activePlayerId }
          : null,
    });
    enqueue(view, event);
  });
  socket.on('chat:history', (m) => g().setChatHistory(m));
  socket.on('chat:message', (m) => {
    g().addChat(m);
    // ogni messaggio nuovo suona, tranne i miei; le mosse del registro più piano
    if (m.kind !== 'player') sfx('chat', { volume: 0.55 });
    else if (m.playerId !== g().view?.meId) sfx('chat');
  });
  socket.on('session:invalid', () => {
    saveSession(null);
    resetQueue();
    g().setView(null);
    g().toast('Questa identità è stata aperta in un’altra scheda.', 'error');
  });

  socket.connect();
}

export { SERVER_URL };
