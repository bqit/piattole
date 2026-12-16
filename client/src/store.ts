import { create } from 'zustand';
import { computeBoard, type Board } from './scene/board.ts';
import type { Animal, Card, ChatMessage, ClientView, DealEvent, PassedEvent, ResolvedEvent, Session } from '@piattole/shared';
import { ANIMALS } from '@piattole/shared';

/** Distribuzione in corso. `ts` è il moltiplicatore dei tempi letto quando è partita. */
export interface DealAnim extends DealEvent {
  startAt: number;
  ts: number;
}

/** Rivelazione in corso: la carta vola al centro, suspense, si gira, poi va nelle penalità. */
export interface RevealAnim extends ResolvedEvent {
  startAt: number;
  ts: number;
  /** Le righe del registro da questo numero in poi svelano l'esito: restano nascoste finché la carta non si gira. */
  logFrom: number;
  /** true finché la carta è al centro. */
  active: boolean;
}

/** Carta lanciata (offerta o passata): serve allo stile del volo. */
export interface MoveAnim extends PassedEvent {
  type: 'offered' | 'passed';
  startAt: number;
  ts: number;
}

export interface OverAnim {
  startAt: number;
  loserId: string;
}

export type ToastKind = 'info' | 'error' | 'good' | 'bad';
export interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
  /** Sta uscendo con lo scivolamento verso destra. */
  leaving?: boolean;
}

export interface Pop {
  id: number;
  text: string;
  tone: 'claim' | 'good' | 'bad' | 'info';
  /** Per la dichiarazione: l'animale, così la scritta prende il suo colore e la sua icona. */
  animal?: Animal;
  /** Resta finché non arriva un'altra scritta (la dichiarazione resta fino alla risposta). */
  sticky?: boolean;
  /** Animazione d'entrata: normale, "ti hanno scoperto" (crolla e trema), "ci è cascato" (rimbalza). */
  anim?: 'pop' | 'caught' | 'fooled';
}

/** Cosa ha risposto qualcuno (È vero / Non è vero / Passo), sopra la carta al centro. */
export interface Said {
  id: number;
  playerId: string;
  text: string;
  tone: 'true' | 'false' | 'pass' | 'info';
}

export interface Bubble {
  id: number;
  text: string;
  /** La reazione rapida, se lo è: l'interfaccia mostra la sua etichetta di solo testo. */
  reaction?: ChatMessage['reaction'];
}

interface State {
  assetsReady: boolean;
  progress: number;
  connected: boolean;
  /** Sto cercando di rientrare nella stanza salvata. */
  resuming: boolean;
  session: Session | null;
  /** La vista mostrata: segue quella del server, ma solo quando le animazioni precedenti sono finite. */
  view: ClientView | null;
  /** Un'animazione della coda è in corso: niente menu. */
  busy: boolean;
  deal: DealAnim | null;
  reveal: RevealAnim | null;
  move: MoveAnim | null;
  over: OverAnim | null;
  /** La partita è finita ma la rivelazione dell'ultima carta è ancora in corso: niente spoiler. */
  overPending: boolean;
  /** Piccola scossa della camera dopo una risposta sbagliata. */
  shakeAt: number;
  /** Fino a questo istante le carte saltano subito alla posizione finale (tab tornata visibile). */
  snapUntil: number;
  selectedCardId: number | null;
  hoveredCardId: number | null;
  /** Scelta del destinatario sulle etichette degli avversari: chi si può scegliere, chi è scelto, e il clic. */
  targetPick: { ids: string[]; to: string | null; choose: (id: string) => void } | null;
  /** Le posizioni del tavolo in pixel: ricalcolate solo al ridimensionamento della finestra. */
  board: Board;
  /** Ordine della mia mano: per animale o nell'ordine in cui sono arrivate. */
  handSort: 'animal' | 'arrival';
  /** Scritta che "esplode" al centro (dichiarazione, esito). */
  pop: Pop | null;
  said: Said | null;
  /** Chi sta uscendo: l'etichetta resta piena finché la carta non arriva, poi fa il KO e si sbiadisce. */
  outPending: string[];
  /** Furto in corso: la carta che arriva nella mia mano, o quella che vola via dalla mia mano. */
  /** Battle royale: la carta pescata dal mazzo infinito, che arriva solo dopo l'esito. */
  /** Battle royale, sono fuori ma la partita continua: pannello «HAI PERSO» a schermo o nascosto per guardare. */
  outScreen: 'shown' | 'hidden' | null;
  /** Il mio conto alla rovescia è a schermo (il contatore KO gli fa posto). */
  timerOn: boolean;
  /** Carte in mano degli avversari ancora da mostrare: il numero sale quando la carta arriva. */
  handHold: Record<string, number>;
  /** KO ancora da mostrare: il numero sale solo quando suona il KO dell'avversario. */
  killHold: Record<string, number>;
  /** La mano che avevo quando sono uscito: resta sul tavolo finché non scelgo di guardare. */
  ghostHand: Card[];
  draw: { cardId?: number; playerId: string; at: number; landed?: boolean } | null;
  steal: { gained?: { cardId: number; fromId: string }; lost?: { card: Card; toId: string }; at: number } | null;
  koIds: string[];
  /** Conteggi della partita in corso per l'esperienza. */
  xpRun: { guess: number; fool: number; survive: number };
  /** Esperienza guadagnata a fine partita, per la schermata finale. */
  xpResult: { lines: { label: string; xp: number }[]; before: number; after: number } | null;
  /** Tempo del turno di chi è di turno (performance.now()). */
  turnClock: { until: number; total: number; playerId: string } | null;
  /** Lampo dello sfondo del colore dell'esito. */
  flash: { at: number; color: 'good' | 'bad' } | null;
  regoleOpen: boolean;
  toasts: Toast[];
  chat: ChatMessage[];
  unread: number;
  /** La scheda Chat è aperta e visibile. */
  chatVisible: boolean;
  /** Fumetti delle reazioni sopra i badge, per giocatore. */
  bubbles: Record<string, Bubble>;
  settingsOpen: boolean;
}

interface Actions {
  setView: (v: ClientView | null) => void;
  toast: (text: string, kind?: ToastKind) => void;
  dismissToast: (id: number) => void;
  select: (id: number | null) => void;
  hover: (id: number | null) => void;
  setChatHistory: (m: ChatMessage[]) => void;
  addChat: (m: ChatMessage) => void;
  setChatVisible: (v: boolean) => void;
}

let toastSeq = 0;
let bubbleSeq = 0;
const bubbleTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const useGame = create<State & Actions>((set, get) => ({
  assetsReady: false,
  progress: 0,
  connected: false,
  resuming: false,
  session: null,
  view: null,
  busy: false,
  deal: null,
  reveal: null,
  move: null,
  over: null,
  overPending: false,
  shakeAt: 0,
  snapUntil: 0,
  selectedCardId: null,
  hoveredCardId: null,
  targetPick: null,
  board: computeBoard(typeof window === 'undefined' ? 1366 : window.innerWidth, typeof window === 'undefined' ? 768 : window.innerHeight),
  handSort: 'animal',
  pop: null,
  said: null,
  outPending: [],
  steal: null,
  draw: null,
  outScreen: null,
  timerOn: false,
  handHold: {},
  killHold: {},
  ghostHand: [],
  koIds: [],
  xpRun: { guess: 0, fool: 0, survive: 0 },
  xpResult: null,
  turnClock: null,
  flash: null,
  regoleOpen: false,
  toasts: [],
  chat: [],
  unread: 0,
  chatVisible: false,
  bubbles: {},
  settingsOpen: false,

  setView: (view) => {
    const prev = get().view;
    const patch: Partial<State> = { view };
    // La carta selezionata non è più in mano, o non è più il mio turno: deseleziona.
    const sel = get().selectedCardId;
    if (sel !== null && (!view?.myHand.some((c) => c.id === sel) || !canPickCard(view))) patch.selectedCardId = null;
    if (!view || view.phase === 'lobby' || (prev && prev.roomCode !== view.roomCode)) {
      Object.assign(patch, { deal: null, reveal: null, move: null, over: null, busy: false } satisfies Partial<State>);
    }
    if (!view || (prev && prev.roomCode !== view.roomCode)) Object.assign(patch, { chat: [], unread: 0, bubbles: {} });
    set(patch);
  },

  toast: (text, kind = 'info') => {
    const id = ++toastSeq;
    const live = get().toasts.filter((t) => !t.leaving);
    // al massimo tre: la più vecchia scivola via
    if (live.length >= 3) get().dismissToast(live[0]!.id);
    set({ toasts: [...get().toasts, { id, text, kind }] });
    setTimeout(() => get().dismissToast(id), kind === 'error' ? 4500 : 3400);
  },
  dismissToast: (id) => {
    if (!get().toasts.some((t) => t.id === id && !t.leaving)) return;
    set({ toasts: get().toasts.map((t) => (t.id === id ? { ...t, leaving: true } : t)) });
    setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), 320);
  },
  select: (id) => set({ selectedCardId: id }),
  hover: (id) => {
    if (get().hoveredCardId !== id) set({ hoveredCardId: id });
  },

  setChatHistory: (chat) => set({ chat, unread: 0 }),
  addChat: (m) => {
    const s = get();
    const mine = m.playerId !== null && m.playerId === s.view?.meId;
    const patch: Partial<State> = { chat: [...s.chat, m].slice(-100) };
    if (!mine && m.kind === 'player' && !s.chatVisible) patch.unread = s.unread + 1;
    if (m.reaction && m.playerId) {
      const pid = m.playerId;
      patch.bubbles = { ...s.bubbles, [pid]: { id: ++bubbleSeq, text: m.text, reaction: m.reaction } };
      clearTimeout(bubbleTimers.get(pid));
      bubbleTimers.set(
        pid,
        setTimeout(() => {
          const rest = { ...get().bubbles };
          delete rest[pid];
          set({ bubbles: rest });
        }, 2000),
      );
    }
    set(patch);
  },
  setChatVisible: (chatVisible) => set(chatVisible ? { chatVisible, unread: 0 } : { chatVisible }),
}));

export function isMyOfferTurn(view: ClientView | null): boolean {
  return !!view && view.phase === 'playing' && view.game?.turnPhase === 'offer' && view.game.activePlayerId === view.meId;
}

/** Veggente: devo scegliere una carta da regalare. */
export function isMyGiftTurn(view: ClientView | null): boolean {
  return !!view && view.phase === 'playing' && view.game?.turnPhase === 'gift' && view.game.gift?.fromId === view.meId;
}

/** Posso scegliere una carta dalla mano (per offrirla o regalarla). */
export function canPickCard(view: ClientView | null): boolean {
  return isMyOfferTurn(view) || isMyGiftTurn(view);
}

export function isMyResponse(view: ClientView | null): boolean {
  const t = view?.game?.transit;
  return !!view && view.phase === 'playing' && !!t && t.toId === view.meId;
}

/** L'interfaccia è libera: nessuna animazione in coda. */
export function useIdle(): boolean {
  return useGame((s) => !s.busy);
}

export function playerName(view: ClientView | null, id: string | null | undefined): string {
  if (!view || !id) return '?';
  return view.players.find((p) => p.id === id)?.name ?? '?';
}

/** La mano ordinata per animale (gli id sono raggruppati per animale), o come è arrivata. */
export function sortHand(cards: Card[]): Card[] {
  if (useGame.getState().handSort === 'arrival') return cards.slice();
  // per animale (nell'ordine del mazzo), poi per id: le carte pescate nel Battle Royale hanno id alti
  return cards.slice().sort((a, b) => ANIMALS.indexOf(a.animal) - ANIMALS.indexOf(b.animal) || a.id - b.id);
}

let popSeq = 0;
/** Fa "esplodere" una scritta al centro del tavolo. */
export function showPop(text: string, tone: Pop['tone'], animal?: Animal, extra: Pick<Pop, 'sticky' | 'anim'> = {}): void {
  useGame.setState({ pop: { id: ++popSeq, text, tone, animal, ...extra } });
}

let saidSeq = 0;
export function showSaid(playerId: string, text: string, tone: Said['tone']): void {
  useGame.setState({ said: { id: ++saidSeq, playerId, text, tone } });
}

// solo in sviluppo: i test Playwright leggono stato e posizioni della mano
if (import.meta.env.DEV && typeof window !== 'undefined') {
  void import('./scene/board.ts').then((b) => {
    (window as unknown as Record<string, unknown>).__piattole = { useGame, handPoses: b.handPoses };
  });
}
