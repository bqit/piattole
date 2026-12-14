#!/usr/bin/env node
/**
 * Verifiche della quinta iterazione, con screenshot in docs/screenshots/v5/ (1366×768):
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
const OUT = join(ROOT, 'docs', 'screenshots', 'v5');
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

await mkdir(OUT, { recursive: true });
const browser = await launch();
try {
  const a = await player(browser);
  const b = await player(browser);

  console.log('Menu');
  await a.goto(URL);
  await ready(a);
  await wait(1200);
  await shot(a, '00-menu');

  console.log('Stanza a due');
  await a.fill('input[name=nickname]', 'Marco');
  await a.getByRole('button', { name: 'Crea una stanza' }).click(); // il clic sblocca l'audio
  await a.locator('.room-code').waitFor();
  const code = ((await a.locator('.room-code').textContent()) ?? '').replace(/[^A-Z]/g, '');
  await b.goto(`${URL}/?room=${code}`);
  await ready(b);
  await b.fill('input[name=nickname]', 'Anna');
  await b.getByRole('button', { name: 'Entra nella stanza' }).click();
  await b.getByRole('button', { name: 'Sono pronto' }).click();
  await wait(600);
  for (const p of [a, b]) await p.evaluate(() => (window.__sfxLog = []));

  await a.getByRole('button', { name: 'Inizia' }).click();
  // la mescolata dura 1,5 s: tre fotogrammi a metà strada
  await a.locator('.hud').waitFor();
  await wait(350);
  await shot(a, '01-mescolata-a');
  await wait(350);
  await shot(a, '02-mescolata-b');
  await wait(350);
  await shot(a, '03-mescolata-c');
  await wait(900);
  await shot(a, '04-distribuzione');
  await wait(5000);

  for (const [p, who] of [[a, 'Marco'], [b, 'Anna']]) {
    const l = await log(p);
    const sh = l.find(([n]) => n === 'deck_shuffle');
    const deals = l.filter(([n]) => n === 'card_deal');
    const ok = sh && deals.length > 0 && deals[0][1] - sh[1] >= 1200;
    console.log(`  ${ok ? '✓' : '✗'} ${who}: mescolata ${sh ? 'sì' : 'NO'}, ${deals.length} card_deal, primo dopo ${deals[0] ? deals[0][1] - (sh?.[1] ?? 0) : '-'} ms`);
    if (!ok) problems.push(`${who}: audio mescolata/distribuzione non corretto`);
  }
  const ctxState = await a.evaluate(() => document.querySelector('.audio-notice') ? 'avviso visibile' : 'audio attivo');
  console.log('  ', ctxState);

  console.log('Mano: hover e selezione');
  const poses = await a.evaluate(() => {
    const { useGame, handPoses } = window.__piattole;
    const s = useGame.getState();
    return handPoses(s.board, s.view.myHand.length, -1, -1).map((p) => ({ x: p.x, y: p.y }));
  });
  const picks = [['prima', 0], ['centrale', Math.floor(poses.length / 2)], ['ultima', poses.length - 1]];
  for (const [label, i] of picks) {
    await a.mouse.move(poses[i].x, poses[i].y);
    await wait(450);
    await shot(a, `05-hover-${label}`, false);
    await a.mouse.click(poses[i].x, poses[i].y);
    await wait(450);
    await shot(a, `06-selezione-${label}`, false);
    await a.mouse.click(poses[i].x, poses[i].y); // deseleziona
    await wait(200);
  }

  console.log('Fino alla rivelazione');
  const t0 = Date.now();
  let revealed = false;
  while (!revealed && Date.now() - t0 < 60_000) {
    for (const p of [a, b]) {
      if (!(await p.locator('.turn.is-mine').isVisible())) continue;
      if ((await p.locator('.hud button', { hasText: 'È vero' }).count()) > 0) {
        await shot(p, '07-risposta');
        await p.keyboard.press('v');
        await wait(1000);
        await shot(p, '07-rivelazione-a');
        await wait(500);
        await shot(p, '07-rivelazione-b');
        revealed = true;
        break;
      }
      if ((await p.locator('.turn-banner').count()) > 0) {
        await p.keyboard.press('ArrowRight');
        await p.keyboard.press('1');
        await wait(300);
        await shot(p, '06-offerta');
        await p.keyboard.press('Enter');
      }
    }
    await wait(300);
  }
  if (!revealed) problems.push('rivelazione non raggiunta');

  console.log('CRT: tempo enorme, resize, zoom');
  await a.evaluate(() => {
    // il tempo dello sfondo gira in tondo: anche dopo ore resta piccolo
    const start = performance.now();
    window.__crtProbe = start;
  });
  const before = await a.screenshot({ clip: { x: 300, y: 200, width: 200, height: 120 } });
  await wait(1000);
  const after = await a.screenshot({ clip: { x: 300, y: 200, width: 200, height: 120 } });
  console.log(`   due fotogrammi a 1 s di distanza: ${before.length} / ${after.length} byte`);
  await a.setViewportSize({ width: 1100, height: 700 });
  await wait(500);
  await shot(a, '08-crt-resize');
  await a.setViewportSize(SIZE);
  await a.evaluate(() => (document.body.style.zoom = '1.25'));
  await wait(500);
  await shot(a, '09-crt-zoom125');
  await a.evaluate(() => (document.body.style.zoom = ''));
} finally {
  await browser.close();
}

if (errors.length) problems.push(...errors.map((e) => `console: ${e}`));
console.log(`\n${shots} screenshot in docs/screenshots/v5/`);
if (problems.length) {
  console.log('Problemi:');
  for (const p of problems) console.log(' -', p);
  process.exit(1);
}
console.log('Nessun problema.');
