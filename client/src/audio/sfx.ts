/**
 * Suoni e musica del gioco.
 *
 * - L'AudioContext nasce subito (sospeso) e i file si caricano e decodificano subito, senza aspettare
 *   un click: così il primo suono non arriva in ritardo. Il browser però lo lascia suonare solo dopo
 *   un gesto dell'utente: ogni click/tasto/tocco prova a riattivarlo (resume) finché non è "running".
 *   Chi entra in una stanza clicca "Entra" o "Crea stanza", quindi l'audio è già sbloccato quando
 *   parte la distribuzione. Se non lo è, la partita mostra l'avviso "Clicca per attivare l'audio".
 * - Effetti: varianti casuali (mai la stessa due volte di fila), altezza ±pitch, volume ±10%,
 *   voci massime per suono, tempo minimo tra due partenze, categoria con volume proprio.
 * - Se un file manca suona la riserva procedurale ZzFX; se manca la musica, silenzio (senza errori).
 * - Musica: loop senza stacchi (AudioBufferSourceNode.loop), dissolvenze incrociate di 2 s,
 *   "ducking" quando partono suoni importanti.
 * - Muto, volume generale, effetti, musica e scheda nascosta dalle impostazioni.
 */
import { useSyncExternalStore } from 'react';
import { ZZFX } from 'zzfx';
import { useSettings } from '../settings.ts';
import {
  CATEGORY_GAIN,
  MUSIC,
  MUSIC_NAMES,
  SOUNDS,
  SOUND_NAMES,
  musicFile,
  soundFile,
  type MusicName,
  type SoundName,
} from './manifest.ts';

type ZzfxParams = Array<number | undefined>;

/** Nomi brevi usati nel codice di gioco → suono del manifest. */
const ALIASES = {
  hover: 'card_hover',
  select: 'card_select',
  click: 'button_press',
  confirm: 'button_press',
  shuffle: 'deck_shuffle',
  deal: 'card_deal',
  slide: 'card_slide',
  flip: 'card_flip',
  turn: 'your_turn',
  claim: 'claim_pop',
  suspense: 'reveal_tension',
  right: 'guess_right',
  wrong: 'guess_wrong',
  penalty: 'penalty_stack',
  warn: 'danger_warning',
  chat: 'chat_message',
  win: 'game_win',
  lose: 'game_lose',
  squeak: 'bug_skitter',
} as const satisfies Record<string, SoundName>;
export type SfxName = keyof typeof ALIASES | SoundName;

/** Suoni che abbassano un poco la musica mentre suonano. */
const DUCKING = new Set<SoundName>(['reveal_tension', 'guess_right', 'guess_wrong', 'game_win', 'game_lose', 'danger_warning', 'game_start']);

// ---------- riserva procedurale (ZzFX) ----------
// Parametri ZzFX: volume, randomness, frequency, attack, sustain, release, shape, shapeCurve,
// slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise, modulation, bitCrush, delay,
// sustainVolume, decay, tremolo, filter
type Hits = Array<[number, ZzfxParams]>;
const tick: Hits = [[0, [0.5, 0.05, 1500, 0, 0, 0.025, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.5, 0.008, 0, -3000]]];
const click: Hits = [[0, [0.8, 0.05, 820, 0, 0.004, 0.035, 1, 1.6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0.01]]];
const swish: Hits = [[0, [0.6, 0.15, 1700, 0.006, 0.02, 0.07, 4, 0.6, -25, 0, 0, 0, 0, 0.4, 0, 0, 0, 0.5, 0.02, 0, 900]]];
const slide: Hits = [[0, [0.6, 0.1, 520, 0.03, 0.28, 0.22, 4, 0.5, -3, 0, 0, 0, 0, 0.9, 0, 0, 0, 0.5, 0.08, 0, -1400]]];
const flip: Hits = [[0, [0.7, 0.05, 1300, 0, 0.012, 0.045, 4, 1, -60, 0, 0, 0, 0, 0.25, 0, 0, 0, 0.5, 0.01, 0, 600]]];
const two = (a: number, b: number, v = 0.6): Hits => [
  [0, [v, 0, a, 0.005, 0.04, 0.12, 1, 1.4]],
  [0.07, [v, 0, b, 0.005, 0.05, 0.16, 1, 1.4]],
];
const thud: Hits = [[0, [0.8, 0, 190, 0, 0.012, 0.09, 0, 1, 38, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0.02]]];
const squeak: Hits = [
  [0, [0.6, 0.1, 2300, 0, 0.03, 0.05, 0, 1, 70, 0, 0, 0, 0, 0, 12, 0, 0, 0.6, 0.02]],
  [0.08, [0.5, 0.1, 2700, 0, 0.02, 0.05, 0, 1, -50, 0, 0, 0, 0, 0, 12, 0, 0, 0.6, 0.02]],
];
const FALLBACK: Record<SoundName, Hits> = {
  card_hover: tick,
  card_select: click,
  card_deal: swish,
  deck_shuffle: [[0, [0.6, 0.3, 2400, 0.01, 0.75, 0.12, 4, 0.4, 0, 0, 0, 0, 0.032, 0.7, 0, 0, 0, 0.45, 0.05, 0, 1400]]],
  card_slide: slide,
  card_flip: flip,
  card_pass: slide,
  card_peek: flip,
  penalty_stack: thud,
  ui_hover: tick,
  button_press: click,
  ui_open: slide,
  ui_close: slide,
  ui_tab: flip,
  ui_toggle_on: two(600, 900, 0.4),
  ui_toggle_off: two(900, 600, 0.4),
  ui_slider_tick: tick,
  ui_error: [[0, [0.5, 0, 180, 0.01, 0.06, 0.06, 2, 1, 0, 0, 0, 0, 0.09]]],
  ui_copy: two(990, 1320, 0.4),
  counter_tick: tick,
  your_turn: two(880, 1318),
  player_out: two(520, 180, 0.6),
  timer_low: two(1400, 1400, 0.3),
  level_up: two(660, 1320),
  xp_gain: two(990, 1480, 0.3),
  opponent_turn: [[0, [0.3, 0, 330, 0, 0.02, 0.08, 0, 1]]],
  claim_pop: two(523, 784),
  target_select: two(700, 1050, 0.5),
  reveal_tension: [[0, [0.7, 0, 82, 0.15, 0.45, 0.12, 1, 1, 0.6, 0, 0, 0, 0, 0.15, 0, 0, 0, 0.9, 0, 0.45, -700]]],
  guess_right: [...two(523, 659), [0.16, [0.7, 0, 1047, 0.005, 0.1, 0.35, 1, 1.5]]],
  guess_wrong: [[0, [0.7, 0, 260, 0.02, 0.28, 0.3, 2, 1.4, -2.4, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0.1, 0.35, -900]]],
  danger_warning: [[0, [0.6, 0, 233, 0.01, 0.07, 0.07, 5, 0.6, 0, 0, 0, 0, 0.17, 0, 0, 0, 0, 0.6, 0, 0, -1500]]],
  heartbeat: [
    [0, [0.6, 0, 60, 0.01, 0.05, 0.1, 0, 1]],
    [0.22, [0.5, 0, 55, 0.01, 0.05, 0.12, 0, 1]],
  ],
  player_join: two(660, 990, 0.5),
  player_leave: two(990, 660, 0.5),
  game_start: [...two(392, 523), [0.16, [0.7, 0, 784, 0.01, 0.2, 0.3, 1, 1.5]]],
  chat_message: two(990, 1320, 0.5),
  game_win: [...two(392, 523), [0.16, [0.6, 0, 659, 0.01, 0.07, 0.15, 1, 1.5]], [0.3, [0.7, 0, 784, 0.01, 0.25, 0.5, 1, 1.5]]],
  game_lose: [
    [0, [0.6, 0, 392, 0.02, 0.16, 0.1, 2, 1.2]],
    [0.28, [0.6, 0, 349, 0.02, 0.16, 0.1, 2, 1.2]],
    [0.56, [0.7, 0, 330, 0.02, 0.6, 0.3, 2, 1.2, -0.4]],
  ],
  bug_skitter: squeak,
  claim_cockroach: squeak,
  claim_bat: [[0, [0.5, 0.1, 3200, 0, 0.03, 0.05, 0, 1, 90]]],
  claim_toad: [[0, [0.6, 0, 110, 0.01, 0.12, 0.08, 2, 1, -4, 0, 0, 0, 0.05]]],
  claim_rat: squeak,
  claim_fly: [[0, [0.4, 0, 220, 0.02, 0.3, 0.05, 2, 1, 0, 0, 0, 0, 0, 0, 30]]],
  claim_stinkbug: [[0, [0.5, 0, 90, 0.02, 0.15, 0.12, 4, 1, 0, 0, 0, 0, 0, 1]]],
  claim_scorpion: click,
  claim_spider: [[0, [0.4, 0.4, 2400, 0.01, 0.2, 0.1, 4, 1, 0, 0, 0, 0, 0, 0.8]]],
};

// ---------- motore ----------
let ctx: AudioContext | null = null;
let master: GainNode;
let sfxBus: GainNode;
let musicBus: GainNode;
let duckBus: GainNode;
const catBus = new Map<string, GainNode>();
/** Varianti caricate per suono (vuoto = nessun file, si usa la riserva). */
const files = new Map<SoundName, AudioBuffer[]>();
const fallbacks = new Map<SoundName, AudioBuffer>();
const playing = new Map<SoundName, number>();
const lastAt = new Map<SoundName, number>();
const lastVariant = new Map<SoundName, number>();
const BASE = import.meta.env.BASE_URL;

function masterLevel(): number {
  const s = useSettings.getState();
  return s.muted || document.hidden ? 0 : s.volume;
}

function applyLevels(): void {
  if (!ctx) return;
  const s = useSettings.getState();
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(masterLevel(), t, 0.05);
  sfxBus.gain.setTargetAtTime(s.sfxVolume, t, 0.05);
  musicBus.gain.setTargetAtTime(s.music ? s.musicVolume : 0, t, 0.3);
}

async function loadFile(ac: AudioContext, file: string): Promise<AudioBuffer | null> {
  try {
    const r = await fetch(BASE + file);
    // il server di sviluppo risponde index.html ai file che non esistono: controlliamo il tipo
    if (!r.ok || (r.headers.get('content-type') ?? '').includes('text/html')) return null;
    return await ac.decodeAudioData(await r.arrayBuffer());
  } catch {
    return null;
  }
}

function buildFallback(name: SoundName): AudioBuffer | null {
  if (!ctx) return null;
  const cached = fallbacks.get(name);
  if (cached) return cached;
  const sr = ZZFX.sampleRate;
  const parts = FALLBACK[name].map(([delay, params]) => ({ start: Math.round(delay * sr), samples: ZZFX.buildSamples(...params) }));
  const length = Math.max(...parts.map((x) => x.start + x.samples.length));
  const buf = ctx.createBuffer(1, Math.max(1, length), sr);
  const data = buf.getChannelData(0);
  for (const part of parts) for (let i = 0; i < part.samples.length; i++) data[part.start + i]! += part.samples[i] ?? 0;
  fallbacks.set(name, buf);
  return buf;
}

// ---------- stato di sblocco (per l'avviso "Clicca per attivare l'audio") ----------
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
export function audioRunning(): boolean {
  return ctx?.state === 'running';
}
export function useAudioRunning(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    audioRunning,
    () => false,
  );
}

function init(): void {
  if (ctx) return;
  // lo stesso contesto di ZzFX: uno solo per tutta la pagina
  ctx = ZZFX.audioContext;
  ctx.onstatechange = emit;
  master = ctx.createGain();
  master.connect(ctx.destination);
  sfxBus = ctx.createGain();
  sfxBus.connect(master);
  for (const [cat, g] of Object.entries(CATEGORY_GAIN)) {
    const n = ctx.createGain();
    n.gain.value = g;
    n.connect(sfxBus);
    catBus.set(cat, n);
  }
  duckBus = ctx.createGain();
  duckBus.connect(master);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0;
  musicBus.connect(duckBus);
  master.gain.value = masterLevel();
  applyLevels();
  const ac = ctx;
  for (const n of SOUND_NAMES) {
    const def = SOUNDS[n];
    void Promise.all(def.prompts.map((_, i) => loadFile(ac, soundFile(n, i)))).then((bufs) =>
      files.set(n, bufs.filter((b): b is AudioBuffer => !!b)),
    );
  }
  setTimeout(() => SOUND_NAMES.forEach(buildFallback), 0);
  emit();
}

/** Prova a far partire l'audio: va chiamato dentro un gesto dell'utente (click, tasto, tocco). */
export function unlockAudio(): void {
  init();
  if (ctx && ctx.state !== 'running') void ctx.resume().then(emit, () => undefined);
}

/** Premere un pulsante fa solo il clic: niente fruscii di apertura, schede o interruttori. */
const PRESS_ONLY = new Set<SoundName>(['ui_open', 'ui_close', 'ui_tab', 'ui_toggle_on', 'ui_toggle_off', 'target_select']);

function resolve(name: SfxName): SoundName {
  const id = name in ALIASES ? ALIASES[name as keyof typeof ALIASES] : (name as SoundName);
  return PRESS_ONLY.has(id) ? 'button_press' : id;
}

export function sfx(name: SfxName, opts: { volume?: number; rate?: number } = {}): void {
  if (!ctx || ctx.state !== 'running' || document.hidden || masterLevel() === 0) return;
  const id = resolve(name);
  const def = SOUNDS[id];
  const now = performance.now();
  // anti-spam: stesso suono troppo vicino, o troppe copie insieme
  if (now - (lastAt.get(id) ?? -1e9) < def.gap) return;
  const count = playing.get(id) ?? 0;
  if (count >= def.voices) return;

  const variants = files.get(id) ?? [];
  let buf: AudioBuffer | null;
  if (variants.length) {
    let i = Math.floor(Math.random() * variants.length);
    // mai la stessa variante due volte di fila
    if (variants.length > 1 && i === lastVariant.get(id)) i = (i + 1 + Math.floor(Math.random() * (variants.length - 1))) % variants.length;
    lastVariant.set(id, i);
    buf = variants[i]!;
  } else buf = buildFallback(id);
  if (!buf) return;

  lastAt.set(id, now);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const jitter = (Math.random() * 2 - 1) * def.pitch;
  src.playbackRate.value = (opts.rate ?? 1) * (1 + jitter);
  const g = ctx.createGain();
  g.gain.value = def.volume * (opts.volume ?? 1) * (1 + (Math.random() * 2 - 1) * 0.1);
  src.connect(g).connect(catBus.get(def.category)!);
  playing.set(id, count + 1);
  src.onended = () => playing.set(id, Math.max(0, (playing.get(id) ?? 1) - 1));
  src.start();
  // solo in sviluppo: i test Playwright leggono quali suoni sono partiti davvero
  if (import.meta.env.DEV) ((window as unknown as { __sfxLog?: Array<[string, number]> }).__sfxLog ??= []).push([id, Math.round(now)]);
  if (DUCKING.has(id)) duck(buf.duration / src.playbackRate.value);
}

/** Abbassa la musica del 40% per `seconds`, poi la riporta su. */
function duck(seconds: number): void {
  if (!ctx) return;
  const t = ctx.currentTime;
  duckBus.gain.cancelScheduledValues(t);
  duckBus.gain.setTargetAtTime(0.6, t, 0.05);
  duckBus.gain.setTargetAtTime(1, t + Math.min(4, seconds), 0.35);
}

// ---------- loop di un effetto (battito) ----------
const loops = new Map<SoundName, { src: AudioBufferSourceNode; gain: GainNode }>();
export function sfxLoop(name: SoundName, on: boolean): void {
  if (!ctx) return;
  const cur = loops.get(name);
  if (!on) {
    if (cur) {
      cur.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      cur.src.stop(ctx.currentTime + 1);
      loops.delete(name);
    }
    return;
  }
  if (cur || ctx.state !== 'running') return;
  const buf = files.get(name)?.[0] ?? buildFallback(name);
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(SOUNDS[name].volume, ctx.currentTime, 0.3);
  src.connect(gain).connect(catBus.get(SOUNDS[name].category)!);
  src.start();
  loops.set(name, { src, gain });
}

// ---------- musica ----------
const musicBuffers = new Map<MusicName, Promise<AudioBuffer | null>>();
function musicBuffer(n: MusicName): Promise<AudioBuffer | null> {
  let p = musicBuffers.get(n);
  if (!p && ctx) {
    p = loadFile(ctx, musicFile(n));
    musicBuffers.set(n, p);
  }
  return p ?? Promise.resolve(null);
}

let wanted: MusicName | null = null;
let current: { name: MusicName; src: AudioBufferSourceNode; gain: GainNode } | null = null;
const FADE = 2;

/** Quale brano deve suonare (null = silenzio). Il cambio è una dissolvenza incrociata di 2 s. */
export function setMusic(name: MusicName | null): void {
  if (wanted === name) return;
  wanted = name;
  void switchMusic();
}

async function switchMusic(): Promise<void> {
  if (!ctx) return;
  const target = wanted;
  if (current && current.name === target) return;
  const buf = target ? await musicBuffer(target) : null;
  if (wanted !== target || !ctx) return; // nel frattempo è cambiato di nuovo
  const t = ctx.currentTime;
  if (current) {
    const old = current;
    old.gain.gain.cancelScheduledValues(t);
    old.gain.gain.setValueAtTime(old.gain.gain.value, t);
    old.gain.gain.linearRampToValueAtTime(0, t + FADE);
    old.src.stop(t + FADE + 0.05);
    current = null;
  }
  if (!buf || !target) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = MUSIC[target].loop;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(1, t + (MUSIC[target].loop ? FADE : 0.05));
  src.connect(gain).connect(musicBus);
  src.start(t);
  current = { name: target, src, gain };
  if (!MUSIC[target].loop) src.onended = () => current?.src === src && (current = null);
}

/** Precarica i brani (dopo i suoni, per non rubare banda alla partita). */
function preloadMusic(): void {
  setTimeout(() => MUSIC_NAMES.forEach((n) => void musicBuffer(n)), 1500);
}

useSettings.subscribe(applyLevels);
document.addEventListener('visibilitychange', applyLevels);

/** Crea subito l'audio (sospeso) e lo sblocca a ogni gesto finché non parte davvero. */
export function installAudioUnlock(): void {
  init();
  preloadMusic();
  const go = () => {
    unlockAudio();
    if (audioRunning()) {
      for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.removeEventListener(ev, go, true);
      // la musica voluta prima dello sblocco parte adesso
      void switchMusic();
    }
  };
  for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(ev, go, true);
  listeners.add(() => {
    if (audioRunning()) void switchMusic();
  });
  // hover su pulsanti e riquadri cliccabili: un tick molto basso, una volta per elemento
  let lastHover: Element | null = null;
  document.addEventListener('pointerover', (e) => {
    // al tocco pointerover arriva insieme alla pressione: lì suona solo il clic
    if (e.pointerType !== 'mouse') return;
    const el = (e.target as Element | null)?.closest?.('button:not(:disabled), a[href], [role="tab"], .chip, .opt');
    if (el && el !== lastHover) sfx('ui_hover');
    lastHover = el ?? null;
  });
}
