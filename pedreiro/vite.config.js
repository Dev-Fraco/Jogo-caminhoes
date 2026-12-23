import { defineConfig } from 'vite';
// base relativa: o jogo abre em qualquer pasta ou endereço
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 6000 } });
