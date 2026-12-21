import { defineConfig } from 'vitest/config';
import basicSsl from '@vitejs/plugin-basic-ssl';

// WebXR só funciona em HTTPS (ou localhost). No `npm run dev` geramos um certificado próprio
// para o Quest abrir https://IP-DO-PC:5173 na mesma rede Wi-Fi.
export default defineConfig({
  base: './',
  plugins: process.env.VITEST ? [] : [basicSsl()],
  server: { host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 }, // 'await' no topo do main.ts (carregamento dos assets)
});
