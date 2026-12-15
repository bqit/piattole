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
const OUT = join(ROOT, 'docs', 'screenshots', 'v8');
const URL = process.env.CLIENT_URL ?? 'http://localhost:5300';
const SIZE = { width: 1366, height: 768 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const L = (it, en) => (process.env.UI_LANG === 'en' ? en : it);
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
  await ctx.addInitScript((s) => localStorage.setItem('piattole.settings.v5', JSON.stringify(s)), { speed: 1, volume: 0.6, muted: false, music: true, lang: process.env.UI_LANG ?? 'it', ...settings });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return page;
}

const ITALIAN = /\b(il|della|che|non|una|carta|carte|tocca|stanza|partita|sceglie|giocatori|chi|perde|dalla|regala|mosse|esci|turno|davanti|vinte|pronto)\b/i;

async function shot(page, name, mouseAway = true) {
  if (mouseAway) await page.mouse.move(SIZE.width - 4, 80);
  if (process.env.UI_LANG === 'en') {
    // in inglese non deve restare italiano a schermo (nomi e chat a parte)
    const left = await page.evaluate((src) => {
      const re = new RegExp(src, 'i');
      const out = [];
      const it = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = it.nextNode(); n; n = it.nextNode()) {
        const el = n.parentElement;
        if (!el || el.closest('[translate="no"], .msg-text') || !el.getClientRects().length) continue;
        const v = n.nodeValue.trim();
        if (v && re.test(v)) out.push(v);
      }
      for (const el of document.querySelectorAll('[aria-label],[title],[placeholder]'))
        for (const a of ['aria-label', 'title', 'placeholder']) {
          const v = el.getAttribute(a);
          if (v && re.test(v)) out.push(`@${a}: ${v}`);
        }
      return [...new Set(out)];
    }, ITALIAN.source);
    if (left.length) problems.push(`${name}: italiano rimasto → ${left.join(' | ')}`);
  }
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


const MODE = process.env.MODE ?? 'seer';
const MODE_LABEL = { classic: L('Classica', 'Classic'), royale: 'Battle Royale', steal: L('Rubacarta', 'Card Thief'), seer: L('Veggente', 'Seer'), shapeshift: L('Mutaforma', 'Shapeshifter') }[MODE];
const BOTS = MODE === 'royale' ? 3 : 2;
const seen = new Set();
const once = async (page, key, name, sel) => {
  if (seen.has(key)) return;
  if ((await page.locator(sel).count()) === 0) return;
  seen.add(key);
  await wait(250);
  await shot(page, `${MODE}-${name}`, false);
};

await mkdir(OUT, { recursive: true });
const browser = await launch();
try {
  const a = await player(browser, { speed: 2 });
  await a.goto(URL);
  await ready(a);
  await a.fill('input[name=nickname]', 'Marco');
  await a.getByRole('button', { name: L('Crea una stanza', 'Create a room') }).click();
  await a.locator('.room-code').waitFor();
  const scroll = await a.evaluate(() => {
    const el = document.querySelector('.screen');
    return el ? el.scrollHeight - el.clientHeight : 0;
  });
  if (scroll > 2) problems.push(`la lobby scorre di ${scroll}px`);
  if (MODE === 'seer') await shot(a, '30-lobby-regole-chiuse');
  await a.locator('.rules-toggle').click();
  const rules = a.locator('.rules-panel');
  await rules.getByRole('radio', { name: MODE_LABEL }).click();
  await rules.getByRole('radio', { name: L('A turni', 'In rotation') }).click();
  const steps = rules.locator('.rule-row:has(.stepper-value)');
  for (let i = 0; i < 30; i++) {
    const v = Number(await steps.nth(0).locator('.stepper-value').textContent());
    if (v <= 5) break;
    await steps.nth(0).getByRole('button', { name: L('Meno', 'Less') }).click();
    await wait(60);
  }
  for (let i = 0; i < 6; i++) {
    const v = Number(await steps.nth(1).locator('.stepper-value').textContent());
    if (v <= (MODE === 'royale' ? 2 : 3)) break;
    await steps.nth(1).getByRole('button', { name: L('Meno', 'Less') }).click();
    await wait(60);
  }
  for (let i = 0; i < BOTS; i++) {
    await rules.getByRole('button', { name: '+ Bot' }).click();
    await wait(250);
  }
  await wait(300);
  await shot(a, `${MODE}-31-lobby-regole-aperte`);

  await a.getByRole('button', { name: L('Inizia', 'Start') }).click();
  await a.locator('.hud').waitFor();

  const t0 = Date.now();
  let acted = 0;
  while (Date.now() - t0 < 240_000) {
    const phase = await a.evaluate(() => window.__piattole.useGame.getState().view?.phase);
    if (phase === 'over') break;
    await once(a, 'pens', '32-carte-davanti', '.my-pens li');
    await once(a, 'said', '33-risposta', '.said');
    await once(a, 'out', '34-fuori', '.opp.is-out');
    const gift = a.locator('[aria-label="Regala"]');
    if (await gift.count()) {
      await shot(a, `${MODE}-35-regalo`);
      const poses = await at(a);
      await a.mouse.click(poses[0].x, poses[0].y);
      await wait(300);
      await gift.locator('button').click();
    } else if ((await a.locator('.hud button', { hasText: L('È vero', 'True') }).count()) > 0) {
      const lie = Math.random() < 0.6;
      await a.keyboard.press(lie ? 'f' : 'v');
      if (lie && MODE === 'seer') {
        await a.locator('[aria-label="Che animale è"]').waitFor({ timeout: 3000 });
        await once(a, 'seerbar', '36-veggente-animale', '[aria-label="Che animale è"]');
        await a.locator('[aria-label="Che animale è"] .chip').nth(Math.floor(Math.random() * 7)).click();
      }
    } else if ((await a.locator('.turn-banner').count()) > 0) {
      const steal = a.locator('.actions button', { hasText: L('Ruba (', 'Steal (') });
      const muta = a.locator('.actions button', { hasText: L('Muta (', 'Transform (') });
      if (await steal.count()) {
        await steal.click();
        await wait(400);
        await shot(a, `${MODE}-37-ruba`);
        await a.locator('.opp.is-lifted .opp-pick').first().click({ force: true });
        await wait(1500);
        await shot(a, `${MODE}-38-ruba-fatto`);
      } else if (await muta.count()) {
        await muta.click();
        await wait(300);
        const bar = a.locator('[aria-label="Trasforma"]');
        await bar.locator('.chip').first().click();
        const ins = bar.locator('.chip:not([disabled])');
        await ins.nth((await ins.count()) - 1).click();
        await shot(a, `${MODE}-37-muta`);
        await bar.getByRole('button', { name: L('Trasforma', 'Transform') }).click();
        await wait(700);
        await shot(a, `${MODE}-38-muta-fatto`);
      }
      const poses = await at(a);
      if (!poses.length) { await wait(300); continue; }
      await a.mouse.click(poses[0].x, poses[0].y);
      await wait(400);
      if (await a.locator('.opp.is-lifted .opp-pick').count()) await a.locator('.opp.is-lifted .opp-pick').first().click({ force: true });
      if (!seen.has('pick') && acted > 0) { seen.add('pick'); await shot(a, `${MODE}-39-scelta`); }
      await a.keyboard.press(String(1 + Math.floor(Math.random() * 8)));
      await a.keyboard.press('Enter');
      acted++;
    }
    await wait(250);
  }
  const phase = await a.evaluate(() => window.__piattole.useGame.getState().view?.phase);
  if (phase !== 'over') problems.push('la partita contro i bot non è finita');
  await wait(4500);
  await shot(a, `${MODE}-40-fine`);
} finally {
  await browser.close();
}
console.log(`${shots} screenshot in docs/screenshots/v8/`);
if (errors.length) console.log('Errori in pagina:\n ' + [...new Set(errors)].slice(0, 10).join('\n '));
console.log(problems.length ? 'Problemi:\n - ' + problems.join('\n - ') : 'Nessun problema.');
