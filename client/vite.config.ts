import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

/** Versione dal package.json della radice, mostrata come v000.000.000. */
const version = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;
const shown = 'v' + version.split('.').map((n) => n.padStart(3, '0')).join('.');

export default defineConfig({
  plugins: [react()],
  define: { __APP_VERSION__: JSON.stringify(shown) },
  server: { host: true, port: 5300, strictPort: true },
  // zzfx si carica solo al primo clic: pre-ottimizzato per non far ricaricare la pagina in sviluppo
  optimizeDeps: { include: ['zzfx'] },
  preview: { host: true, port: 4173 },
  build: { chunkSizeWarningLimit: 2000 },
});
