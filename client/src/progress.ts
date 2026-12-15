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

export function setXp(xp: number): void {
  localStorage.setItem(KEY, String(Math.max(0, Math.floor(xp))));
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

// ---------- passare i progressi tra browser e app ----------
// Il codice è un piccolo pacchetto leggibile solo dal gioco: esperienza e nome, più un controllo
// che si accorge di un codice copiato male. Non è una protezione: è un gioco tra amici.
const PREFIX = 'PT1-';

function check(s: string): string {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return (h % 46656).toString(36).padStart(3, '0');
}

export function exportCode(name: string): string {
  const body = btoa(unescape(encodeURIComponent(JSON.stringify({ x: loadXp(), n: name.slice(0, 24) }))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${PREFIX}${body}.${check(body)}`;
}

export function parseCode(code: string): { xp: number; name: string } | null {
  const c = code.trim().replace(/\s+/g, '');
  if (!c.startsWith(PREFIX)) return null;
  const [body, sum] = c.slice(PREFIX.length).split('.');
  if (!body || !sum || check(body) !== sum) return null;
  try {
    const b64 = body.replace(/-/g, '+').replace(/_/g, '/');
    const data = JSON.parse(decodeURIComponent(escape(atob(b64)))) as { x?: unknown; n?: unknown };
    const xp = Number(data.x);
    if (!Number.isFinite(xp) || xp < 0) return null;
    return { xp: Math.floor(xp), name: typeof data.n === 'string' ? data.n.slice(0, 24) : '' };
  } catch {
    return null;
  }
}
