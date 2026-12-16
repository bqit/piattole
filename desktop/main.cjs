/**
 * Piattole per Windows.
 *
 * L'app è un guscio: apre il gioco online, quindi il gioco è sempre l'ultima versione pubblicata
 * su Render. Il guscio stesso si aggiorna da solo con electron-updater leggendo le Release di GitHub.
 * Se il server sta dormendo (piano gratuito di Render) si vede una schermata d'attesa finché non risponde.
 */
const { app, BrowserWindow, dialog, shell, Menu, net, ipcMain } = require('electron');
const path = require('node:path');
const { autoUpdater } = require('electron-updater');
const { createPresence } = require('./discord.cjs');

/** Application ID dell'app Discord (Developer Portal). Vuoto: Rich Presence spenta. */
const DISCORD_CLIENT_ID = process.env.PIATTOLE_DISCORD_ID || require('./package.json').discordClientId || '';
let presence = null;

const GAME_URL = process.env.PIATTOLE_URL || 'https://piattole.onrender.com';
const GAME_ORIGIN = new URL(GAME_URL).origin;

let win = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1366,
    height: 800,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#141a2b',
    title: 'Piattole',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());

  // prima la schermata d'attesa: controlla il server e poi passa al gioco
  void win.loadFile(path.join(__dirname, 'loading.html')).then(() => waitForServer());

  // dentro la finestra solo il gioco; ogni altro link si apre nel browser
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('file:') || new URL(url).origin === GAME_ORIGIN) return;
    e.preventDefault();
    void shell.openExternal(url);
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  // F11 schermo intero, F5 ricarica, Ctrl+Shift+I strumenti (per i problemi)
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') win.setFullScreen(!win.isFullScreen());
    else if (input.key === 'F5') win.webContents.reload();
    else if (input.control && input.shift && input.key.toLowerCase() === 'i') win.webContents.toggleDevTools();
    else return;
    e.preventDefault();
  });

  win.on('enter-full-screen', () => win.webContents.send('app:fullscreen-changed', true));
  win.on('leave-full-screen', () => win.webContents.send('app:fullscreen-changed', false));

  win.on('closed', () => {
    win = null;
  });
}

/** Aspetta che il server risponda (si sveglia in circa un minuto), poi apre il gioco. */
async function waitForServer() {
  const start = Date.now();
  for (;;) {
    if (!win) return;
    try {
      const r = await net.fetch(`${GAME_URL}/health`, { cache: 'no-store' });
      if (r.ok) return void win.loadURL(GAME_URL);
    } catch {}
    const s = Math.round((Date.now() - start) / 1000);
    if (s > 6) void win.webContents.executeJavaScript(`window.waiting && window.waiting(${s})`).catch(() => {});
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/** I comandi che il gioco può dare all'app: solo dalla pagina del gioco. */
function setupBridge() {
  const fromGame = (e) => {
    try {
      return new URL(e.senderFrame.url).origin === GAME_ORIGIN;
    } catch {
      return false;
    }
  };
  ipcMain.on('app:quit', (e) => {
    if (fromGame(e)) app.quit();
  });
  ipcMain.on('app:fullscreen', (e, on) => {
    if (fromGame(e) && win) win.setFullScreen(!!on);
  });
  ipcMain.handle('app:is-fullscreen', () => !!win?.isFullScreen());
  if (/^\d{15,22}$/.test(DISCORD_CLIENT_ID)) presence = createPresence(DISCORD_CLIENT_ID);
  ipcMain.on('app:presence', (e, a) => {
    if (fromGame(e) && presence) presence.set(a && typeof a === 'object' ? a : null);
  });
  app.on('before-quit', () => presence?.close());
}

function setupUpdates() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', async (info) => {
    if (!win) return;
    const r = await dialog.showMessageBox(win, {
      type: 'info',
      buttons: ['Riavvia ora', 'Più tardi'],
      defaultId: 0,
      cancelId: 1,
      title: 'Aggiornamento pronto',
      message: `È pronta la versione ${info.version} di Piattole.`,
      detail: 'Riavvia ora per installarla, oppure si installerà da sola quando chiudi il gioco.',
    });
    if (r.response === 0) autoUpdater.quitAndInstall();
  });
  autoUpdater.on('error', (err) => console.error('aggiornamento:', err?.message ?? err));
  void autoUpdater.checkForUpdates().catch(() => {});
  // ricontrolla ogni 2 ore per chi tiene il gioco aperto a lungo
  setInterval(() => void autoUpdater.checkForUpdates().catch(() => {}), 2 * 60 * 60 * 1000);
}

// una sola finestra: se si riapre l'app, torna in primo piano quella già aperta
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    setupBridge();
    createWindow();
    setupUpdates();
  });
  app.on('window-all-closed', () => app.quit());
}
