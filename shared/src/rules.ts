export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const DECK_SIZE = 64;
/** Carte tolte a caso, coperte, in 2 giocatori. */
export const REMOVED_IN_TWO_PLAYERS = 10;
/** Carte uguali davanti a sé che fanno perdere. */
export const LOSE_COUNT = 4;
export const LOSE_COUNT_TWO_PLAYERS = 5;
export const ROOM_CODE_LENGTH = 4;
export const MAX_NAME_LENGTH = 16;

export function loseCountFor(playerCount: number): number {
  return playerCount === 2 ? LOSE_COUNT_TWO_PLAYERS : LOSE_COUNT;
}

export function passAllowedFor(playerCount: number): boolean {
  return playerCount > 2;
}

/** Carte messe da parte prima di distribuire: 10 in 2 giocatori, altrimenti il resto della divisione. */
export function setAsideCountFor(playerCount: number): number {
  if (playerCount === 2) return REMOVED_IN_TWO_PLAYERS;
  return DECK_SIZE % playerCount;
}

/** Carte in mano a ciascun giocatore all'inizio: tutti ne hanno lo stesso numero. */
export function handSizeFor(playerCount: number): number {
  return Math.floor((DECK_SIZE - setAsideCountFor(playerCount)) / playerCount);
}

/** Penalità dello stesso animale da cui scatta l'avviso (una prima di perdere). */
export function warnCountFor(playerCount: number): number {
  return loseCountFor(playerCount) - 1;
}

// ---------- chat ----------
export const CHAT_MAX_LENGTH = 200;
/** Messaggi conservati dal server e rimandati a chi si riconnette. */
export const CHAT_HISTORY = 100;
/** Intervallo minimo tra due messaggi dello stesso giocatore (ms). */
export const CHAT_RATE_MS = 600;

// ---------- regole della stanza (scelte dall'host in lobby) ----------
export type BotLevel = 'easy' | 'normal' | 'hard';
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard'];
export const BOT_LEVEL_NAMES: Record<BotLevel, string> = { easy: 'Facile', normal: 'Normale', hard: 'Difficile' };

export interface RoomRules {
  /** Carte a testa; null = automatico (tutto il mazzo diviso in parti uguali). */
  handSize: number | null;
  /** Carte uguali davanti che fanno perdere; null = automatico (4, o 5 in due). */
  loseCount: number | null;
  /** Difficoltà dei bot che riempiono i posti. */
  botLevel: BotLevel;
}
export const DEFAULT_RULES: RoomRules = { handSize: null, loseCount: null, botLevel: 'normal' };
export const MIN_HAND_SIZE = 4;
export const MIN_LOSE_COUNT = 2;
export const MAX_LOSE_COUNT = 8;

/** Carte a testa al massimo con n giocatori (tutto il mazzo). */
export function maxHandSizeFor(playerCount: number): number {
  return Math.floor(DECK_SIZE / Math.max(1, playerCount));
}

/** Carte a testa con queste regole. */
export function effectiveHandSize(rules: RoomRules, playerCount: number): number {
  const auto = handSizeFor(playerCount);
  if (rules.handSize == null) return auto;
  return Math.max(MIN_HAND_SIZE, Math.min(maxHandSizeFor(playerCount), rules.handSize));
}

export function effectiveLoseCount(rules: RoomRules, playerCount: number): number {
  return rules.loseCount ?? loseCountFor(playerCount);
}
