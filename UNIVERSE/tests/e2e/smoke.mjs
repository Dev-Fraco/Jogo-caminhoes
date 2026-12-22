/**
 * Teste de ponta a ponta no Chromium: comandos reais (tecla, botão, toque) e a viagem Terra→Lua.
 * Uso: npm run test:e2e   (requer Playwright instalado no ambiente)
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from './server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = fileURLToPath(new URL('./saida/', import.meta.url)); mkdirSync(out, { recursive: true });
const server = await serve(), browser = await chromium.launch();

async function open(options) {
  const context = await browser.newContext(options), page = await context.newPage(), errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || /INVALID|GL_/.test(m.text()) && !/ReadPixels/.test(m.text())) errors.push(m.text().slice(0, 400)); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${server.url}?q=economico&perf&utc=2026-12-22T13:00:00Z`);
  await page.waitForSelector('#start:not([disabled])', { timeout: 60_000 });
  await page.evaluate(() => document.getElementById('start').click());
  await page.waitForTimeout(300);
  return { page, errors };
}
const until = (page, f) => page.waitForFunction(f, null, { timeout: 25_000, polling: 200 });

async function desktop() {
  const { page, errors } = await open({ viewport: { width: 640, height: 360 } });
  await page.keyboard.down('KeyR');
  await until(page, () => !__universe.flight.landed && __universe.flight.altitude(__universe.clock.t) > 5);
  await page.keyboard.up('KeyR');
  await page.keyboard.press('Digit2'); await until(page, () => __universe.flight.regime === 1);
  await page.keyboard.press('KeyT'); assert.equal(await page.evaluate(() => __universe.navigation.targetId), 'mars');
  await page.keyboard.press('KeyV'); assert.equal(await page.evaluate(() => __universe.view), 'externa');
  await page.keyboard.press('KeyV');
  await page.keyboard.press('KeyZ'); assert.equal(await page.evaluate(() => __universe.flight.assist), false);
  await page.keyboard.press('KeyZ');
  await page.keyboard.press('KeyH'); assert.ok(await page.evaluate(() => document.getElementById('help').open));
  await page.click('#help-close');

  // Viagem à Lua: a física avança em passos de 1/60 s; um quadro real é desenhado a cada segundo simulado.
  const trip = await page.evaluate(async () => {
    const a = __universe, f = a.flight, N = { pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, throttleRate: 0, throttleSet: null, brake: false };
    a.playing = false;                                 // o laço da página só desenha
    a.navigation.setTarget('moon'); f.setRegime(3);
    const log = { frames: [], maxJump: 0, maxBeta: 0, holes: 0, levels: 0 };
    a.bus.on('flight:frame-changed', (e) => log.frames.push(`${e.from}>${e.to}`));
    let prev = f.universal(a.clock.t);
    for (let i = 0; i < 60 * 400; i++) {
      const t = a.clock.t, s = a.navigation.solution(f, t);
      // Sai da Terra na vertical e só depois aponta para a Lua, que pode estar abaixo do horizonte.
      const up = f.offset.toMeters().map((c) => c / Math.hypot(...f.offset.toMeters()));
      const clear = f.frameId !== 'earth' || f.altitude(t) > 2e7;
      f.alignDirection = clear ? s.direction : up; f.throttle = 1;
      f.step(t, 1 / 60, N); a.clock.advance(1 / 60, f.gamma());
      const now = f.universal(a.clock.t), v = Math.hypot(...f.velocityRelativeTo('sun', a.clock.t));
      log.maxJump = Math.max(log.maxJump, now.distanceTo(prev) / ((v + 6e4) / 60)); prev = now;
      log.maxBeta = Math.max(log.maxBeta, v / 299792458);
      if (i % 120 === 0) { a.frame(0); if (![...a.planets.values()].some((p) => p.meshes.size)) log.holes++; await new Promise((r) => setTimeout(r)); }
      log.distance = a.navigation.solution(f, a.clock.t).surfaceDistance;
      if (log.distance < 60_000) break;
    }
    log.seconds = a.clock.t;
    for (let i = 0; i < 25; i++) { a.frame(0.001); await new Promise((r) => setTimeout(r, 20)); }
    log.moonChunks = a.planets.get('moon').meshes.size; log.stats = a.streaming.stats();
    return log;
  });
  await page.screenshot({ path: `${out}lua.png`, timeout: 30_000 });
  console.log('viagem', JSON.stringify(trip));
  assert.ok(trip.frames.includes('earth>moon')); assert.ok(trip.distance < 60_000);
  assert.ok(trip.maxJump < 1.2, 'salto de posição'); assert.ok(trip.maxBeta < 1);
  assert.equal(trip.holes, 0); assert.ok(trip.moonChunks > 20); assert.equal(trip.stats.failed, 0);
  assert.deepEqual(errors, []);
}

async function mobile() {
  const { page, errors } = await open({ viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true });
  assert.ok(await page.isVisible('#stick'));
  const press = async (selector, dx, dy, hold) => page.evaluate(([q, dx, dy, hold]) => new Promise((ok) => {
    const e = document.querySelector(q), r = e.getBoundingClientRect();
    const o = { pointerId: 9, pointerType: 'touch', bubbles: true, clientX: r.x + r.width * dx, clientY: r.y + r.height * dy };
    e.setPointerCapture = () => {};
    e.dispatchEvent(new PointerEvent('pointerdown', o)); const s = JSON.stringify(__universe.input.touch);
    setTimeout(() => { e.dispatchEvent(new PointerEvent('pointerup', o)); ok([s, JSON.stringify(__universe.input.touch)]); }, hold);
  }), [selector, dx, dy, hold]);
  const [on, off] = (await press('#stick', 1, 0.5, 50)).map((s) => JSON.parse(s));
  assert.equal(on.yaw, 1); assert.equal(off.yaw, 0);
  const [thr] = (await press('#throttle', 0.5, 0.5, 50)).map((s) => JSON.parse(s));
  assert.ok(Math.abs(thr.throttleSet - 0.5) < 0.02);
  await press('[data-hold="lift:1"]', 0.5, 0.5, 2500);
  await until(page, () => !__universe.flight.landed);
  await page.tap('.regimes button:nth-child(3)'); assert.equal(await page.evaluate(() => __universe.flight.regime), 2);
  await page.tap('#target-open'); await page.tap('#targets [data-id="sun"]');
  assert.equal(await page.evaluate(() => __universe.navigation.targetId), 'sun');
  // Nenhum controle de toque pode ficar encoberto por outro.
  const covered = await page.evaluate(() => [...document.querySelectorAll('#touch button, #throttle, #stick, .regimes button, .tools button, .action')].filter((e) => {
    const r = e.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return !(e === top || e.contains(top));
  }).map((e) => e.textContent || e.id));
  assert.deepEqual(covered, []);
  await page.screenshot({ path: `${out}celular.png`, timeout: 30_000 });
  assert.deepEqual(errors, []);
}

async function launch() {
  const { page, errors } = await open({ viewport: { width: 640, height: 360 } });
  await page.keyboard.press('KeyG'); await until(page, () => __universe.launch.phase === 'contagem');
  await until(page, () => /T−/.test(document.getElementById('launch-time').textContent));
  assert.ok(await page.evaluate(() => document.getElementById('hud').classList.contains('cinema')), 'plano externo');
  await page.keyboard.press('KeyG'); await until(page, () => __universe.launch.phase === 'parada' && __universe.flight.landed);
  await page.keyboard.press('KeyM'); assert.equal(await page.evaluate(() => __universe.audio.muted), true);
  await page.keyboard.press('KeyM');
  assert.equal(await page.evaluate(() => __universe.audio.ctx.state), 'running');
  // Contagem e subida completas: a física anda em 1/60 s, com um quadro desenhado a cada 2 s simulados.
  const log = await page.evaluate(async () => {
    const a = __universe, f = a.flight, N = { pitch: 0, yaw: 0, roll: 0, strafe: 0, lift: 0, throttleRate: 0, throttleSet: null, brake: false };
    a.playing = false; a.bus.emit('command:launch');
    const log = { views: [], clips: [], smoke: 0, ground: Infinity };
    a.bus.on('audio:voice', (e) => log.clips.push(e.clip));
    for (let i = 0; i < 60 * 100 && a.launch.active; i++) {
      f.step(a.clock.t, 1 / 60, a.launch.update(1 / 60, f, a.clock.t, N)); a.clock.advance(1 / 60, 1);
      if (i % 120 === 0) { a.playing = true; a.frame(0.0001); a.playing = false; log.views.push(a.pose.external); log.ground = Math.min(log.ground, a.agl); await new Promise((r) => setTimeout(r)); }
    }
    a.frame(0); log.altitude = f.altitude(a.clock.t); log.phase = a.launch.phase; log.external = a.pose.external; log.audio = a.audio.levels;
    return log;
  });
  console.log('lançamento', JSON.stringify(log));
  assert.equal(log.phase, 'concluida'); assert.ok(log.altitude > 9000); assert.equal(log.external, false);
  assert.ok(log.views.includes(true) && log.views.includes(false)); assert.equal(log.clips.at(-1), 'comandos'); assert.equal(log.clips.filter((c) => /^n/.test(c)).length, 10);
  assert.ok(log.ground > 1); assert.ok(log.audio.rumble > 0);
  await page.evaluate(() => { __universe.playing = true; __universe.bus.emit('command:help-toggle'); });
  await page.click('#help-pad'); await until(page, () => __universe.flight.landed);
  await page.screenshot({ path: `${out}plataforma.png`, timeout: 30_000 });
  assert.deepEqual(errors, []);
}

const results = await Promise.allSettled([desktop(), mobile(), launch()]);
await browser.close(); server.close();
results.forEach((r, i) => console.log(['computador', 'celular', 'lançamento'][i], r.status === 'fulfilled' ? 'ok' : `FALHOU\n${r.reason.stack}`));
process.exit(results.every((r) => r.status === 'fulfilled') ? 0 : 1);
