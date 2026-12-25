import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Junta JS e CSS dentro do index.html: o editor inteiro vira um único arquivo, fácil de abrir e publicar. */
const singleFile = (): Plugin => ({
  name: 'single-file',
  enforce: 'post',
  generateBundle(_, bundle) {
    const html = bundle['index.html'];
    if (html?.type !== 'asset') return;
    let page = String(html.source);
    for (const [name, file] of Object.entries(bundle)) {
      if (file.type === 'chunk') {
        const code = file.code.replace(/<\/script/g, '<\\/script');
        page = page.replace(/<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/, '')
          .replace('</body>', () => `<script type="module">${code}</script></body>`);
        delete bundle[name];
      } else if (name.endsWith('.css')) {
        page = page.replace(/<link rel="stylesheet"[^>]*href="\.[^"]*"[^>]*>/, () => `<style>${file.source}</style>`);
        delete bundle[name];
      }
    }
    html.source = page;
  },
});

export default defineConfig({ base: './', plugins: [react(), singleFile()] });
