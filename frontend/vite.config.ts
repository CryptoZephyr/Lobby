import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import wasm from 'vite-plugin-wasm';

export default defineConfig({
  root: __dirname,
  plugins: [react(), wasm()],
  build: { target: 'esnext', outDir: 'dist', emptyOutDir: true },
  worker: { format: 'es', plugins: () => [wasm()] },
  optimizeDeps: { exclude: ['@midnightntwrk/zkir-v3', '@midnight-ntwrk/onchain-runtime-v3', '@midnightntwrk/ledger-v9', '@midnightntwrk/onchain-runtime-v4'] },
  define: { 'process.env': {}, global: 'globalThis' },
  server: { port: 5173, host: true },
});
