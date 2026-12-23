/**
 * Teste no navegador real: abre a versão compilada, executa os ensaios e falha com qualquer erro de console.
 * Uso: npm run test:browser   (tudo), ou `node scripts/browser-smoke.mjs computador interlagos` para uma tela e um cenário.
 * (precisa do Playwright com Chromium; imagens vão para APEX_SHOTS, se definido)
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { preview } from 'vite';

const SCREENS = ['computador', 'celular-deitado', 'celular-em-pe'];
const PARTS = ['interlagos', 'provas'];
const [only, part] = process.argv.slice(2);
if (!part) {
  // Um processo por tela e cenário, três por vez; a saída de cada um aparece inteira, sem misturar.
  const jobs = SCREENS.filter((name) => !only || name === only).flatMap((name) => PARTS.map((p) => [name, p]));
  const codes = [];
  const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      await new Promise((resolve) => {
        let output = '';
        const child = spawn(process.execPath, [fileURLToPath(import.meta.url), ...job]);
        child.stdout.on('data', (d) => { output += d; });
        child.stderr.on('data', (d) => { output += d; });
        child.on('close', (code) => { console.log(output.trim(), '\n'); codes.push(code); resolve(); });
      });
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  process.exit(codes.some((code) => code !== 0) ? 1 : 0);
}
if (!SCREENS.includes(only) || !PARTS.includes(part)) throw new Error(`Use: ${SCREENS.join('|')} ${PARTS.join('|')}`);

let playwright;
try {
  playwright = createRequire(import.meta.url)('playwright');
} catch {
  console.error('Playwright não encontrado. Instale com: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

const shots = process.env.APEX_SHOTS;
const port = 5199 + SCREENS.indexOf(only) * 2 + PARTS.indexOf(part);
const server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
const url = `http://localhost:${port}/`;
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
  console.log(name, part);
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  const shot = (id) => shots && page.screenshot({ path: `${shots}/${name}-${id}.png` });
  const press = (selector) => (options.hasTouch ? page.tap(selector) : page.click(selector));

  const ready = () => page.waitForFunction(() => window.__apex?.clock.tick > 10, null, { timeout: 60_000 });
  const layout = async (label, panels) => {
    const misplaced = await page.evaluate((selectors) => {
      const visible = [...document.querySelectorAll('#hud button, #hud select, #hud .segmented, ' + selectors.join())].filter((e) => e.offsetParent !== null || e.getClientRects().length);
      const out = visible.filter((e) => {
        const r = e.getBoundingClientRect();
        return r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5;
      }).map((e) => `fora: ${e.id || e.className}`);
      const boxes = selectors.map((x) => [x, document.querySelector(x).getBoundingClientRect()]).filter(([, r]) => r.width);
      boxes.forEach(([a, p], i) => boxes.slice(i + 1).forEach(([b, q]) => {
        if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom) out.push(`${a} x ${b}`);
      }));
      return out.join('; ');
    }, panels);
    check(`${label}: painéis cabem e não se sobrepõem`, misplaced === '', misplaced);
  };

  await page.goto(url);
  await ready();
  if (part === 'interlagos') await shot('0-interlagos');
  await page.evaluate(() => window.__apex.settings.set('quality', 'low'));
  if (part === 'interlagos') {
    await layout('Interlagos', ['#hud header', '#lap', '#stats', '#altimetry', '#hud nav']);
    const s0 = await page.evaluate(() => window.__apex.world.inspector.s);
    await page.waitForTimeout(1500);
    check('a volta de inspeção anda', (await page.evaluate(() => window.__apex.world.inspector.s)) !== s0);
    await page.selectOption('#section', { label: 'Pinheirinho' });
    await page.waitForFunction(() => document.getElementById('place').textContent !== 'Reta dos Boxes');
    await press('#pit');
    await page.waitForFunction(() => document.getElementById('place').textContent === 'Boxes', null, { timeout: 30_000 });
    check('a volta entra na faixa de boxes', await page.evaluate(() => window.__apex.world.inspector.inPit));
    await page.evaluate(() => { const i = window.__apex.world.inspector; i.pitAt = i.previousPit = 1150; });
    await page.waitForFunction(() => !window.__apex.world.inspector.inPit, null, { timeout: 30_000 });
    check('e volta à pista depois da saída', await page.evaluate(() => { const { s } = window.__apex.world.inspector; return s > 850 && s < 1400; }));
    for (const id of ['above', 'helicopter', 'orbit']) {
      await press('#camera');
      await page.waitForTimeout(500);
      check(`câmera ${id}`, (await page.evaluate(() => window.__apex.settings.get('trackCamera'))) === id);
      await shot(`0-${id}`);
    }
  } else {
    await press('#open-settings');
    await page.selectOption('#set-scene', 'provingGround');
    await page.waitForFunction(() => window.__apex?.world.name === 'provingGround' && window.__apex.clock.tick > 10, null, { timeout: 60_000 });
    check('troca de cenário', true);
    // Sem GPU o quadro é lento; a qualidade baixa mantém o teste rápido sem mudar a física.
    await shot('1-inicio');
    await page.evaluate(() => window.__apex.settings.set('quality', 'low'));

    await layout('campo de provas', ['#hud header', '#results', '#stats', '#hud nav']);

    await press('#wheels');
    await press('#launch');
    await page.waitForFunction(() => window.__apex.world.sim.readings.sled.impactSpeed > 0, null, { timeout: 90_000 });
    await shot('2-impacto');
    const impact = await page.evaluate(() => window.__apex.world.sim.readings.sled.impactSpeed * 3.6);
    check('trenó atinge a barreira perto de 200 km/h', Math.abs(impact - 200) < 6, impact.toFixed(1));
    await page.waitForFunction(() => window.__apex.world.sim.readings.ramp.state === 'done', null, { timeout: 120_000 });
    const ramp = await page.evaluate(() => ({ ...window.__apex.world.sim.readings.ramp }));
    check('rampa bate com a teoria', Math.abs(ramp.measured / ramp.theory - 1) < 0.03, `${ramp.measured.toFixed(3)} / ${ramp.theory.toFixed(3)}`);

    await press('#reset');
    await page.waitForFunction(() => window.__apex.world.sim.readings.sled.state === 'ready');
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
  }
  const unexpected = problems.filter((p) => !/GPU stall|Context Lost|Context Restored|CONTEXT_LOST/i.test(p));
  check('console sem erros nem avisos', unexpected.length === 0, unexpected.slice(0, 4).join(' | '));
  await context.close();
}

await browser.close();
await server.close();
console.log(failures ? `\n${failures} falha(s)` : '\nTudo certo');
process.exit(failures ? 1 : 0);
