/**
 * Tutti i suoni del gioco, generati con ElevenLabs (scripts/generate-sfx.ts).
 *
 * Effetti: client/public/assets/sfx/<nome>.mp3, oppure <nome>_1.mp3 … <nome>_N.mp3 se il suono ha varianti.
 * Musica:  client/public/assets/music/<nome>.mp3.
 *
 * Per cambiare un suono: cambia il prompt qui, cancella il file (o usa --force) e rilancia
 *   npm run generate:audio -- <nome>
 * Se un file manca si sente il suono procedurale di riserva (ZzFX); se manca la musica, silenzio.
 */
export type Category = 'ui' | 'cards' | 'feedback' | 'voices';

/** Volume interno di ogni categoria: l'interfaccia resta sotto le carte e gli esiti. */
export const CATEGORY_GAIN: Record<Category, number> = { ui: 0.55, cards: 0.85, feedback: 0.9, voices: 0.75 };

export interface SoundDef {
  name: SoundName;
  category: Category;
  /** Un prompt per variante. */
  prompts: string[];
  /** Volume relativo, 0..1. */
  volume: number;
  /** Variazione casuale dell'altezza (0.06 = ±6%). */
  pitch: number;
  /** Quante copie dello stesso suono possono suonare insieme. */
  voices: number;
  /** Durata chiesta a ElevenLabs, in secondi (il file viene poi accorciato a questa durata). */
  duration: number;
  /** Tempo minimo tra due partenze dello stesso suono, ms. */
  gap: number;
  loop?: boolean;
}

/** Stile comune di tutti gli effetti. */
export const STYLE = 'lo-fi, dry, arcade, short, no long reverb';

/** Un verso per animale (id del gioco: cockroach = scarafaggio, bat = pipistrello, …). */
const ANIMAL_CRIES = {
  cockroach: 'cartoon cockroach tiny legs scurrying fast, comedic',
  bat: 'cartoon bat high pitched squeak, cute and short',
  toad: 'cartoon toad low croak, goofy, short',
  rat: 'cartoon rat squeak, quick and cheeky',
  fly: 'cartoon fly buzzing past, short comedic zip',
  stinkbug: 'comedic cartoon stink puff, soft fart-like pfff, silly not gross',
  scorpion: 'cartoon scorpion pincers snapping twice, clicky',
  spider: 'cartoon hairy spider legs tapping and a soft hiss',
} as const;
export type AnimalCry = `claim_${keyof typeof ANIMAL_CRIES}`;

type Spec = Omit<SoundDef, 'name' | 'gap' | 'voices' | 'pitch'> & Partial<Pick<SoundDef, 'gap' | 'voices' | 'pitch'>>;
const s = (category: Category, duration: number, volume: number, prompts: string[], extra: Partial<Spec> = {}): Spec => ({
  category,
  duration,
  volume,
  prompts,
  ...extra,
});

const SPECS = {
  // ---- carte ----
  card_hover: s('cards', 0.3, 0.3, [
    'soft short paper card tick, subtle',
    'tiny paper card brush, very soft tick',
    'light card edge tap, delicate and short',
  ], { pitch: 0.07, gap: 40 }),
  card_select: s('cards', 0.4, 0.7, [
    'playing card lifted and snapped, crisp paper flick',
    'card picked up with a snappy flick, crisp',
    'quick paper card snap, bright and clean',
  ], { pitch: 0.06 }),
  card_deal: s('cards', 0.4, 0.6, [
    'single playing card dealt fast across felt table, quick swish',
    'one card tossed onto felt, short soft swish and tap',
    'fast card flick from a deck, airy swipe',
    'playing card thrown onto table, crisp short whoosh',
  ], { pitch: 0.07, voices: 4, gap: 25 }),
  deck_shuffle: s('cards', 1.5, 0.8, ['riffle shuffle of a deck of playing cards, then a bridge and a tap to square the deck, close, crisp'], { voices: 1 }),
  card_slide: s('cards', 0.6, 0.7, [
    'playing card sliding across a felt table, smooth swoosh',
    'card pushed across cloth, soft long swish',
    'card skidding on felt, short smooth slide',
  ], { pitch: 0.06 }),
  card_flip: s('cards', 0.4, 0.8, [
    'playing card flipped over quickly, snappy paper flip',
    'card turned face up, crisp flap',
    'quick card flip with a light snap',
  ], { pitch: 0.06 }),
  card_pass: s('cards', 0.5, 0.7, ['card handed over with a quick swipe and soft tap']),
  card_peek: s('cards', 0.4, 0.6, ['card corner lifted and peeked, soft paper bend, sneaky']),
  penalty_stack: s('cards', 0.5, 0.8, [
    'card slapped onto a pile with a chunky thud',
    'card dropped on a small stack, firm paper slap',
    'card landing on a pile, short punchy thump',
  ], { pitch: 0.05 }),

  // ---- interfaccia ----
  ui_hover: s('ui', 0.25, 0.22, [
    'very soft tiny UI blip, muted',
    'soft muted pop, tiny UI hover',
  ], { pitch: 0.06, gap: 60 }),
  button_press: s('ui', 0.25, 0.6, [
    'chunky arcade button click, plastic, satisfying',
    'thick plastic button clack, short',
  ], { pitch: 0.05 }),
  ui_open: s('ui', 0.4, 0.55, ['UI panel sliding open, soft paper whoosh with a click']),
  ui_close: s('ui', 0.4, 0.5, ['UI panel closing, short reverse whoosh and soft click']),
  ui_tab: s('ui', 0.25, 0.45, ['tab switch, crisp small paper flick']),
  ui_toggle_on: s('ui', 0.3, 0.5, ['switch toggled on, rising bright click']),
  ui_toggle_off: s('ui', 0.3, 0.5, ['switch toggled off, falling dull click']),
  ui_slider_tick: s('ui', 0.15, 0.25, ['tiny mechanical ratchet tick'], { pitch: 0.04, gap: 45 }),
  ui_error: s('ui', 0.4, 0.55, ['soft negative double buzz, retro UI error, gentle']),
  ui_copy: s('ui', 0.4, 0.5, ['quick cheerful copy confirmation blip, two tiny notes']),
  counter_tick: s('ui', 0.2, 0.35, ['small counter tick, retro digit flip click'], { gap: 50 }),

  // ---- esiti e segnali ----
  your_turn: s('feedback', 1.0, 0.6, ['quick wooden knock then warm plucked two-note marimba ding, friendly turn notification'], { voices: 1 }),
  opponent_turn: s('feedback', 0.5, 0.3, ['very soft muted wooden knock, discreet turn change'], { voices: 1 }),
  claim_pop: s('feedback', 0.5, 0.7, ['punchy cartoon pop with a tiny synth blip, arcade UI']),
  target_select: s('feedback', 0.4, 0.55, ['aiming lock-on blip, short retro select']),
  reveal_tension: s('feedback', 1.0, 0.8, ['short tense drum roll building up, retro game'], { voices: 1 }),
  guess_right: s('feedback', 1.0, 0.7, ['bright retro success jingle, rising arpeggio, chiptune, satisfying'], { voices: 1 }),
  guess_wrong: s('feedback', 1.0, 0.7, ['comedic descending retro fail sound, wah wah, chiptune'], { voices: 1 }),
  danger_warning: s('feedback', 0.8, 0.6, ['short low warning buzz, retro game alarm, not harsh'], { voices: 1 }),
  heartbeat: s('feedback', 1.6, 0.45, ['slow soft muffled heartbeat, two beats, loopable'], { voices: 1, loop: true }),
  player_join: s('feedback', 0.5, 0.5, ['friendly little door bell ding, retro']),
  player_leave: s('feedback', 0.5, 0.45, ['soft descending two note blip, someone leaves']),
  game_start: s('feedback', 1.2, 0.7, ['short punchy retro game start jingle, card table, upbeat'], { voices: 1 }),
  chat_message: s('feedback', 0.4, 0.8, ['soft bubbly pop notification, cute, short']),
  player_out: s('feedback', 1.2, 0.8, ['cartoon player knocked out of a card game: heavy wooden gavel slam with a deep punchy boom and a short crumbling card pile, no whistle'], { voices: 1 }),
  timer_low: s('feedback', 0.6, 0.6, ['single urgent countdown tick, sharp wooden clock tick with a tense high blip'], { voices: 1 }),
  level_up: s('feedback', 1.0, 0.8, ['cartoon level up jingle, ascending xylophone and plucky strings arpeggio, sparkly chime'], { voices: 1 }),
  xp_gain: s('feedback', 0.6, 0.6, ['quick soft rising coin sparkle blip, experience points gained'], { voices: 1 }),
  game_win: s('feedback', 1.0, 0.8, ['triumphant cartoon victory jingle, honky-tonk saloon piano and brass, rising flourish, bright major chord'], { voices: 1 }),
  game_lose: s('feedback', 2.5, 0.8, ['cartoon defeat sting, sad descending muted trombone wah wah wah, soft saloon piano chord at the end'], { voices: 1 }),
  bug_skitter: s('voices', 0.8, 0.6, ['tiny insect legs skittering on wood, cartoonish, short']),

  // ---- versi degli animali (cartoon, mai realistici) ----
  ...(Object.fromEntries(
    Object.entries(ANIMAL_CRIES).map(([a, p]) => [`claim_${a}`, s('voices', 0.6, 0.55, [p], { voices: 1 })]),
  ) as Record<AnimalCry, Spec>),
} satisfies Record<string, Spec>;

export type SoundName = keyof typeof SPECS;
export const SOUND_NAMES = Object.keys(SPECS) as SoundName[];
export const SOUNDS = Object.fromEntries(
  SOUND_NAMES.map((name) => {
    const sp = SPECS[name] as Spec;
    return [name, { name, gap: 30, voices: 3, pitch: 0.05, ...sp } satisfies SoundDef];
  }),
) as Record<SoundName, SoundDef>;

/** File della variante i (da 0) di un suono. */
export function soundFile(name: SoundName, i: number): string {
  return SOUNDS[name].prompts.length > 1 ? `assets/sfx/${name}_${i + 1}.mp3` : `assets/sfx/${name}.mp3`;
}

// ---------------- musica ----------------
export type MusicName = 'menu_loop' | 'game_loop' | 'tension_loop' | 'gameover_sting';
export interface MusicDef {
  name: MusicName;
  seconds: number;
  loop: boolean;
  prompt: string;
}
export const MUSIC: Record<MusicName, MusicDef> = {
  menu_loop: {
    name: 'menu_loop',
    seconds: 90,
    loop: true,
    prompt:
      'hypnotic lo-fi psychedelic groove, wobbly detuned vintage synth organ lead, warm round analog bass, laid back swung drums with soft brushes, tape warble and saturation, smoky casino lounge mood, 92 BPM, minor key, seamless loop, instrumental',
  },
  game_loop: {
    name: 'game_loop',
    seconds: 355, // originale + passata filtrata (sezione più cupa) + originale: le giunzioni cadono sul punto di loop
    loop: true,
    prompt:
      'same hypnotic psychedelic card-game groove, slightly more driving, detuned organ melody with call and response, pulsing analog bass, steady swung drums, subtle vinyl crackle, tense but playful, 96 BPM, minor key, seamless loop, instrumental',
  },
  tension_loop: {
    name: 'tension_loop',
    seconds: 60,
    loop: true,
    prompt:
      'darker variation of a hypnotic psychedelic groove, low droning organ, heavier detuned bass, sparse ticking percussion, uneasy and suspenseful, 96 BPM, seamless loop, instrumental',
  },
  gameover_sting: {
    name: 'gameover_sting',
    seconds: 6,
    loop: false,
    prompt: 'short wobbly detuned organ sting resolving down, tape slowdown at the end, psychedelic lo-fi, instrumental',
  },
};
export const MUSIC_NAMES = Object.keys(MUSIC) as MusicName[];
export const musicFile = (n: MusicName) => `assets/music/${n}.mp3`;
