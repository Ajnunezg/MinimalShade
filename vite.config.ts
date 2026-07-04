import { defineConfig } from 'vite';

export default defineConfig({
  appType: 'spa',
  server: {
    host: '127.0.0.1',
    port: 5177,
    strictPort: true
  },
  preview: {
    host: '127.0.0.1',
    port: 4177,
    strictPort: true
  },
  build: {
    target: 'es2022',
    sourcemap: true
  }
});
