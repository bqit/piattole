import type { Animal } from './animals.ts';
import type { ReactionId } from './social.ts';
import type { Card, ChatMessage, ClientView, Guess } from './types.ts';
import type { BotLevel, RoomRules } from './rules.ts';

/** Una stanza aperta, come si vede nella lista della home. */
export interface RoomSummary {
  code: string;
  host: string;
  players: number;
  max: number;
  mode: import('./rules.ts').GameMode;
}

/** Errori di ingresso che il client riconosce per chiedere la password. */
export const NEEDS_PASSWORD = 'Questa stanza ha una password.';
export const WRONG_PASSWORD = 'Password sbagliata.';
export const MAX_PASSWORD_LENGTH = 24;

export interface Session {
  playerId: string;
  token: string;
  roomCode: string;
  name: string;
}

export type Ack<T = undefined> = (
  res: T extends undefined ? { ok: true } | { ok: false; error: string } : { ok: true; data: T } | { ok: false; error: string },
) => void;

export interface DealEvent {
  /** Per ogni carta distribuita, in ordine: a chi va. */
  order: string[];
  /** Carte messe da parte coperte prima di distribuire. */
  removedCount: number;
}

export interface OfferedEvent {
  serial: number;
  fromId: string;
  toId: string;
  claim: Animal;
}

export interface PassedEvent {
  serial: number;
  fromId: string;
  toId: string;
  claim: Animal;
}

export interface PeekedEvent {
  serial: number;
  byId: string;
}

export interface ResolvedEvent {
  serial: number;
  card: Card;
  claim: Animal;
  guesserId: string;
  guess: Guess;
  correct: boolean;
  /** Chi si prende la carta. */
  takerId: string;
  fromId: string;
  /** Veggente: l'animale detto insieme a «Non è vero». */
  named?: Animal | null;
  /** Veggente: ha indovinato anche l'animale, ora regala una carta. */
  bonus?: boolean;
  /** Battle Royale: chi è uscito con questa carta. */
  outId?: string | null;
  /** Battle Royale: chi ha vinto lo scontro e pesca una carta in più. */
  drawerId?: string | null;
}

export interface StolenEvent {
  byId: string;
  fromId: string;
}
export interface MutatedEvent {
  byId: string;
  cardId: number;
  from: Animal;
  to: Animal;
}
export interface TimeoutEvent {
  playerId: string;
  /** La carta che gli è finita davanti (null se non aveva carte). */
  card: Card | null;
  outId?: string | null;
}
export interface GiftedEvent {
  fromId: string;
  toId: string;
  card: Card;
  outId?: string | null;
}

/**
 * Cosa è appena successo al tavolo. Viaggia insieme alla vista aggiornata,
 * così il client anima l'evento e mostra il nuovo stato nello stesso momento.
 */
export type GameEvent =
  | ({ type: 'deal' } & DealEvent)
  | ({ type: 'offered' } & OfferedEvent)
  | ({ type: 'passed' } & PassedEvent)
  | ({ type: 'peeked' } & PeekedEvent)
  | ({ type: 'resolved' } & ResolvedEvent)
  | ({ type: 'stolen' } & StolenEvent)
  | ({ type: 'mutated' } & MutatedEvent)
  | ({ type: 'gifted' } & GiftedEvent)
  | ({ type: 'timeout' } & TimeoutEvent);

export interface ServerToClientEvents {
  'state:update': (view: ClientView, event: GameEvent | null) => void;
  'chat:message': (m: ChatMessage) => void;
  /** Gli ultimi messaggi, mandati a chi entra o si riconnette. */
  'chat:history': (m: ChatMessage[]) => void;
  'session:invalid': () => void;
}

export interface ClientToServerEvents {
  'room:create': (p: { name: string }, ack: Ack<Session>) => void;
  'room:join': (p: { name: string; code: string; password?: string }, ack: Ack<Session>) => void;
  'room:access': (p: { open: boolean; password: string }, ack: Ack) => void;
  'rooms:list': (ack: Ack<RoomSummary[]>) => void;
  'session:resume': (p: { playerId: string; token: string; roomCode: string }, ack: Ack) => void;
  'room:leave': (ack: Ack) => void;
  'room:ready': (p: { ready: boolean }, ack: Ack) => void;
  'game:start': (ack: Ack) => void;
  /** Solo l'host, in lobby. */
  'room:rules': (p: Partial<RoomRules>, ack: Ack) => void;
  'room:addBot': (p: { level?: BotLevel }, ack: Ack) => void;
  'room:removeBot': (p: { id: string }, ack: Ack) => void;
  'game:rematch': (ack: Ack) => void;
  'card:offer': (p: { cardId: number; toId: string; claim: Animal }, ack: Ack) => void;
  'card:peek': (ack: Ack<Card>) => void;
  'card:pass': (p: { toId: string; claim: Animal }, ack: Ack) => void;
  'card:challenge': (p: { guess: Guess; animal?: Animal }, ack: Ack) => void;
  'card:steal': (p: { fromId: string }, ack: Ack) => void;
  'card:mutate': (p: { cardId: number; animal: Animal }, ack: Ack) => void;
  'card:gift': (p: { cardId: number }, ack: Ack) => void;
  /** Il livello del giocatore, mandato dal suo browser all'ingresso e quando sale. */
  'player:level': (p: { level: number }) => void;
  'chat:send': (p: { text: string }, ack: Ack) => void;
  'chat:react': (p: { reaction: ReactionId }, ack: Ack) => void;
}
