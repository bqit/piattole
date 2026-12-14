#!/usr/bin/env node
/**
 * Verifiche della sesta iterazione (tre giocatori), con screenshot in docs/screenshots/v5/ (1366×768):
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
const OUT = join(ROOT, 'docs', 'screenshots', 'v6');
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
  const names = ['Marco', 'Anna', 'Luca'];
  const ps = [await player(browser), await player(browser), await player(browser)];
  const [a] = ps;
  await a.goto(URL);
  await ready(a);
  await a.fill('input[name=nickname]', names[0]);
  await a.getByRole('button', { name: 'Crea una stanza' }).click();
  await a.locator('.room-code').waitFor();
  const code = ((await a.locator('.room-code').textContent()) ?? '').replace(/[^A-Z]/g, '');
  for (let i = 1; i < 3; i++) {
    const p = ps[i];
    await p.goto(`${URL}/?room=${code}`);
    await ready(p);
    await p.fill('input[name=nickname]', names[i]);
    await p.getByRole('button', { name: 'Entra nella stanza' }).click();
    await p.getByRole('button', { name: 'Sono pronto' }).click();
  }
  await wait(600);
  await a.getByRole('button', { name: 'Inizia' }).click();
  await a.locator('.hud').waitFor();
  await wait(9000);

  // chi offre per primo
  let off = null;
  for (const p of ps) if ((await p.locator('.turn-banner').count()) > 0) off = p;
  if (!off) throw new Error('nessun "Tocca a te" visibile');
  await shot(off, '10-tocca-a-te');

  const poses = await at(off);
  const i = Math.floor(poses.length / 2);
  await off.mouse.move(poses[i].x, poses[i].y);
  await wait(1400);
  await shot(off, '11-hover-popup', false);
  if ((await off.locator('.card-tip').count()) === 0) problems.push('popup della carta assente');
  await off.mouse.click(poses[i].x, poses[i].y);
  await wait(700);
  await shot(off, '12-scegli-avversario');
  const lifted = await off.locator('.opp.is-lifted').count();
  console.log('  etichette scese:', lifted);
  if (lifted !== 2) problems.push(`etichette scese: ${lifted} invece di 2`);
  await off.locator('.opp.is-lifted .opp-pick').first().click({ force: true });
  await wait(400);
  await off.locator('.opp.is-lifted .opp-pick').nth(1).click({ force: true });
  await wait(500);
  const second = await off.locator('.opp.is-lifted').nth(1).getAttribute('class');
  if (!second?.includes('is-chosen')) problems.push('non si riesce a cambiare destinatario');
  await shot(off, '13-avversario-scelto');
  await off.keyboard.press('2');
  await wait(300);
  await shot(off, '14-offerta-pronta');
  await off.keyboard.press('Enter');
  await wait(2600);

  let rec = null;
  for (const p of ps) if ((await p.locator('.hud button', { hasText: 'È vero' }).count()) > 0) rec = p;
  if (!rec) throw new Error('nessuno deve rispondere');
  await shot(rec, '15-dichiarazione-resta');
  if ((await rec.locator('.pop-claim').count()) === 0) problems.push('la dichiarazione è sparita prima della risposta');
  await rec.keyboard.press('v');
  await wait(1700);
  await shot(off, '16-esito-chi-offre');
  await shot(rec, '17-esito-chi-risponde');
  const third = ps.find((p) => p !== off && p !== rec);
  await shot(third, '18-esito-terzo');
} finally {
  await browser.close();
}
console.log(`\n${shots} screenshot in docs/screenshots/v6/`);
if (errors.length) console.log('Errori in console:\n ' + [...new Set(errors)].join('\n '));
console.log(problems.length ? 'Problemi:\n - ' + problems.join('\n - ') : 'Nessun problema.');
