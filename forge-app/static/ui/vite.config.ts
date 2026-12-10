import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Forge serves Custom UI from a sub-path, so every asset URL must be relative (`./assets/...`).
export default defineConfig({
  base: './',
  plugins: [react()],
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
