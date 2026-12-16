import type { Animal } from './animals.ts';
import type { ReactionId } from './social.ts';
import type { RoomRules } from './rules.ts';

export interface Card {
  /** 0..63, univoco nel mazzo */
  id: number;
  animal: Animal;
  /** 1..8: quale illustrazione usare (<animal>_<variant>.webp) */
  variant: number;
}

export type Guess = 'true' | 'false';
export type LoseReason = 'same-animal' | 'empty-hand' | 'left';
export type RoomPhase = 'lobby' | 'playing' | 'over';
export type TurnPhase = 'offer' | 'respond' | 'gift';

export interface PublicPlayer {
  id: string;
  name: string;
  connected: boolean;
  isHost: boolean;
  /** In lobby: ha detto di essere pronto. */
  ready: boolean;
  /** Indice in PLAYER_COLORS. */
  color: number;
  handCount: number;
  /** Carte scoperte davanti al giocatore (pubbliche). */
  penalties: Card[];
  /** Giocatore guidato dal server. */
  isBot: boolean;
  /** Partite vinte in questa stanza (si somma a ogni rivincita). */
  wins: number;
  /** Livello del giocatore (esperienza salvata nel suo browser; i bot ne hanno uno fisso). */
  level: number;
  /** Battle Royale: giocatori fatti fuori in questa partita. */
  kills?: number;
  /** Battle Royale: già fuori. */
  out: boolean;
  /** Ruba / Muta rimasti. */
  powers: number;
}

export interface TransitView {
  /** Numero progressivo della carta giocata: resta uguale durante i passaggi. */
  serial: number;
  originalOffererId: string;
  /** Chi l'ha passata per ultimo. */
  fromId: string;
  /** Chi deve rispondere adesso. */
  toId: string;
  claim: Animal;
  /** Chi l'ha già vista (compreso chi l'ha giocata). */
  seenBy: string[];
  /** Il ricevente attuale l'ha già sbirciata (deve passarla). */
  peeked: boolean;
  /** La carta vera: presente solo se io l'ho vista. */
  card: Card | null;
  /** Il ricevente attuale può scegliere "Passa". */
  canPass: boolean;
}

export interface GameResult {
  loserId: string;
  reason: LoseReason;
  animal: Animal | null;
  /** Battle Royale: l'ultimo rimasto. Altrimenti null (vincono tutti tranne chi perde). */
  winnerId?: string | null;
}

export interface ResultView extends GameResult {
  loserName: string;
}

export interface LogEntry {
  seq: number;
  text: string;
}

/** Vista personalizzata che il server manda a ogni giocatore. */
export interface ClientView {
  roomCode: string;
  meId: string;
  hostId: string;
  phase: RoomPhase;
  players: PublicPlayer[];
  myHand: Card[];
  game: {
    turnPhase: TurnPhase;
    activePlayerId: string;
    /** Carte messe da parte coperte all'inizio (10 in 2 giocatori, altrimenti 64 % n). */
    removedCount: number;
    loseCount: number;
    passAllowed: boolean;
    mode: import('./rules.ts').GameMode;
    turnOrder: import('./rules.ts').TurnOrder;
    /** Millisecondi rimasti per il turno, misurati quando il server ha mandato la vista (null: nessun timer). */
    timeLeftMs: number | null;
    /** Da quanto dura la partita, misurato quando il server ha mandato la vista (null: sconosciuto). */
    elapsedMs: number | null;
    /** Durata intera del turno, per disegnare il conto alla rovescia. */
    turnMs: number;
    /** Veggente: chi deve regalare una carta e a chi. */
    gift: { fromId: string; toId: string } | null;
    transit: TransitView | null;
  } | null;
  result: ResultView | null;
  log: LogEntry[];
  rules: RoomRules;
  /** Stanza aperta (compare nella lista) o chiusa; la password la vede solo l'host. */
  access: { open: boolean; locked: boolean; password: string };
  /** Partite giocate in questa stanza. */
  gamesPlayed: number;
}

export interface ChatMessage {
  id: number;
  kind: 'player' | 'system';
  /** null per i messaggi di sistema. */
  playerId: string | null;
  name: string;
  color: number | null;
  text: string;
  /** Epoch ms. */
  at: number;
  /** Presente se il messaggio è una reazione rapida. */
  reaction?: ReactionId;
}
