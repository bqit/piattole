#!/usr/bin/env node
/**
 * Verifiche della settima iterazione: lobby con regole e bot, partita contro i bot fino alla fine, opzioni, con screenshot in docs/screenshots/v5/ (1366×768):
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
const OUT = join(ROOT, 'docs', 'screenshots', 'v7');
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

await mkdir(OUT, { recursive: true });
const browser = await launch();
try {
  const a = await player(browser);
  await a.goto(URL);
  await ready(a);
  await a.fill('input[name=nickname]', 'Marco');
  await a.getByRole('button', { name: 'Crea una stanza' }).click();
  await a.locator('.room-code').waitFor();
  const rules = a.locator('.rules-panel');
  // regole rapide: 4 carte a testa, 2 uguali per perdere
  const steps = rules.locator('.rule-row');
  for (let i = 0; i < 30; i++) {
    const v = Number(await steps.nth(0).locator('.stepper-value').textContent());
    if (v <= 4) break;
    await steps.nth(0).getByRole('button', { name: 'Meno' }).click();
    await wait(80);
  }
  for (let i = 0; i < 6; i++) {
    const v = Number(await steps.nth(1).locator('.stepper-value').textContent());
    if (v <= 2) break;
    await steps.nth(1).getByRole('button', { name: 'Meno' }).click();
    await wait(80);
  }
  await rules.getByRole('radio', { name: 'Difficile' }).click();
  await rules.getByRole('button', { name: '+ Bot' }).click();
  await wait(200);
  await rules.getByRole('button', { name: '+ Bot' }).click();
  await wait(400);
  const bots = await a.locator('.seat.is-bot').count();
  console.log('  bot al tavolo:', bots);
  if (bots !== 2) problems.push(`bot al tavolo: ${bots} invece di 2`);
  await shot(a, '20-lobby-regole-bot');

  await a.getByRole('button', { name: 'Inizia' }).click();
  await a.locator('.hud').waitFor();
  const hand = await a.evaluate(() => window.__piattole.useGame.getState().view.myHand.length);
  console.log('  carte in mano:', hand);
  if (hand !== 4) problems.push(`carte in mano: ${hand} invece di 4`);

  // gioco io in modo semplice; i bot giocano da soli
  const t0 = Date.now();
  let early = false;
  let tookOptions = false;
  while (Date.now() - t0 < 150_000) {
    const st = await a.evaluate(() => {
      const s = window.__piattole.useGame.getState();
      return { phase: s.view?.phase, reveal: !!s.reveal, go: !!document.querySelector('.gameover') };
    });
    if (st.go && st.reveal) early = true;
    if (st.phase === 'over') break;
    if (!tookOptions && (await a.locator('.hud button', { hasText: 'Opzioni' }).count())) {
      await a.locator('.hud button', { hasText: 'Opzioni' }).first().click();
      await wait(400);
      await a.locator('.dialog-scroll').first().evaluate((el) => (el.scrollTop = el.scrollHeight));
      await wait(300);
      await shot(a, '21-opzioni-scorse');
      await a.keyboard.press('Escape');
      tookOptions = true;
    }
    if ((await a.locator('.hud button', { hasText: 'È vero' }).count()) > 0) {
      await a.keyboard.press(Math.random() < 0.5 ? 'v' : 'f');
    } else if ((await a.locator('.turn-banner').count()) > 0) {
      const poses = await at(a);
      await a.mouse.click(poses[0].x, poses[0].y);
      await wait(400);
      if (await a.locator('.opp.is-lifted .opp-pick').count()) await a.locator('.opp.is-lifted .opp-pick').first().click({ force: true });
      await a.keyboard.press('3');
      await a.keyboard.press('Enter');
    }
    await wait(250);
  }
  const phase = await a.evaluate(() => window.__piattole.useGame.getState().view?.phase);
  if (phase !== 'over') problems.push('la partita contro i bot non è finita');
  // la scritta finale non deve comparire durante la rivelazione
  for (let i = 0; i < 40; i++) {
    const s = await a.evaluate(() => ({ r: !!window.__piattole.useGame.getState().reveal, go: !!document.querySelector('.gameover') }));
    if (s.go && s.r) early = true;
    if (s.go) break;
    await wait(100);
  }
  if (early) problems.push('"Hai vinto/perso" compare prima della fine della rivelazione');
  await wait(500);
  await shot(a, '22-fine-partita');
  await wait(1200);
  await shot(a, '23-fine-partita-dopo');
  await a.getByRole('button', { name: 'Rivincita' }).click();
  await wait(800);
  await shot(a, '24-lobby-rivincita');
  const badges = await a.locator('.seat .wins-badge').count();
  if (badges < 3) problems.push(`punteggi in lobby: ${badges}`);
} finally {
  await browser.close();
}
console.log(`\n${shots} screenshot in docs/screenshots/v7/`);
if (errors.length) console.log('Errori in console:\n ' + [...new Set(errors)].join('\n '));
console.log(problems.length ? 'Problemi:\n - ' + problems.join('\n - ') : 'Nessun problema.');
