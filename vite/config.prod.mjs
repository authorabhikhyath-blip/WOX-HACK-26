import { defineConfig } from 'vite';
import { openrouterPlugin } from './openrouter.mjs';

// `npm run build` then `npm run preview` serves the optimised game WITH the same /api/npc proxy.
export default defineConfig({
    base: './',
    plugins: [openrouterPlugin()],
    build: { chunkSizeWarningLimit: 1500, rollupOptions: { output: { manualChunks: { pixi: ['pixi.js'], planck: ['planck'] } } } },
    preview: { port: 8080 },
});
