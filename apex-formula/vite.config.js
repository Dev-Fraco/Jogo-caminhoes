import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './', // caminhos relativos: roda em subpasta, no GitHub Pages e dentro de um app Android (WebView)
  server: { port: 5180 },
  preview: { port: 5181 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4600, // o Rapier traz o WebAssembly embutido no próprio JS
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@dimforge')) return 'rapier';
          if (id.includes('node_modules/three')) return 'three';
          return undefined;
        },
      },
    },
  },
  // Extensão própria (*.checks.js) para o `npm test` do jogo que mora na raiz do repositório não tentar rodar estes testes.
  test: { include: ['tests/**/*.checks.js'], environment: 'node' },
});
