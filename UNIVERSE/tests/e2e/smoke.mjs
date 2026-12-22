/**
 * Teste de ponta a ponta no Chromium: comandos reais (tecla, botão, toque) e a viagem Terra→Lua.
 * Uso: npm run test:e2e   (requer Playwright instalado no ambiente)
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from './server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = fileURLToPath(new URL('./saida/', import.meta.url)); mkdirSync(out, { recursive: true });
const server = await serve(), browser = await chromium.launch();

async function open(options, { init, quality = 'economico' } = {}) {
  const context = await browser.newContext(options), page = await context.newPage(), errors = [];
  if (init) await page.addInitScript(init);
  page.on('console', (m) => { if (m.type() === 'error' || /INVALID|GL_/.test(m.text()) && !/ReadPixels/.test(m.text())) errors.push(m.text().slice(0, 400)); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${server.url}?q=${quality}&perf&utc=2026-12-22T13:00:00Z`);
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
  await page.setViewportSize({ width: 960, height: 540 });
  // Nomes, dobra pela tecla e travessia de um buraco de minhoca com o laço normal desenhando.
  const beyond = await page.evaluate(async () => {
    const a = __universe, f = a.flight, up = f.offset.toMeters().map((c) => c / Math.hypot(...f.offset.toMeters())), log = { peak: 0 };
    a.bus.on('flight:wormhole', (e) => { log.hole = e; });
    const run = async (n, each) => { for (let i = 0; i < n; i++) { if (each() === false) break; f.step(a.clock.t, 1 / 60); a.clock.advance(1 / 60, f.gamma()); if (i % 120 === 0) { a.frame(0); await new Promise((r) => setTimeout(r)); } } };
    f.setRegime(1); f.throttle = 1; await run(60 * 60, () => { f.alignDirection = up; f.throttle = 1; });
    dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit5' })); log.on = !!f.warp;
    await run(60 * 16, () => { f.alignDirection = up; if (f.warp) log.peak = Math.max(log.peak, f.warp.speed / 299792458); });
    a.navigation.setTarget('wh-terra');
    await run(60 * 60, () => { f.alignDirection = a.navigation.solution(f, a.clock.t).direction; return !!f.warp; });
    log.arrived = !f.warp; f.setRegime(2); f.throttle = 1;
    await run(60 * 60, () => { if (log.hole) return false; f.alignDirection = a.navigation.solution(f, a.clock.t).direction; });
    const entered = a.clock.t; await run(60 * 70, () => { log.warpInside ??= f.warpBlock(a.clock.t); return !!f.transit; }); log.crossing = a.clock.t - entered;
    log.frame = f.frameId; a.frame(0);
    log.names = [];
    for (const b of [...a.system.bodies, ...a.system.wormholes]) {           // olha para cada um e confere a etiqueta
      a.navigation.setTarget(b.id); f.alignDirection = a.navigation.solution(f, a.clock.t).direction; f.turnRate = 60;
      f.step(a.clock.t, 1 / 10); a.navigation.setTarget(null); a.frame(0);
      const shown = (id, text) => { const l = a.hud.labels.get(id); return l && !l.tag.hidden && l.text.includes(text); };
      // De longe, a lua e a boca aparecem dentro da etiqueta do planeta que acompanham.
      if (shown(b.id, b.name) || (b.twin ? shown(b.anchor, 'buraco de minhoca') : b.kind === 'satélite natural' && shown(b.parent, a.system.body(b.parent).name))) log.names.push(b.id);
    }
    log.missing = [...a.system.bodies, ...a.system.wormholes].map((b) => b.id).filter((id) => !log.names.includes(id)); delete log.names;
    a.navigation.setTarget('earth'); return log;
  });
  console.log('além', JSON.stringify(beyond));
  assert.ok(beyond.on && beyond.arrived); assert.ok(beyond.peak > 1 && beyond.peak <= 5.0001);
  assert.equal(beyond.hole.from, 'wh-terra'); assert.equal(beyond.hole.to, 'wh-saturno'); assert.ok(Math.abs(beyond.crossing - 15) < 0.5, 'travessia'); assert.equal(beyond.warpInside, 'travessia'); assert.equal(beyond.frame, 'saturn'); assert.deepEqual(beyond.missing, []);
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
  const covered = await page.evaluate(() => [...document.querySelectorAll('#touch button, #throttle, #stick, .regimes button, .tools button, .action, #summary-open')].filter((e) => {
    if (!e.offsetParent && !e.closest('#touch')) return false;     // oculto neste layout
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

/** Andar da cabine ao dormitório com o teclado, mapa, ORION e sobrevoo dos oito planetas. */
async function system() {
  const { page, errors } = await open({ viewport: { width: 640, height: 360 } });
  await page.keyboard.press('KeyL'); assert.equal(await page.evaluate(() => __universe.walker.active), true);
  await page.keyboard.down('KeyW'); await until(page, () => __universe.walker.room.id === 'dormitorio'); await page.keyboard.up('KeyW');
  assert.equal(await page.evaluate(() => __universe.flight.throttle), 0, 'andar não mexe nos comandos');
  await page.screenshot({ path: `${out}dormitorio.png`, timeout: 30_000 });
  await page.evaluate(() => { __universe.walker.z = -5; }); await page.keyboard.press('KeyL'); assert.equal(await page.evaluate(() => __universe.walker.active), false);

  await page.keyboard.press('Tab'); await until(page, () => __universe.map.open && __universe.map.hits.some((h) => h.id === 'jupiter'));
  const at = await page.evaluate(() => { __universe.map.show('jupiter'); const h = __universe.map.hits.find((x) => x.id === 'jupiter'); return [h.x, h.y]; });
  await page.mouse.click(...at); await page.click('#map-target');
  assert.equal(await page.evaluate(() => __universe.navigation.targetId), 'jupiter');
  await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => __universe.map.open), false);

  await page.keyboard.press('KeyO'); await page.keyboard.type('Destino: Saturno'); await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => __universe.navigation.targetId), 'saturn');
  assert.match(await page.textContent('#orion-log'), /Destino: Saturno/);
  await page.click('#orion-close');

  const seen = await page.evaluate(async () => {
    const a = __universe, f = a.flight, S = a.system, log = {}, rate = f.turnRate; a.playing = false; f.landed = null; f.climbing = false;
    for (const b of S.bodies.filter((x) => x.kind === 'planeta').concat(['titan', 'io', 'pluto', 'phobos', 'charon'].map((id) => S.body(id)))) {
      // Chega pelo lado iluminado e mergulha a toda até o piso de voo.
      const t = a.clock.t, sun = S.state('sun', t).position.minus(S.state(b.id, t).position), l = Math.hypot(...sun), P = f.offset.constructor;
      f.frameId = b.id; f.offset = P.fromMeters(sun.map((c) => (c / l) * (S.shapes[b.id].a + Math.min(b.floor * 1.5 + 4e4, b.radius * 0.25)))); f.velocity = [0, 0, 0]; f.setAssist(true, t); f.setRegime(1); f.throttle = 1; f.turnRate = 60;
      let low = Infinity;
      for (let i = 0; i < 60 * 40; i++) {
        const up = f.offset.toMeters().map((c) => c / Math.hypot(...f.offset.toMeters())); f.alignDirection = up.map((c) => -c); f.throttle = 1;
        f.step(a.clock.t, 1 / 60); a.clock.advance(1 / 60, 1); low = Math.min(low, f.groundAltitude(a.clock.t));
      }
      f.turnRate = rate;
      const ready = () => (b.detail === 'esfera' ? a.balls.get(b.id)?.ready() : a.planets.get(b.id)?.basicTexturesReady());
      for (let i = 0; i < 200 && !ready(); i++) { a.frame(0.0001); await new Promise((r) => setTimeout(r, 20)); }
      a.frame(0.0001); log[b.id] = { low: Math.round(low), floor: b.floor, frame: f.frameId, drawn: !!ready() };
    }
    log.failed = a.streaming.stats().failed; return log;
  });
  console.log('planetas', JSON.stringify(seen));
  const { failed, ...bodies } = seen; assert.equal(failed, 0);
  for (const [id, s] of Object.entries(bodies)) { assert.equal(s.frame, id); assert.ok(s.drawn, id); assert.ok(s.low > Math.min(1, s.floor * 0.5) && s.low < 40 * s.floor + 2e4, `${id}: ${s.low}`); }
  assert.deepEqual(errors, []);
}

/** Buracos negros, nebulosas e galáxias: escolher na lista, atravessar e ver. */
async function deepSky() {
  const { page, errors } = await open({ viewport: { width: 640, height: 360 } });
  await page.keyboard.press('KeyB'); assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#stars-list h3')].map((h) => h.textContent)), ['Estrelas', 'Buracos negros', 'Nebulosas', 'Galáxias']);
  await page.click('#stars-list [data-system="sgra"]');
  await page.waitForFunction(() => __universe.sky.faint?.length > 7e4 && __universe.sky.deep.sphere.visible, null, { timeout: 30_000 });
  const seen = await page.evaluate(async () => {
    const a = __universe, f = a.flight, S = a.system, out = {}; a.playing = false; f.landed = null; f.climbing = false;
    const draw = async () => { a.playing = true; a.frame(0.0001); a.playing = false; await new Promise((r) => setTimeout(r, 30)); };
    for (const to of ['sgra', 'gaiabh1', 'orion', 'andromeda', 'vialactea', 'sol']) {
      const g = S.gates[S.active]; a.bus.emit('command:gate-set', { system: to }); f.frameId = g.anchor; f.offset = f.offset.constructor.fromMeters(g.offset.map((c, i) => c - (i === 0 ? 2 * g.radius : 0))); f.velocity = f.referenceVelocity(a.clock.t); f.setRegime(1); f.turnRate = 60;
      for (let i = 0; i < 60 * 120 && !f.transit; i++) { f.alignDirection = [1, 0, 0]; f.throttle = 1; f.step(a.clock.t, 1 / 60); a.clock.advance(1 / 60, 1); }
      const t0 = a.clock.t; f.alignDirection = null; f.throttle = 0; while (f.transit && a.clock.t < t0 + 70) { f.step(a.clock.t, 1 / 60); a.clock.advance(1 / 60, 1); }
      const seconds = a.clock.t - t0, d = a.sky.deep, first = S.bodies.find((b) => b.hole) ?? S.star, frame = f.frameId;
      if (first.hole) { f.frameId = first.id; f.offset = f.offset.constructor.fromMeters([first.radius * 20, 0, 0]); f.velocity = [0, 0, 0]; f.alignDirection = [-1, 0, 0]; f.turnRate = 60; for (let i = 0; i < 30; i++) f.step(a.clock.t, 1 / 60); }
      for (let i = 0; i < 60; i++) { await draw(); if (i > 3 && (!d.backdrop || d.backdrop.visible)) break; }
      const low = first.hole ? (f.offset = f.offset.constructor.fromMeters([first.radius * 2, 0, 0]), f.step(a.clock.t, 1 / 60), Math.hypot(...f.offset.toMeters()) / first.radius) : null;
      out[to] = { seconds, active: S.active, frame, photo: !!d.backdrop?.visible, sphere: d.sphere.visible, galaxy: !!d.galaxy?.visible, hole: a.blackHole.uniforms.uD.value, topic: document.getElementById('summary-subject').textContent, low, names: d.shown.length };
    }
    a.playing = true; return out;
  });
  console.log('céu profundo', JSON.stringify(seen));
  assert.ok(Math.abs(seen.sgra.seconds - 54.9) < 1); assert.equal(Math.round(seen.andromeda.seconds), 60); for (const [id, s] of Object.entries(seen)) assert.equal(s.active, id);
  assert.ok(Math.abs(seen.gaiabh1.hole - 20) < 1); assert.ok(seen.sgra.low > 10.9, 'não entra no horizonte'); assert.ok(seen.orion.photo && seen.orion.sphere && !seen.orion.galaxy); assert.ok(seen.andromeda.photo && !seen.andromeda.sphere);
  assert.ok(seen.vialactea.galaxy && !seen.vialactea.sphere); assert.ok(seen.sol.sphere && !seen.sol.photo && seen.sol.names > 30);
  assert.deepEqual(errors, []);
}

/** Lista de estrelas, boca estelar, chegada a Alfa Centauri e a TRAPPIST-1, diário e volta à plataforma. */
async function stars() {
  const { page, errors } = await open({ viewport: { width: 640, height: 360 } });
  await page.keyboard.press('KeyB'); await page.click('#stars-list [data-system="alfacen"]');
  assert.deepEqual(await page.evaluate(() => [__universe.navigation.targetId, __universe.system.destinations.sol, document.getElementById('stars').hidden]), ['wh-estelar', 'alfacen', true]);
  const trip = await page.evaluate(async () => {
    const a = __universe, f = a.flight, S = a.system, out = []; a.playing = false; f.landed = null; f.climbing = false;
    const draw = async () => { a.playing = true; a.frame(0.0001); a.playing = false; await new Promise((r) => setTimeout(r)); };
    const cross = async (to) => {
      const from = S.active, g = S.gates[from], P = f.offset.constructor, log = { to }; a.bus.emit('command:gate-set', { system: to });
      f.frameId = g.anchor; f.offset = P.fromMeters(g.offset.map((c, i) => c - (i === 0 ? 3 * g.radius : 0))); f.velocity = f.referenceVelocity(a.clock.t); f.setRegime(1); f.turnRate = 60;
      for (let i = 0; i < 60 * 120 && !f.transit; i++) { f.alignDirection = [1, 0, 0]; f.throttle = 1; f.step(a.clock.t, 1 / 60); a.clock.advance(1 / 60, 1); }
      const t0 = a.clock.t; let i = 0; f.alignDirection = null; f.throttle = 0;
      while (f.transit && i < 60 * 70) { f.step(a.clock.t, 1 / 60); a.clock.advance(1 / 60, 1); if (i++ % 180 === 0) { await draw(); log.state ??= document.getElementById('state').textContent; } }
      log.seconds = a.clock.t - t0; log.active = S.active; log.target = a.navigation.targetId;
      for (let k = 0; k < 4; k++) await draw();
      log.level = document.getElementById('level').textContent; log.labels = a.hud.labels.size;
      const b = S.bodies.at(-1); f.frameId = b.id; f.offset = P.fromMeters([b.radius * 4, 0, 0]); f.velocity = [0, 0, 0]; f.turnRate = 60; f.alignDirection = [-1, 0, 0]; f.step(a.clock.t, 1 / 60);
      await draw(); await draw(); log.ball = [...a.balls.keys()]; log.map = null;
      a.bus.emit('command:map-toggle'); log.map = a.map.hits.length; a.bus.emit('command:map-toggle');
      out.push(log);
    };
    await cross('alfacen'); await cross('trappist1');
    out.push(JSON.parse(localStorage.getItem('universe.diario')).systems); a.playing = true; return out;
  });
  console.log('estrelas', JSON.stringify(trip));
  await page.screenshot({ path: `${out}trappist.png`, timeout: 30_000 });
  const [cen, trap, systems] = trip;
  assert.ok(Math.abs(cen.seconds - 18.2) < 0.3); assert.equal(cen.active, 'alfacen'); assert.equal(cen.target, 'alfacen-a'); assert.match(cen.level, /Alfa Centauri/); assert.match(cen.state, /Travessia/);
  assert.equal(trap.active, 'trappist1'); assert.ok(trap.seconds > 20 && trap.seconds < 30); assert.ok(trap.ball.includes('trappist1-ph')); assert.ok(trap.map >= 8);
  assert.deepEqual(systems.sort(), ['alfacen', 'sol', 'trappist1']);
  await page.keyboard.press('KeyH'); await page.click('#help-pad'); await until(page, () => __universe.system.active === 'sol' && __universe.flight.landed && __universe.hud.labels.has('moon'));
  assert.deepEqual(errors, []);
}

/** Modo VR com um Meta Quest 3 simulado (IWER): os dois olhos, painel, controles, andar e volta à tela. Não substitui o visor real. */
async function headset() {
  const iwer = readFileSync(fileURLToPath(new URL('../../node_modules/iwer/build/iwer.min.js', import.meta.url)), 'utf8');
  const { page, errors } = await open({ viewport: { width: 640, height: 320 } }, { quality: 'vr', init: `${iwer};window.__visor = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); __visor.installRuntime({ forceInstall: true });` });
  const hold = async (hand, id, f, value = 1) => { await page.evaluate(([h, i, v]) => __visor.controllers[h].updateButtonValue(i, v), [hand, id, value]); await until(page, f); await page.evaluate(([h, i]) => __visor.controllers[h].updateButtonValue(i, 0), [hand, id]); await page.waitForTimeout(250); };
  const stick = (hand, x, y) => page.evaluate(([h, x, y]) => __visor.controllers[h].updateAxes('thumbstick', x, y), [hand, x, y]);
  assert.ok(await page.isVisible('#vr-open')); await page.click('#vr-open'); await until(page, () => __universe.vr.active && __universe.vr.views?.length === 2);
  await until(page, () => __universe.planets.get('earth')?.basicTexturesReady());
  // Primeira entrada: os controles aparecem; X fecha.
  assert.equal(await page.evaluate(() => __universe.vr.panel.open && __universe.vr.panel.page), 'ajuda'); await page.screenshot({ path: `${out}vr-controles.png`, timeout: 30_000 });
  await hold('left', 'x-button', () => !__universe.vr.panel.open);
  // Céu nos dois olhos: a camada de fora precisa sobreviver às seguintes.
  await page.waitForTimeout(500); const shot = (await page.screenshot({ path: `${out}vr.png`, timeout: 30_000 })).toString('base64');
  const sky = await page.evaluate(async (b64) => { const i = new Image(); i.src = `data:image/png;base64,${b64}`; await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: 640, height: 320 }), g = c.getContext('2d'); g.drawImage(i, 0, 0); return [160, 480].map((x) => [...g.getImageData(x, 90, 1, 1).data]); }, shot);
  for (const [r, , b] of sky) assert.ok(b > 90 && b > r, `céu: ${sky}`);
  await hold('left', 'x-button', () => __universe.vr.panel.open);
  // Aponta para "Destinos" e escolhe.
  const aim = async (label) => { await page.evaluate((label) => {
    const a = __universe, p = a.vr.panel, i = p.hits.findIndex((h) => h.label === label), h = p.hits[i], V = p.mesh.position.constructor;
    const at = p.mesh.localToWorld(new V(((h.x + h.w / 2) / 1024 - 0.5) * 0.92, (0.5 - (h.y + h.h / 2) / 896) * 0.805, 0)), eye = new V(...a.vr.pose(null).local), to = at.sub(eye), c = __visor.controllers.right;
    const r = __visor.position; c.position.set(r.x, r.y, r.z); const d = to.normalize(), q = a.pipeline.camera.quaternion.clone().setFromUnitVectors(new V(0, 0, -1), d); c.quaternion.set(q.x, q.y, q.z, q.w);
  }, label); await page.waitForFunction((l) => __universe.vr.panel.hits[__universe.vr.panel.hover]?.label === l, label, { timeout: 15_000 }); };
  await aim('Destinos'); await hold('right', 'trigger', () => __universe.vr.panel.page === 'destinos');
  await aim('Marte'); await hold('right', 'trigger', () => __universe.navigation.targetId === 'mars');
  await page.screenshot({ path: `${out}vr-painel.png`, timeout: 30_000 });
  await hold('left', 'x-button', () => !__universe.vr.panel.open);
  await hold('left', 'squeeze', () => !__universe.flight.landed);
  await stick('left', 0, -1); await until(page, () => __universe.flight.throttle > 0.3); await stick('left', 0, 0); await page.evaluate(() => { __universe.flight.throttle = 0; });
  await stick('right', 1, 0); await until(page, () => __universe.lastInput.yaw > 0.9); await stick('right', 0, 0);
  await hold('left', 'thumbstick', () => __universe.walker.active);
  const yaw = await page.evaluate(() => __universe.walker.yaw); await stick('right', 1, 0); await until(page, () => __universe.walker.yaw < Math.PI - 0.5); await stick('right', 0, 0);
  assert.ok(Math.abs(yaw - await page.evaluate(() => __universe.walker.yaw) - Math.PI / 6) < 1e-6, 'giro de 30°');
  await stick('left', 0, -1); await page.waitForFunction(() => __universe.walker.stride > 0.5, null, { timeout: 15_000 }); await stick('left', 0, 0);
  // Gatilho direito, com o painel fechado, faz a ação do momento.
  await hold('left', 'thumbstick', () => !__universe.walker.active || (Object.assign(__universe.walker, { x: 0, z: -5.3 }), false));
  await page.evaluate(() => { const a = __universe, f = a.flight, F = a.system.stationFrame(a.clock.t); f.frameId = 'earth'; f.climbing = false; f.throttle = 0; f.offset = f.offset.constructor.fromMeters(F.offset.map((c, i) => c + F.z[i] * 120)); f.velocity = F.velocity; });
  await until(page, () => __universe.vr.prompt.mesh.visible && __universe.action?.label.startsWith('Acoplar')); await hold('right', 'trigger', () => __universe.flight.docking === 'auto');
  await page.waitForFunction(() => __universe.station.ready, null, { timeout: 30_000 }); await page.waitForTimeout(1500); await page.screenshot({ path: `${out}vr-estacao.png`, timeout: 30_000 });
  await page.evaluate(() => __universe.vr.session.end()); await until(page, () => !__universe.vr.active && !__universe.pipeline.eye);
  const said = await page.textContent('#vr-report-text'); assert.match(said, /Cena: com imagem; saída: com imagem/); assert.doesNotMatch(said, /Erro|passou/);
  await page.screenshot({ path: `${out}vr-relatorio.png`, timeout: 30_000 }); await page.click('#vr-report-ok');
  assert.deepEqual(errors, []);
}

/** Visor com defeito: imagem preta troca de perfil sozinha; falha repetida devolve a pessoa à página, com a explicação. */
async function faulty() {
  const iwer = readFileSync(fileURLToPath(new URL('../../node_modules/iwer/build/iwer.min.js', import.meta.url)), 'utf8');
  const { page } = await open({ viewport: { width: 480, height: 240 } }, { quality: 'vr', init: `${iwer};window.__visor = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: true }); __visor.installRuntime({ forceInstall: true });` });
  await page.evaluate(() => { const p = __universe.pipeline, layer = p.layer.bind(p); p.layer = (...a) => { if (__universe.profile.id === 'vr-compativel') layer(...a); }; });
  await page.click('#vr-open'); await until(page, () => __universe.vr.report?.frames > 32);
  assert.equal(await page.evaluate(() => __universe.profile.id), 'vr-compativel');
  await page.evaluate(() => { __universe.pipeline.begin = () => { throw new Error('defeito de teste'); }; });
  await until(page, () => !__universe.vr.active && document.getElementById('vr-report').open);
  const said = await page.textContent('#vr-report-text'); assert.match(said, /passou ao perfil compatível/); assert.match(said, /Erro: defeito de teste/);
}

/** Aba Resumos: assunto da situação, listas, ligações, destino, e acesso pelo mapa, pelas estrelas e pela ORION. */
async function summaries() {
  const { page, errors } = await open({ viewport: { width: 960, height: 540 } }), title = () => page.textContent('#summary-body h2'); page.setDefaultTimeout(10_000);
  await page.waitForFunction(() => document.getElementById('summary-subject').textContent === 'Terra', null, { timeout: 25_000 });
  await page.click('#summary-open'); assert.equal(await title(), 'Terra');
  await page.screenshot({ path: `${out}resumos.png`, timeout: 30_000 });
  for (const [tab, name, expected] of [['estrelas', 'Sirius', 'Sirius'], ['planetas', 'TRAPPIST-1 e', 'TRAPPIST-1 e'], ['galaxias', 'Andrômeda', 'Andrômeda'], ['buracos', 'A travessia', 'A travessia'], ['velocidades', 'Dobra: mais rápido que a luz', 'Dobra: mais rápido que a luz']]) {
    await page.click(`#summary-tabs [data-tab="${tab}"]`); await page.click(`#summary-body button:text-is("${name}")`); assert.equal(await title(), expected);
  }
  await page.click('#summary-tabs [data-tab="planetas"]'); await page.click('#summary-body button:text-is("Saturno")'); await page.click('.summary-go');
  assert.deepEqual(await page.evaluate(() => [__universe.navigation.targetId, document.getElementById('summary').hidden]), ['saturn', true]);
  await page.keyboard.press('KeyB'); await page.click('.star-row:has([data-system="trappist1"]) .star-more'); assert.equal(await title(), 'TRAPPIST-1'); await page.click('.summary-go');
  assert.equal(await page.evaluate(() => __universe.system.destinations.sol), 'trappist1'); await page.keyboard.press('Escape'); await page.evaluate(() => __universe.starsPanel.toggle(false));
  await page.keyboard.press('Tab'); await page.evaluate(() => { __universe.map.show('jupiter'); }); await until(page, () => __universe.map.hits.some((h) => h.id === 'jupiter'));
  const at = await page.evaluate(() => { const h = __universe.map.hits.find((x) => x.id === 'jupiter'); return [h.x, h.y]; }); await page.mouse.click(...at); await page.click('#map-summary'); assert.equal(await title(), 'Júpiter');
  await page.keyboard.press('Escape'); await page.evaluate(() => __universe.map.toggle(false));
  await page.evaluate(() => __universe.orionPanel.ask('resumo da Via Láctea')); assert.equal(await title(), 'Via Láctea'); await page.keyboard.press('Escape');
  // A aba muda com a situação.
  await page.evaluate(() => { const f = __universe.flight; f.landed = null; f.climbing = false; f.frameId = 'mars'; f.offset = f.offset.constructor.fromMeters([1.2e7, 0, 0]); f.velocity = [0, 0, 0]; });
  await until(page, () => document.getElementById('summary-subject').textContent === 'Marte' && document.getElementById('summary-open').classList.contains('fresh'));
  assert.deepEqual(errors, []);
}

/** Missão em Jezero, acoplagem na estação e tarefas dentro da nave, pelo botão de ação, pela tecla e pela ORION. */
async function mission() {
  const { page, errors } = await open({ viewport: { width: 800, height: 450 } }); page.setDefaultTimeout(20_000);
  const say = () => page.textContent('#action-label'), ready = (label) => page.waitForFunction((l) => document.getElementById('action-label').textContent.startsWith(l) && !document.getElementById('action').classList.contains('waiting'), label, { timeout: 25_000 }).catch(async (e) => { throw new Error(`${label}: ${JSON.stringify(await page.evaluate(() => ({ acao: __universe.action, near: __universe.mission.near, tubos: [...__universe.mission.tubes], op: __universe.mission.op, falas: __falas })))}`, { cause: e }); });
  await page.evaluate(() => { window.__falas = []; __universe.bus.on('orion:say', ({ text }) => __falas.push(text)); });
  // Sobre o depósito, a 45 m do chão.
  await page.evaluate(() => {
    const a = __universe, f = a.flight, D = a.system.places.deposito; f.landed = null; f.climbing = false; f.frameId = 'mars';
    window.__pairar = (dt = 0) => { const t = a.clock.t + dt, s = a.system.spot(D, t), tr = a.system.localTriad('mars', s.offset, t); f.offset = f.offset.constructor.fromMeters(s.offset.map((c, i) => c + tr.up[i] * 45 + tr.east[i] * -8)); f.velocity = f.referenceVelocity(t); f.throttle = 0; }; __pairar();
  });
  await page.waitForFunction(() => { __pairar(); return __universe.surface?.rocks.count > 100 && __universe.surface.depot.model && __universe.system.terrain.get('mars').loadedLevels[0] >= 11; }, null, { timeout: 45_000, polling: 300 });
  await page.evaluate(() => { const f = __universe.flight, w = f.step.bind(f); window.__voar = w; f.step = (_, dt) => __pairar(dt); });      // paira: o voo tem testes próprios
  await ready('Buscar'); assert.match(await page.textContent('#mission-open'), /buscar as amostras/); await page.screenshot({ path: `${out}missao-deposito.png`, timeout: 30_000 });
  await page.keyboard.press('KeyJ'); await until(page, () => __universe.mission.op?.kind === 'tubo'); await until(page, () => __universe.surface.depot.drone.visible);
  const finish = () => page.evaluate(() => { __universe.mission.op.t = __universe.mission.op.duration - 0.01; });
  await finish(); await until(page, () => __universe.mission.tubes.size === 1 && /Amostras: 1 de 10/.test(document.getElementById('mission-open').textContent));
  for (let i = 1; i < 10; i++) { await ready('Buscar'); if (i % 2) await page.click('#action'); else await page.evaluate(() => __universe.orionPanel.ask('busque a amostra')); await page.waitForFunction(() => __universe.mission.op); await finish(); await page.waitForFunction((n) => __universe.mission.tubes.size === n, i + 1); }
  await ready('Içar o robô'); await page.click('#action'); await page.waitForFunction(() => __universe.mission.op?.kind === 'robo'); await page.evaluate(() => { __universe.mission.op.t = 20; }); await until(page, () => __universe.surface.depot.cable.visible); await page.screenshot({ path: `${out}missao-robo.png`, timeout: 30_000 });
  await finish(); await until(page, () => __universe.mission.stage === 'entregar' && __universe.navigation.targetId === 'iss' && !__universe.surface.depot.rover.visible);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('universe.missao'))); assert.equal(saved.tubes.length, 10); assert.equal(saved.rover, true);
  // Estação: acoplagem automática, entrega e saída.
  await page.evaluate(() => { const a = __universe, f = a.flight, F = a.system.stationFrame(a.clock.t); f.step = window.__voar; f.frameId = 'earth'; f.offset = f.offset.constructor.fromMeters(F.offset.map((c, i) => c + F.z[i] * 190 + F.x[i] * 25)); f.velocity = F.velocity; });
  await ready('Acoplar'); await page.waitForFunction(() => __universe.station.ready, null, { timeout: 30_000 }); await page.click('#action'); await page.waitForFunction(() => __universe.flight.docking === 'auto');
  await page.evaluate(() => { const a = __universe; for (let i = 0; i < 9000 && !a.flight.docked; i++) { a.flight.step(a.clock.t, 1 / 30); a.clock.advance(1 / 30, 1); } }); assert.equal(await page.evaluate(() => __universe.flight.docked), 'iss');
  await ready('Entregar'); await page.screenshot({ path: `${out}estacao.png`, timeout: 30_000 }); await page.click('#action'); await until(page, () => __universe.mission.stage === 'concluida'); assert.ok(await page.evaluate(() => __falas.some((t) => /missão cumprida/.test(t))));
  await page.click('#mission-open'); assert.equal(await page.textContent('#summary-body h2'), 'Resgate em Jezero'); await page.click('#summary-close');
  // Acoplado, dá para andar pela nave: filtro, telescópio e reator.
  await page.evaluate(() => { __universe.work.wear.filtro = __universe.work.wear.reator = 1; }); await page.keyboard.press('KeyL'); await until(page, () => __universe.walker.active);
  const go = (x, z, yaw) => page.evaluate(([x, z, yaw]) => { Object.assign(__universe.walker, { x, z, yaw, pitch: -0.05 }); }, [x, z, yaw]);
  await go(1.0, -0.5, Math.PI); await ready('Trocar o filtro'); await page.keyboard.press('KeyJ'); await page.waitForFunction(() => __universe.work.wear.filtro < 0.1);
  await go(0.75, 4.95, 0.1); await ready('Próxima foto'); await page.click('#action'); await until(page, () => __universe.work.photo === 1 && __universe.ship.work.shown === 1); await page.waitForTimeout(600); await page.screenshot({ path: `${out}telescopio.png`, timeout: 30_000 });
  await go(0, 5.2, Math.PI); await ready('Estabilizar'); await page.click('#action');
  for (let i = 0; i < 3; i++) { await page.evaluate(() => { __universe.work.busy.t = 0.001; }); await page.evaluate(() => __universe.act()); }
  await until(page, () => __universe.work.wear.reator < 0.1 && !__universe.work.busy);
  await go(0, -5.3, 0); await page.keyboard.press('KeyL'); await ready('Desacoplar'); assert.equal(await say(), 'Desacoplar'); await page.click('#action'); await until(page, () => !__universe.flight.docked);
  assert.deepEqual(errors, []);
}

const all = { missao: mission, resumos: summaries, vr: headset, 'vr-defeito': faulty, estrelas: stars, profundo: deepSky, computador: desktop, sistema: system, celular: mobile, lançamento: launch }, chosen = process.argv[2] ? [process.argv[2]] : Object.keys(all);   // argumento: roda só uma parte
const results = await Promise.allSettled(chosen.map((n) => all[n]()));
await browser.close(); server.close();
results.forEach((r, i) => console.log(chosen[i], r.status === 'fulfilled' ? 'ok' : `FALHOU\n${r.reason.stack}`));
process.exit(results.every((r) => r.status === 'fulfilled') ? 0 : 1);
