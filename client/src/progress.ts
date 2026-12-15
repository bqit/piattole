/**
 * Livelli ed esperienza: si salvano in questo browser (non ci sono account).
 * Il livello viene mandato al server, così gli altri lo vedono accanto al nome.
 */
const KEY = 'piattole.xp.v1';

/** Esperienza per passare dal livello L al successivo. */
export function needFor(level: number): number {
  return 100 + 50 * (level - 1);
}

export interface LevelInfo {
  level: number;
  /** Esperienza già fatta dentro il livello. */
  into: number;
  need: number;
}

export function levelOf(xp: number): LevelInfo {
  let level = 1;
  let rest = Math.max(0, Math.floor(xp));
  while (rest >= needFor(level) && level < 99) {
    rest -= needFor(level);
    level++;
  }
  return { level, into: rest, need: needFor(level) };
}

export function loadXp(): number {
  const v = Number(localStorage.getItem(KEY));
  return Number.isFinite(v) && v > 0 ? v : 0;
}

export function addXp(n: number): { before: number; after: number } {
  const before = loadXp();
  const after = before + Math.max(0, Math.round(n));
  localStorage.setItem(KEY, String(after));
  return { before, after };
}

/** Quanto vale ogni cosa. */
export const XP = {
  played: 25,
  win: 60,
  royaleWin: 120,
  /** Ho indovinato una risposta. */
  guess: 10,
  /** Ho fregato chi doveva rispondere. */
  fool: 10,
  /** Battle Royale: per ogni giocatore uscito prima di me. */
  survive: 10,
} as const;
