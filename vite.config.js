import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative paths are required so Electron can load dist/index.html via file://
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
});
