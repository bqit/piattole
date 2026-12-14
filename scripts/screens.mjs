#!/usr/bin/env node
/**
 * Prova end-to-end con screenshot, a 1366×768 e 1920×1080:
 *   lobby, distribuzione, tocca a me, pannello di offerta, pannello di risposta, rivelazione,
 *   fine partita (partita a 2 giocata fino in fondo), passaggio a 3 giocatori (con 2 bot), tavolo a 8 (7 bot fermi).
 * Controlla anche che la barra azioni non si sposti mai (né col mouse sulla mano né tra un turno e l'altro)
 * e che la pagina non lanci errori JavaScript.
 * Gli screenshot finiscono in docs/screenshots/v4/.
 *
 *   npm run dev          (in un altro terminale)
 *   npm run screens
 *
 * Usa Chrome o Edge già installati (playwright-core non scarica browser).
 * Variabili: CLIENT_URL (default http://localhost:5300), BROWSER=chrome|msedge, SIZES=1366x768,1920x1080.
 */
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs', 'screenshots', 'v4');
const URL = process.env.CLIENT_URL ?? 'http://localhost:5300';
const SIZES = (process.env.SIZES ?? '1366x768,1920x1080').split(',').map((s) => {
  const [width, height] = s.split('x').map(Number);
  return { width, height };
});
const ONLY = process.env.ONLY?.split(',');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shots = [];
const problems = [];

async function launch() {
  const channels = process.env.BROWSER ? [process.env.BROWSER] : ['chrome', 'msedge'];
  for (const channel of channels) {
    try {
      return await chromium.launch({ channel, args: ['--use-angle=default', '--autoplay-policy=no-user-gesture-required'] });
    } catch {
      /* prova il prossimo */
    }
  }
  throw new Error('Nessun Chrome o Edge trovato: installane uno o imposta BROWSER.');
}

async function player(browser, size, settings = { speed: 2 }) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1 });
  await ctx.addInitScript((s) => localStorage.setItem('piattole.settings.v5', JSON.stringify({ volume: 0, muted: true, ...s })), settings);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => {
    console.log('  [errore pagina]', e.message);
    problems.push(`errore JS: ${e.message}`);
  });
  return page;
}

async function shot(page, size, name) {
  const file = join(OUT, `${name}-${size.width}.png`);
  await page.mouse.move(size.width - 4, 80); // il mouse fuori dalle carte
  await page.screenshot({ path: file });
  shots.push(file);
  console.log('  ✓', `${name}-${size.width}`);
}

async function ready(page) {
  await page.locator('.logo-art').first().waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => !document.querySelector('[role=progressbar]'), null, { timeout: 30_000 });
}

async function createRoom(page, name) {
  await page.goto(URL);
  await ready(page);
  await page.fill('input[name=nickname]', name);
  await page.getByRole('button', { name: 'Crea una stanza' }).click();
  await page.locator('.room-code').waitFor();
  return ((await page.locator('.room-code').textContent()) ?? '').replace(/[^A-Z]/g, '');
}

/** La barra azioni resta ferma mentre il mouse attraversa la mano, e sempre nello stesso posto? */
const actionBoxes = new Map();
async function checkPanelStill(page, size) {
  const panel = page.locator('.actions');
  const before = await panel.boundingBox();
  for (let x = 80; x < size.width - 80; x += 60) {
    await page.mouse.move(x, size.height - 90);
    await wait(16);
  }
  await wait(250);
  const after = await panel.boundingBox();
  const moved = !before || !after || Math.abs(before.x - after.x) > 0.5 || Math.abs(before.y - after.y) > 0.5;
  if (moved) problems.push(`${size.width}: la barra azioni si è spostata col mouse (${JSON.stringify(before)} → ${JSON.stringify(after)})`);
  const first = actionBoxes.get(size.width);
  if (!first) actionBoxes.set(size.width, after);
  else if (after && (Math.abs(first.x - after.x) > 0.5 || Math.abs(first.y - after.y) > 0.5))
    problems.push(`${size.width}: la barra azioni non è sempre nello stesso posto (${JSON.stringify(first)} → ${JSON.stringify(after)})`);
  console.log(moved ? '  ✗ la barra azioni si sposta col mouse' : '  ✓ la barra azioni resta ferma');
}

const myOfferTurn = async (page) => (await page.locator('.hud button', { hasText: /^Offri/ }).count()) > 0;
const responding = async (page) => (await page.locator('.hud button', { hasText: 'È vero' }).count()) > 0;
const choosing = (page) => page.locator('.choice.is-open');

/** Una mossa per chi ha il turno. Restituisce false se la partita è finita. */
async function step(pages, seen, size) {
  for (const page of pages) {
    if (await page.locator('.gameover').isVisible()) return false;
  }
  for (const page of pages) {
    if (!(await page.locator('.turn.is-mine').isVisible())) continue;
    if (await responding(page)) {
      if (!seen.response) {
        seen.response = true;
        await checkPanelStill(page, size);
        await shot(page, size, '05-risposta');
      }
      await page.keyboard.press(Math.random() < 0.5 ? 'v' : 'f');
      if (!seen.reveal) {
        seen.reveal = true;
        await wait(900);
        await shot(page, size, '06-rivelazione');
      }
      return true;
    }
    if (await myOfferTurn(page)) {
      if (!seen.turn) {
        seen.turn = true;
        await shot(page, size, '03-tocca-a-me');
      }
      await page.keyboard.press('ArrowRight');
      if (!(await choosing(page).isVisible())) {
        await wait(300);
        return true;
      }
      await page.keyboard.press(String(1 + Math.floor(Math.random() * 8)));
      if (!seen.offer) {
        seen.offer = true;
        await wait(250);
        await checkPanelStill(page, size);
        await shot(page, size, '04-offerta');
      }
      await page.keyboard.press('Enter');
      return true;
    }
  }
  await wait(250);
  return true;
}

async function twoPlayers(browser, size) {
  console.log(`Partita a 2 giocatori, ${size.width}×${size.height}`);
  const a = await player(browser, size);
  const b = await player(browser, size);
  const code = await createRoom(a, 'Marco');

  // il secondo giocatore entra dal link d'invito
  await b.goto(`${URL}/?room=${code}`);
  await ready(b);
  await b.fill('input[name=nickname]', 'Anna');
  await b.getByRole('button', { name: 'Entra nella stanza' }).click();
  await b.getByRole('button', { name: 'Sono pronto' }).click();
  await b.locator('#chat-input').fill('Ciao Marco, preparati a perdere');
  await b.keyboard.press('Enter');
  await wait(700);
  await shot(a, size, '01-lobby');

  await a.getByRole('button', { name: 'Inizia' }).click();
  await wait(1700);
  await shot(a, size, '02-distribuzione');
  await wait(4000);

  const seen = {};
  const t0 = Date.now();
  while (Date.now() - t0 < 8 * 60_000) {
    if (!(await step([a, b], seen, size))) break;
  }
  await wait(1800);
  const loserIsA = (await a.locator('#go-title').textContent())?.includes('perso');
  await shot(loserIsA ? a : b, size, '07-fine-partita');
  await a.context().close();
  await b.context().close();
}

async function joinByLink(browser, size, code, name) {
  const p = await player(browser, size);
  await p.goto(`${URL}/?room=${code}`);
  await ready(p);
  await p.fill('input[name=nickname]', name);
  await p.getByRole('button', { name: 'Entra nella stanza' }).click();
  await p.getByRole('button', { name: 'Sono pronto' }).click();
  return p;
}

/** Chi deve offrire rifila una carta a `toName` (se c'è la scelta), dichiarando a caso. */
async function offerTo(page, toName) {
  await page.keyboard.press('ArrowRight');
  await choosing(page).waitFor({ timeout: 5_000 }).catch(() => {});
  const target = page.locator('.chip-player', { hasText: toName });
  if (await target.count()) await target.first().click();
  else if (await page.locator('.chip-player').count()) await page.locator('.chip-player').first().click();
  await page.keyboard.press(String(1 + Math.floor(Math.random() * 8)));
  await page.keyboard.press('Enter');
}

async function threePlayersPass(browser, size) {
  console.log(`Passaggio a 3 giocatori, ${size.width}×${size.height}`);
  const a = await player(browser, size);
  const code = await createRoom(a, 'Carla');
  const b = await joinByLink(browser, size, code, 'Dario');
  const c = await joinByLink(browser, size, code, 'Elena');
  try {
    await a.waitForFunction(() => document.querySelectorAll('.seat:not(.empty)').length === 3 && !document.querySelector('.lobby-actions .btn.primary[disabled]'), null, {
      timeout: 20_000,
    });
    await a.getByRole('button', { name: 'Inizia' }).click();
    const t0 = Date.now();
    let done = false;
    while (!done && Date.now() - t0 < 4 * 60_000) {
      if (await a.locator('.gameover').isVisible()) break;
      if (await responding(a)) {
        if (await a.getByRole('button', { name: 'Passa', exact: true }).isEnabled()) {
          await a.keyboard.press('p');
          await choosing(a).waitFor({ timeout: 10_000 });
          await wait(400);
          await shot(a, size, '08-passaggio-3-giocatori');
          done = true;
          break;
        }
        await a.keyboard.press('v');
      } else if (await myOfferTurn(a)) {
        await offerTo(a, 'Dario');
      }
      for (const p of [b, c]) {
        if (await responding(p)) await p.keyboard.press(Math.random() < 0.5 ? 'v' : 'f');
        else if (await choosing(p).isVisible()) {
          await p.locator('.chip-player').first().click();
          await p.keyboard.press('Enter');
        } else if (await myOfferTurn(p)) await offerTo(p, 'Carla');
      }
      await wait(250);
    }
    if (!done) {
      problems.push(`${size.width}: nessun passaggio a 3 catturato`);
      await shot(a, size, 'debug-3-giocatori');
    }
  } finally {
    for (const p of [a, b, c]) await p.context().close();
  }
}

async function eightPlayers(browser, size) {
  console.log(`Tavolo a 8, ${size.width}×${size.height}`);
  const a = await player(browser, size, { speed: 1 });
  const code = await createRoom(a, 'Carla');
  const bots = spawn(process.execPath, [join(ROOT, 'scripts', 'bots.mjs'), code, '7', '--idle'], { stdio: 'ignore' });
  try {
    await a.waitForFunction(() => document.querySelectorAll('.seat:not(.empty)').length === 8 && !document.querySelector('.lobby-actions .btn.primary[disabled]'), null, {
      timeout: 20_000,
    });
    await a.getByRole('button', { name: 'Inizia' }).click();
    await wait(9000);
    await shot(a, size, '09-tavolo-8-giocatori');
  } finally {
    bots.kill();
    await a.context().close();
  }
}

await mkdir(OUT, { recursive: true });
const browser = await launch();
const run = (name) => !ONLY || ONLY.includes(name);
try {
  for (const size of SIZES) {
    if (run('two')) await twoPlayers(browser, size);
    if (run('three')) await threePlayersPass(browser, size);
    if (run('eight')) await eightPlayers(browser, size);
  }
} finally {
  await browser.close();
}
console.log(`\n${shots.length} screenshot in docs/screenshots/v4/`);
if (problems.length) {
  console.log('\nProblemi:');
  for (const p of problems) console.log(' -', p);
  process.exitCode = 1;
} else {
  console.log('Nessun problema: barra azioni ferma, nessun errore JavaScript.');
}
