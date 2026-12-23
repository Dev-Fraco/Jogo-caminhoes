/**
 * Teste no navegador real: abre a versão compilada, executa os ensaios e falha com qualquer erro de console.
 * Uso: npm run test:browser   (as três telas ao mesmo tempo), ou `node scripts/browser-smoke.mjs computador` para uma só.
 * (precisa do Playwright com Chromium; imagens vão para APEX_SHOTS, se definido)
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { preview } from 'vite';

const SCREENS = ['computador', 'celular-deitado', 'celular-em-pe'];
const only = process.argv[2];
if (!only) {
  // Um processo por tela, em paralelo; a saída de cada uma aparece inteira, sem misturar.
  const codes = await Promise.all(SCREENS.map((name) => new Promise((resolve) => {
    let output = '';
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), name]);
    child.stdout.on('data', (d) => { output += d; });
    child.stderr.on('data', (d) => { output += d; });
    child.on('close', (code) => { console.log(output.trim(), '\n'); resolve(code); });
  })));
  process.exit(codes.some(Boolean) ? 1 : 0);
}

let playwright;
try {
  playwright = createRequire(import.meta.url)('playwright');
} catch {
  console.error('Playwright não encontrado. Instale com: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

const shots = process.env.APEX_SHOTS;
const server = await preview({ preview: { port: 5199 + SCREENS.indexOf(only), strictPort: true }, logLevel: 'error' });
const url = `http://localhost:${5199 + SCREENS.indexOf(only)}/`;
const browser = await playwright.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'ERRO'} ${label}${detail === '' ? '' : ` (${detail})`}`);
  if (!ok) failures += 1;
};

const screens = [
  { name: 'computador', options: { viewport: { width: 1280, height: 720 } } },
  { name: 'celular-deitado', options: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true } },
  { name: 'celular-em-pe', options: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
].filter((s) => s.name === only);

for (const { name, options } of screens) {
  console.log(name);
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  const shot = (id) => shots && page.screenshot({ path: `${shots}/${name}-${id}.png` });
  const press = (selector) => (options.hasTouch ? page.tap(selector) : page.click(selector));

  await page.goto(url);
  await page.waitForFunction(() => window.__apex?.clock.tick > 10, null, { timeout: 60_000 });
  // Sem GPU o quadro é lento; a qualidade baixa mantém o teste rápido sem mudar a física.
  await shot('1-inicio');
  await page.evaluate(() => window.__apex.settings.set('quality', 'low'));

  const overflow = await page.evaluate(() =>
    [...document.querySelectorAll('#hud button, #results > div, #stats')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5;
    }).length);
  check('interface cabe na tela', overflow === 0, overflow);
  const overlaps = await page.evaluate(() => {
    const boxes = ['#hud header', '#results', '#stats', '#hud nav'].map((s) => [s, document.querySelector(s).getBoundingClientRect()]);
    return boxes.flatMap(([a, p], i) => boxes.slice(i + 1)
      .filter(([, q]) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom)
      .map(([b]) => `${a} x ${b}`)).join('; ');
  });
  check('painéis não se sobrepõem', overlaps === '', overlaps);

  await press('#wheels');
  await press('#launch');
  await page.waitForFunction(() => window.__apex.ground.sim.readings.sled.impactSpeed > 0, null, { timeout: 90_000 });
  await shot('2-impacto');
  const impact = await page.evaluate(() => window.__apex.ground.sim.readings.sled.impactSpeed * 3.6);
  check('trenó atinge a barreira perto de 200 km/h', Math.abs(impact - 200) < 6, impact.toFixed(1));
  await page.waitForFunction(() => window.__apex.ground.sim.readings.ramp.state === 'done', null, { timeout: 120_000 });
  const ramp = await page.evaluate(() => ({ ...window.__apex.ground.sim.readings.ramp }));
  check('rampa bate com a teoria', Math.abs(ramp.measured / ramp.theory - 1) < 0.03, `${ramp.measured.toFixed(3)} / ${ramp.theory.toFixed(3)}`);

  await press('#reset');
  await page.waitForFunction(() => window.__apex.ground.sim.readings.sled.state === 'ready');
  for (const id of ['chase', 'trackside', 'ground']) {
    await press('#camera');
    await page.waitForTimeout(500);
    check(`câmera ${id}`, (await page.evaluate(() => window.__apex.settings.get('camera'))) === id);
    await shot(`3-${id}`);
  }
  await press('#open-settings');
  await shot('4-ajustes');
  check('ajustes abrem', await page.evaluate(() => document.getElementById('settings').open));
  await press('#settings button[value=close]');

  await page.evaluate(() => window.__apex.settings.pendingSave);
  await page.reload();
  await page.waitForFunction(() => window.__apex?.clock.tick > 5, null, { timeout: 60_000 });
  const saved = await page.evaluate(() => [window.__apex.storage.backend.kind, window.__apex.settings.get('quality'), window.__apex.settings.get('camera')].join());
  check('ajustes persistem no IndexedDB após recarregar', saved === 'indexeddb,low,ground', saved);

  if (name === 'computador') {
    const restored = await page.evaluate(async () => {
      const ext = window.__apex.graphics.renderer.getContext().getExtension('WEBGL_lose_context');
      ext.loseContext();
      await new Promise((r) => setTimeout(r, 300));
      const lost = window.__apex.graphics.contextLost;
      ext.restoreContext();
      await new Promise((r) => setTimeout(r, 1500));
      return lost && !window.__apex.graphics.contextLost;
    });
    check('recupera a placa de vídeo perdida', restored);
    await shot('5-contexto-restaurado');
  }
  const unexpected = problems.filter((p) => !/GPU stall|Context Lost|Context Restored|CONTEXT_LOST/i.test(p));
  check('console sem erros nem avisos', unexpected.length === 0, unexpected.slice(0, 4).join(' | '));
  await context.close();
}

await browser.close();
await server.close();
console.log(failures ? `\n${failures} falha(s)` : '\nTudo certo');
process.exit(failures ? 1 : 0);
