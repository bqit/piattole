#!/usr/bin/env node
/**
 * Ottava iterazione: modalità (MODE=seer|steal|shapeshift|royale|classic), regole nel riquadro laterale,
 * carte davanti a sinistra del tavolo, scritta con la risposta. Partita contro i bot fino alla fine.
 * (Era: verifiche della settima iterazione: lobby con regole e bot, partita contro i bot fino alla fine, opzioni, con screenshot in docs/screenshots/v5/ (1366×768):
 *   menu col logo, mescolata a metà (3 fotogrammi), distribuzione, hover/selezione su prima, centrale e ultima
 *   carta della mano, rivelazione, CRT con tempo enorme / resize / zoom.
 * Due browser con l'audio acceso: entrambi devono "suonare" deck_shuffle e poi card_deal (registro __sfxLog,
 * attivo solo in sviluppo) e la distribuzione deve partire dopo la mescolata.
 *
 *   npm run dev      (in un altro terminale)
 *   npm run screens:v5
 */
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'screenshots', 'v9');
const URL = process.env.CLIENT_URL ?? 'http://localhost:5300';
const SIZE = { width: 1366, height: 768 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const errors = [];
let shots = 0;

async function launch() {
  for (const channel of process.env.BROWSER ? [process.env.BROWSER] : ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, args: ['--use-angle=default', '--autoplay-policy=no-user-gesture-required'] });
    } catch {
      /* il prossimo */
    }
  }
  throw new Error('Nessun Chrome o Edge trovato.');
}

async function player(browser, settings = {}) {
  const ctx = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1 });
  await ctx.addInitScript((s) => localStorage.setItem('piattole.settings.v5', JSON.stringify(s)), { speed: 1, volume: 0.6, muted: false, music: true, ...settings });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return page;
}

async function shot(page, name, mouseAway = true) {
  if (mouseAway) await page.mouse.move(SIZE.width - 4, 80);
  await page.screenshot({ path: join(OUT, `${name}.png`) });
  shots++;
  console.log('  ✓', name);
}

async function ready(page) {
  await page.locator('.logo-art').first().waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => !document.querySelector('[role=progressbar]'), null, { timeout: 30_000 });
}

const log = (page) => page.evaluate(() => window.__sfxLog ?? []);


const at = (p) => p.evaluate(() => {
  const { useGame, handPoses } = window.__piattole;
  const s = useGame.getState();
  return handPoses(s.board, s.view.myHand.length, -1, -1).map((q) => ({ x: q.x, y: q.y }));
});



// Nona iterazione: timer del turno. Due persone e un bot; chi è di turno chiude la scheda:
// entro pochi secondi gli finisce davanti una carta e si va avanti. Poi un turno lasciato scadere a schermo.
const st = (p) => p.evaluate(() => {
  const s = window.__piattole.useGame.getState();
  return { active: s.view?.game?.activePlayerId, me: s.view?.meId, phase: s.view?.phase, pens: s.view?.players.map((x) => x.penalties.length).join(','), log: s.view?.log.at(-1)?.text };
});
await mkdir(OUT, { recursive: true });
const browser = await launch();
try {
  const a = await player(browser);
  await a.goto(URL);
  await ready(a);
  await a.fill('input[name=nickname]', 'Marco');
  await a.getByRole('button', { name: 'Crea una stanza' }).click();
  await a.locator('.room-code').waitFor();
  const code = ((await a.locator('.room-code').textContent()) ?? '').replace(/[^A-Z]/g, '');
  const b = await player(browser);
  await b.goto(`${URL}/?room=${code}`);
  await ready(b);
  await b.fill('input[name=nickname]', 'Luca');
  await b.getByRole('button', { name: 'Entra nella stanza' }).click();
  await b.getByRole('button', { name: 'Sono pronto' }).click();
  await a.locator('.rules-toggle').click();
  await a.locator('.rules-panel').getByRole('button', { name: '+ Bot' }).click();
  await wait(500);
  await a.getByRole('button', { name: 'Inizia' }).click();
  await a.locator('.hud').waitFor();
  // si aspetta che tocchi a Luca
  let s;
  for (let i = 0; i < 200; i++) {
    s = await st(a);
    const bView = await st(b);
    if (s.active === bView.me) break;
    // se tocca a me gioco una carta a Luca
    if (s.active === s.me && (await a.locator('.turn-banner').count())) {
      const poses = await at(a);
      await a.mouse.click(poses[0].x, poses[0].y);
      await wait(300);
      if (await a.locator('.opp.is-lifted .opp-pick').count()) await a.locator('.opp.is-lifted .opp-pick', { hasText: 'Luca' }).click({ force: true });
      await a.keyboard.press('1');
      await a.keyboard.press('Enter');
    }
    await wait(300);
  }
  const lucaId = await b.evaluate(() => window.__piattole.useGame.getState().view.meId);
  if (s.active !== lucaId) problems.push('non è mai toccato a Luca');
  await wait(3000);
  await shot(a, '41-tocca-a-luca-timer');
  const before = await st(a);
  await b.context().close();
  const t0 = Date.now();
  let moved = false;
  while (Date.now() - t0 < 20_000) {
    const now = await st(a);
    if (now.active !== lucaId) { moved = true; console.log('  dopo', Math.round((Date.now() - t0) / 1000), 's:', now.log); break; }
    await wait(250);
  }
  if (!moved) problems.push('Luca è uscito e il gioco non va avanti');
  await wait(600);
  await shot(a, '42-tempo-scaduto-luca');
  console.log('  penalità prima', before.pens, 'dopo', (await st(a)).pens);
  // ora lascio scadere il mio turno
  for (let i = 0; i < 120; i++) {
    const n = await st(a);
    if (n.active === n.me && (await a.locator('.turn-timer').count())) break;
    if (n.phase !== 'playing') break;
    if ((await a.locator('.hud button', { hasText: 'È vero' }).count()) > 0) await a.keyboard.press('v');
    await wait(500);
  }
  if (await a.locator('.turn-timer').count()) {
    await shot(a, '43-mio-timer');
    for (let i = 0; i < 80 && (await a.locator('.turn-timer').count()); i++) {
      if (i === 44) await shot(a, '44-mio-timer-rosso');
      await wait(500);
    }
    await wait(500);
    await shot(a, '45-mio-tempo-scaduto');
  } else problems.push('il mio timer non è comparso');
} finally {
  await browser.close();
}
console.log(`${shots} screenshot in docs/screenshots/v9/`);
if (errors.length) console.log('Errori in pagina:\n ' + [...new Set(errors)].slice(0, 10).join('\n '));
console.log(problems.length ? 'Problemi:\n - ' + problems.join('\n - ') : 'Nessun problema.');
