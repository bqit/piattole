/**
 * Ponte minimo tra il gioco e l'app: chiudere l'app e passare tra finestra e schermo intero.
 * Il gioco lo trova in window.piattoleDesktop (nel browser non c'è).
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('piattoleDesktop', {
  quit: () => ipcRenderer.send('app:quit'),
  setPresence: (a) => ipcRenderer.send('app:presence', a ?? null),
  setFullscreen: (on) => ipcRenderer.send('app:fullscreen', !!on),
  isFullscreen: () => ipcRenderer.invoke('app:is-fullscreen'),
  onFullscreen: (cb) => {
    const fn = (_e, on) => cb(!!on);
    ipcRenderer.on('app:fullscreen-changed', fn);
    return () => ipcRenderer.removeListener('app:fullscreen-changed', fn);
  },
});
