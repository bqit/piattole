import { create } from 'zustand';

/** Impostazioni del giocatore, salvate in localStorage. */
export interface Settings {
  /** Volume generale, 0..1. */
  volume: number;
  /** Volume degli effetti, 0..1. */
  sfxVolume: number;
  /** Volume della musica, 0..1 (accesa di default al 40%). */
  musicVolume: number;
  music: boolean;
  muted: boolean;
  /** Animazioni ridotte: niente oscillazioni, scosse, sfarfallio; voli brevi. */
  reducedMotion: boolean;
  /** Velocità delle animazioni, da 1× a 3×. */
  speed: Speed;
  /** Effetto CRT sopra tutto lo schermo. */
  crt: boolean;
  /** Intensità del CRT, 0..1. */
  crtIntensity: number;
  /** Lento scorrimento della luminosità del CRT (unica animazione ammessa). */
  crtRoll: boolean;
  /** Lingua dell'interfaccia. */
  lang: Lang;
}

export type Lang = 'it' | 'en';
const systemLang = (): Lang => (typeof navigator !== 'undefined' && !/^it\b/i.test(navigator.language) ? 'en' : 'it');

export type Speed = 1 | 1.5 | 2 | 3;
export const SPEEDS: Array<{ id: Speed; label: string }> = [
  { id: 1, label: '1×' },
  { id: 1.5, label: '1,5×' },
  { id: 2, label: '2×' },
  { id: 3, label: '3×' },
];

// v5: nuove impostazioni predefinite (musica accesa al 40%, CRT al 70%)
const KEY = 'piattole.settings.v5';

const systemReduced = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const unit = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d);

function load(): Settings {
  const base: Settings = {
    volume: 0.7,
    sfxVolume: 0.9,
    musicVolume: 0.4,
    music: true,
    muted: false,
    reducedMotion: systemReduced(),
    speed: 1,
    crt: true,
    crtIntensity: 0.7,
    crtRoll: true,
    lang: systemLang(),
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return base;
    const s = JSON.parse(raw) as Partial<Settings>;
    return {
      volume: unit(s.volume, base.volume),
      sfxVolume: unit(s.sfxVolume, base.sfxVolume),
      musicVolume: unit(s.musicVolume, base.musicVolume),
      music: bool(s.music, base.music),
      muted: bool(s.muted, base.muted),
      reducedMotion: bool(s.reducedMotion, base.reducedMotion),
      speed: SPEEDS.some((x) => x.id === s.speed) ? (s.speed as Speed) : base.speed,
      crt: bool(s.crt, base.crt),
      crtIntensity: unit(s.crtIntensity, base.crtIntensity),
      crtRoll: bool(s.crtRoll, base.crtRoll),
      lang: s.lang === 'it' || s.lang === 'en' ? s.lang : base.lang,
    };
  } catch {
    return base;
  }
}

export const useSettings = create<Settings & { set: (patch: Partial<Settings>) => void }>((set, get) => ({
  ...load(),
  set: (patch) => {
    set(patch);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { set: _s, ...data } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* spazio esaurito o storage bloccato: le impostazioni valgono solo per questa visita */
    }
  },
}));

// Applica animazioni ridotte e CRT anche all'interfaccia HTML.
function syncRoot(s: Settings): void {
  const root = document.documentElement;
  root.toggleAttribute('data-reduced-motion', s.reducedMotion);
  root.toggleAttribute('data-crt', s.crt);
  root.style.setProperty('--crt', String(s.crt ? s.crtIntensity : 0));
  root.toggleAttribute('data-crt-roll', s.crt && s.crtRoll && !s.reducedMotion);
}
syncRoot(useSettings.getState());
useSettings.subscribe(syncRoot);

/** Moltiplicatore dei tempi: 1 = normale, <1 più veloce. */
export function timeScale(): number {
  const s = useSettings.getState();
  return (s.reducedMotion ? 0.55 : 1) / s.speed;
}

export function reduced(): boolean {
  return useSettings.getState().reducedMotion;
}
