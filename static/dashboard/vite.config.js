import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Forge serves the build from its own path, so asset URLs must be relative. No inline scripts: Forge's CSP
// blocks them, and Vite emits modules as files.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'build', emptyOutDir: true, assetsInlineLimit: 0, chunkSizeWarningLimit: 1500 },
});
