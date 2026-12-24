import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  publicDir: 'public',
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
    // The visualizer at /, the portfolio at /lyra/.
    rollupOptions: { input: ['index.html', 'lyra/index.html'] },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
