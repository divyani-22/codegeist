import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Real public sample (ULB credit-card fraud, day 1 vs day 2) for the CSV check's "Load sample data" button.
// Single source of truth stays in datasets/real/ulb_creditcard; this copies it into the bundle as static files.
const DATA = resolve(__dirname, '../../../datasets/real/ulb_creditcard');
const SAMPLES: Record<string, string> = { 'ulb-reference.csv': 'reference.csv', 'ulb-production.csv': 'production.csv' };
function realSamples() {
  return {
    name: 'modelaudit-real-samples',
    configureServer(server: { middlewares: { use: (fn: (req: { url?: string }, res: { setHeader: (k: string, v: string) => void; end: (b: Buffer) => void }, next: () => void) => void) => void } }) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.match(/\/samples\/(ulb-(?:reference|production)\.csv)/);
        if (!m || !existsSync(resolve(DATA, SAMPLES[m[1]]))) return next();
        res.setHeader('Content-Type', 'text/csv');
        res.end(readFileSync(resolve(DATA, SAMPLES[m[1]])));
      });
    },
    writeBundle() {
      if (!existsSync(DATA)) return;
      mkdirSync(resolve(__dirname, 'dist/samples'), { recursive: true });
      for (const [to, from] of Object.entries(SAMPLES)) copyFileSync(resolve(DATA, from), resolve(__dirname, 'dist/samples', to));
    },
  };
}


// Forge serves Custom UI from a sub-path, so every asset URL must be relative (`./assets/...`).
export default defineConfig({
  base: './',
  plugins: [react(), realSamples()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2020',
    cssCodeSplit: false,
    assetsInlineLimit: 100000, // inline small assets: no extra requests, no CSP surprises
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
  server: { port: 5173 },
});
