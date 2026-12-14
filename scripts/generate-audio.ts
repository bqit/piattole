/**
 * Genera effetti e musica del gioco con ElevenLabs e li salva in client/public/assets/{sfx,music}/.
 *
 *   ELEVENLABS_API_KEY=... npm run generate:audio          (PowerShell: $env:ELEVENLABS_API_KEY="..."; npm run generate:audio)
 *   npm run generate:audio -- card_deal ui_hover           solo alcuni suoni (tutte le varianti)
 *   npm run generate:audio -- card_deal_2 --force          una sola variante, sovrascrivendo
 *   npm run generate:audio -- --music                      anche la musica (serve l'accesso a ElevenLabs Music)
 *   npm run generate:audio -- menu_loop --force            una sola traccia
 *
 * Prompt, durate e volumi: client/src/audio/manifest.ts. I file presenti vengono saltati senza --force.
 * Se c'è ffmpeg nel PATH, toglie il silenzio iniziale, taglia alla durata e (per la musica) chiude il loop
 * sovrapponendo la coda all'inizio e normalizza il volume.
 * Endpoint (docs ElevenLabs, dicembre 2026):
 *   POST /v1/sound-generation  { text, duration_seconds 0.5–30, prompt_influence, loop, model_id }
 *   POST /v1/music             { prompt, music_length_ms 3000–600000, model_id, force_instrumental }
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MUSIC, MUSIC_NAMES, SOUNDS, SOUND_NAMES, STYLE, musicFile, soundFile, type MusicName, type SoundName } from '../client/src/audio/manifest.ts';

const API = 'https://api.elevenlabs.io/v1';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'client', 'public');

const key = process.env.ELEVENLABS_API_KEY;
if (!key) {
  console.error('Manca ELEVENLABS_API_KEY. Esempio (PowerShell):  $env:ELEVENLABS_API_KEY="la-tua-chiave"; npm run generate:audio');
  console.error('Senza i file il gioco usa i suoni procedurali di riserva e resta senza musica.');
  process.exit(1);
}

const args = process.argv.slice(2);
const force = args.includes('--force');
const only = args.filter((a) => !a.startsWith('--'));
const withMusic = args.includes('--music') || only.some((a) => (MUSIC_NAMES as string[]).includes(a));

let ffmpeg = true;
try {
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
} catch {
  ffmpeg = false;
  console.warn('ffmpeg non trovato: salvo i file così come arrivano.');
}

async function post(path: string, body: unknown): Promise<Buffer> {
  const r = await fetch(`${API}${path}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key!, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}: ${(await r.text()).slice(0, 300)}`);
  return Buffer.from(await r.arrayBuffer());
}

function save(file: string, data: Buffer, filter: string | null): void {
  const path = join(OUT, file);
  mkdirSync(dirname(path), { recursive: true });
  if (!ffmpeg || !filter) return writeFileSync(path, data);
  const raw = `${path}.raw.mp3`;
  writeFileSync(raw, data);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', raw, ...filter.split('\u0000'), `${path}.tmp.mp3`]);
  renameSync(`${path}.tmp.mp3`, path);
  execFileSync(process.platform === 'win32' ? 'cmd' : 'rm', process.platform === 'win32' ? ['/c', 'del', raw.replaceAll('/', '\\')] : [raw]);
}

const sfxFilter = (sec: number, loop: boolean) =>
  ['-af', `silenceremove=start_periods=1:start_threshold=-45dB,atrim=0:${sec},afade=t=in:d=0.005${loop ? '' : `,afade=t=out:st=${Math.max(0, sec - 0.06)}:d=0.06`}`].join('\u0000');
const loopFilter = (d = 1.5) =>
  ['-filter_complex', `[0:a]atrim=start=${d},asetpts=PTS-STARTPTS[a];[0:a]atrim=0:${d},asetpts=PTS-STARTPTS[b];[a][b]acrossfade=d=${d}:c1=qsin:c2=qsin,loudnorm=I=-16:TP=-1.5`, '-ar', '44100', '-b:a', '160k'].join('\u0000');
const stingFilter = (sec: number) => ['-af', `atrim=0:${sec},afade=t=out:st=${sec - 0.6}:d=0.6,loudnorm=I=-16:TP=-1.5`].join('\u0000');

let made = 0;
let failed = 0;
for (const name of SOUND_NAMES) {
  const s = SOUNDS[name as SoundName];
  for (let i = 0; i < s.prompts.length; i++) {
    const file = soundFile(name, i);
    const base = file.split('/').pop()!.replace('.mp3', '');
    if (only.length && !only.includes(name) && !only.includes(base)) continue;
    if (!force && existsSync(join(OUT, file))) {
      console.log(`= ${base} (c'è già)`);
      continue;
    }
    try {
      const audio = await post('/sound-generation', {
        text: `${s.prompts[i]}, ${STYLE}`,
        duration_seconds: Math.max(0.5, Math.min(30, s.duration + 0.4)),
        prompt_influence: 0.6,
        loop: !!s.loop,
        model_id: 'eleven_text_to_sound_v2',
      });
      save(file, audio, sfxFilter(s.duration, !!s.loop));
      made++;
      console.log(`+ ${base}`);
    } catch (e) {
      failed++;
      console.error(`! ${base}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

if (withMusic) {
  for (const n of MUSIC_NAMES as MusicName[]) {
    const m = MUSIC[n];
    if (only.length && !only.includes(n) && !only.every((a) => a === '--music')) {
      if (only.some((a) => (MUSIC_NAMES as string[]).includes(a))) continue;
    }
    const file = musicFile(n);
    if (!force && existsSync(join(OUT, file))) {
      console.log(`= ${n} (c'è già)`);
      continue;
    }
    try {
      const audio = await post('/music', {
        prompt: m.prompt,
        music_length_ms: Math.max(3000, Math.round(m.seconds * 1000)),
        model_id: 'music_v2_5',
        force_instrumental: true,
      });
      save(file, audio, m.loop ? loopFilter() : stingFilter(m.seconds));
      made++;
      console.log(`+ ${n}`);
    } catch (e) {
      // niente accesso a Music: il gioco funziona lo stesso, solo senza colonna sonora
      console.error(`! ${n}: musica non disponibile con questa chiave (${e instanceof Error ? e.message : String(e)})`);
    }
  }
}

console.log(`Fatto: ${made} nuovi, ${failed} errori.`);
process.exit(failed ? 1 : 0);
