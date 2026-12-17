import { defineConfig } from 'vite';
import { openrouterPlugin } from './openrouter.mjs';

export default defineConfig({
    base: './',
    plugins: [openrouterPlugin()],
    build: { rollupOptions: { output: { manualChunks: { phaser: ['phaser'] } } } },
    server: { port: 8080 },
    preview: { port: 8080 },
});
