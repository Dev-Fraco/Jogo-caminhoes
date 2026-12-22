import { defineConfig } from 'vite';
export default defineConfig({
  base: './',                      // caminhos relativos: servidor, artefato e app Android (WebView)
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 1200,
    rollupOptions: { output: { manualChunks: { three: ['three'], efemerides: ['astronomy-engine'] } } } },
});
