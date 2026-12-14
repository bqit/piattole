import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { host: true, port: 5300, strictPort: true },
  // zzfx si carica solo al primo clic: pre-ottimizzato per non far ricaricare la pagina in sviluppo
  optimizeDeps: { include: ['zzfx'] },
  preview: { host: true, port: 4173 },
  build: { chunkSizeWarningLimit: 2000 },
});
