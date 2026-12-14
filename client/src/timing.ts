/**
 * Tempi delle animazioni, in secondi a velocità normale.
 * Ogni animazione li moltiplica per `ts` (timeScale delle impostazioni), letto quando parte.
 */
/** Lo shuffle del mazzo prima della distribuzione (s). */
export const RIFFLE = 1.5;
export const ASIDE_STEP = 0.09;
export const DEAL_STEP = 0.075;
export const DEAL_FLIGHT = 0.5;
export const LAND_FLIP = 0.28;
export const RESETTLE = 0.45;

export const OFFER_FLIGHT = 0.8;
export const PEEK_TIME = 0.5;

export const REVEAL_FLY = 0.55;
export const REVEAL_SUSPENSE = 0.6;
export const REVEAL_FLIP = 0.35;
export const REVEAL_HOLD = 0.9;
export const TO_PENALTY = 0.6;
/** La carta resta al centro fino a qui; poi vola nelle penalità. */
export const REVEAL_CENTER = REVEAL_FLY + REVEAL_SUSPENSE + REVEAL_FLIP + REVEAL_HOLD;
export const REVEAL_TOTAL = REVEAL_CENTER + TO_PENALTY + 0.15;

/** Istante (s, dall'inizio della distribuzione) in cui parte la k-esima carta messa da parte. */
export function asideStart(i: number): number {
  return RIFFLE + i * ASIDE_STEP;
}

/** Istante (s) in cui parte la k-esima carta distribuita. */
export function dealStart(aside: number, k: number): number {
  return RIFFLE + aside * ASIDE_STEP + (aside ? 0.2 : 0) + k * DEAL_STEP;
}

/** Durata complessiva della distribuzione (s). */
export function dealDuration(cards: number, aside: number): number {
  return dealStart(aside, cards) + DEAL_FLIGHT + LAND_FLIP + RESETTLE;
}
