/**
 * Teste no navegador real: abre a versão compilada, executa os ensaios e falha com qualquer erro de console.
 * Uso: npm run test:browser   (tudo), ou `node scripts/browser-smoke.mjs computador interlagos` para uma tela e um cenário.
 * (precisa do Playwright com Chromium; imagens vão para APEX_SHOTS, se definido)
 */
import { CAR } from '../src/config/car.js';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { preview } from 'vite';

const SCREENS = ['computador', 'celular-deitado', 'celular-em-pe'];
const PARTS = ['menu', 'dirigir', 'cabine', 'cameras', 'giroscopio', 'corrida', 'classificacao', 'interlagos', 'provas', 'garagem', 'sistemas', 'tela'];
const [only, part] = process.argv.slice(2);
if (!part) {
  // Um processo por tela e cenário, três por vez; a saída de cada um aparece inteira, sem misturar.
  const jobs = SCREENS.filter((name) => !only || name === only).flatMap((name) => PARTS.filter((p) => p !== 'giroscopio' || name !== 'computador').map((p) => [name, p]));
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
const port = 5199 + SCREENS.indexOf(only) * PARTS.length + PARTS.indexOf(part);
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
  if (options.hasTouch) await context.grantPermissions(['accelerometer', 'gyroscope']);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(String(e)));
  const shot = (id) => shots && page.screenshot({ path: `${shots}/${name}-${id}.png` });
  const press = (selector) => (options.hasTouch ? page.tap(selector) : page.click(selector));

  // O jogo abre no menu, com a simulação parada; "Treino livre" leva à pista.
  const menu = () => page.waitForFunction(() => window.__apex?.world?.vehicle && document.body.hasAttribute('data-menu') && window.__apex.clock.paused, null, { timeout: 60_000 });
  const ready = async () => {
    await menu();
    await press('#menu-free');
    await page.waitForFunction(() => window.__apex.clock.tick > 10, null, { timeout: 60_000 });
  };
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
  if (part === 'menu') await menu();
  else await ready();
  if (part === 'dirigir') await shot('0-grid');
  await page.evaluate(() => window.__apex.settings.set('quality', 'low'));
  const openScene = async (id) => {
    await press('#open-settings');
    await page.selectOption('#set-scene', id);
    const name = id === 'interlagos' ? 'track' : id;
    await page.waitForFunction((n) => window.__apex?.world.name === n && window.__apex.clock.tick > 10, name, { timeout: 60_000 });
    if (await page.evaluate(() => document.getElementById('settings').open)) await press('#settings button[value=close]');
  };
  const cdp = options.hasTouch ? await context.newCDPSession(page) : null;
  const car = (path) => page.evaluate((k) => k.split('.').reduce((o, i) => o[i], window.__apex.world), path);
  const wait = (test, arg) => page.waitForFunction(test, arg, { timeout: 60_000 });
  if (part === 'menu') {
    if (!options.hasTouch) await page.setViewportSize({ width: 800, height: 450 });
    if (name === 'celular-deitado') await page.setViewportSize({ width: 793, height: 271 });
    await layout('menu', ['#menu-title', '#menu-actions', '#menu-seat']);
    await page.waitForTimeout(700);
    await shot('8-menu');
    const angle = () => page.evaluate(() => window.__apex.graphics.stage.camera.position.toArray());
    const before = await angle();
    const { width, height } = page.viewportSize();
    await page.mouse.move(width / 2, height * 0.45);
    await page.mouse.down();
    await page.mouse.move(width / 2 + 90, height * 0.45, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = await angle();
    check('arrastar gira o carro', Math.hypot(...after.map((v, i) => v - before[i])) > 0.5);
    const seat = () => page.evaluate(() => window.__apex.settings.get('raceSeat'));
    const was = await seat();
    await press('#seat-next');
    const team = await seat();
    await press('#seat-driver');
    check('troca de equipe e de piloto', was.split(':')[0] !== team.split(':')[0] && (await seat()) !== team);
    await page.waitForTimeout(400);
    await shot('8-equipe');
    await press('#menu-start');
    check('Iniciar partida pergunta as voltas', await page.locator('#set-raceLaps [data-laps="1"]').isVisible());
    await shot('8-voltas');
    await press('#race-setup button[value=close]');
    await press('#menu-free');
    await wait(() => window.__apex.clock.tick > 5 && document.getElementById('main-menu').hidden);
    await press('#more');
    await press('#go-menu');
    await menu();
    check('volta ao menu com o jogo parado', true);
  } else if (part === 'dirigir') {
    await layout('dirigir', ['#hud header', '#drive', '#dash', '#stats', '#hud nav', ...(options.hasTouch ? ['.slide', '.pedals', '#boost'] : [])]);
    if (name === 'celular-deitado') {
      // Tamanho que sobra dentro do aplicativo num celular real, com as barras do sistema.
      await page.setViewportSize({ width: 793, height: 271 });
      await layout('dirigir em tela baixa', ['#drive', '#dash', '#hud nav', '.slide', '.pedals', '#boost']);
      await page.evaluate(() => window.__apex.settings.set('autoDrs', false));
      await page.setViewportSize({ width: 667, height: 331 });
      await layout('celular pequeno', ['#drive', '#dash', '#hud nav', '.slide', '.pedals', '#boost']);
      await page.setViewportSize({ width: 793, height: 271 });
      await layout('com botão de DRS', ['#drive', '#dash', '#hud nav', '.slide', '.pedals', '#boost']);
      await page.evaluate(() => window.__apex.settings.set('automatic', false));
      const driving = ['#drive', '#dash', '#hud nav', '.slide', '.pedals', '#boost', '#shift'];
      await layout('câmbio manual em tela baixa', driving);
      await page.setViewportSize({ width: 667, height: 331 });
      await layout('câmbio manual em celular pequeno', driving);
      await page.setViewportSize({ width: 793, height: 271 });
      await page.evaluate(() => window.__apex.settings.set('automatic', true));
      await page.evaluate(() => window.__apex.settings.set('autoDrs', true));
      await page.evaluate(() => window.__apex.settings.set('driveCamera', 'cockpit'));
      await layout('cockpit em tela baixa', ['#drive', '#dash', '#hud nav', '.slide', '.pedals']);
      await page.evaluate(() => window.__apex.settings.set('driveCamera', 'chase'));
      await page.setViewportSize(options.viewport);
    }
    if (options.hasTouch) {
      await page.evaluate(() => window.__apex.settings.set('automatic', false));
      await layout('câmbio manual', ['#hud header', '#drive', '#dash', '#stats', '#hud nav', '.slide', '.pedals', '#boost', '#shift']);
      const gear = () => car('vehicle.transmission.gear');
      const settled = (g) => wait((n) => window.__apex.world.vehicle.transmission.gear === n && !window.__apex.world.vehicle.transmission.shifting, g).then(() => true, () => false);
      check('começa em primeira', await settled(1));
      await page.tap('#shift-down');
      check('botão grande reduz a marcha', await settled(0));
      await page.tap('#shift-up');
      check('botão grande sobe a marcha', await settled(1));
      const volume = (key) => page.evaluate((k) => !window.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true })), key);
      check('tecla de volume troca marcha no manual, quando o sistema a entrega', (await volume('AudioVolumeDown')) && (await settled(0)) && (await volume('AudioVolumeUp')) && (await settled(1)));
      await page.evaluate(() => window.__apex.settings.set('automatic', true));
      check('no automático a tecla de volume fica com o aparelho', !(await volume('AudioVolumeUp')) && (await gear()) === 1);
    }
    // Sem placa de vídeo a janela grande é lenta demais; o layout já foi conferido no tamanho real.
    if (!options.hasTouch) await page.setViewportSize({ width: 800, height: 450 });
    await wait(() => window.__apex.clock.tick > 150);
    check('reflexos do céu válidos', await page.evaluate(() => window.__apex.graphics.environmentOk && window.__apex.graphics.scene.environment !== null));
    check('carro parado no grid, que é uma subida', Math.abs(await car('vehicle.telemetry.forward')) < 0.05);

    // Acelera e vira com o comando de verdade: tecla no computador, dedo no celular.
    const fingers = [];
    const hold = async (kind) => {
      if (!options.hasTouch) {
        const key = { throttle: 'ArrowUp', left: 'ArrowLeft', brake: 'ArrowDown' }[kind];
        await page.keyboard.down(key);
        return () => page.keyboard.up(key);
      }
      const box = await page.locator({ throttle: '[data-pedal=throttle]', brake: '[data-pedal=brake]', left: '[data-wheel]' }[kind]).boundingBox();
      const point = { id: kind.length, x: box.x + box.width * (kind === 'left' ? 0.1 : 0.5), y: box.y + box.height * (kind === 'left' ? 0.5 : 0.1) };
      fingers.push(point);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers });
      return () => {
        fingers.splice(fingers.indexOf(point), 1);
        return cdp.send('Input.dispatchTouchEvent', { type: fingers.length ? 'touchMove' : 'touchEnd', touchPoints: fingers });
      };
    };
    let release = await hold('throttle');
    await wait(() => window.__apex.world.vehicle.telemetry.forward > 14);
    const heading = await car('vehicle.telemetry.yawRate');
    const straighten = await hold('left');
    await wait(() => window.__apex.world.vehicle.telemetry.yawRate > 0.05);
    check('acelera e vira para o lado pedido', true, heading.toFixed(2));
    await shot('1-acelerando');
    await straighten();
    await release();
    await wait(() => window.__apex.world.vehicle.controls.throttle === 0);
    release = await hold('brake');
    await wait(() => window.__apex.world.vehicle.telemetry.forward < 1);
    await release();
    check('soltar o acelerador corta a força e o freio para o carro', true);

    await press('#recover');
    await wait(() => { const w = window.__apex.world; return w.vehicle.telemetry.speed < 0.3 && w.here?.inside; });
    check('voltar à pista', true);
    await press('#more');
    await press('#auto');
    await press('#more');
    await wait(() => window.__apex.world.vehicle.telemetry.forward > 40);
    check('piloto automático acelera dentro da pista', await page.evaluate(() => window.__apex.world.here.inside));
  } else if (part === 'cabine') {
    // Sem placa de vídeo, janela pequena: aqui importa o funcionamento.
    if (!options.hasTouch) await page.setViewportSize({ width: 800, height: 520 });
    await press('#more');
    await press('#auto');
    await press('#more');
    // Som: só existe depois de um gesto, e o motor precisa chegar à saída.
    await wait(() => window.__apex.audio.car);
    const loudness = await page.evaluate(async () => {
      const { audio } = window.__apex;
      const meter = audio.context.createAnalyser();
      audio.master.connect(meter);
      const data = new Float32Array(meter.fftSize);
      let best = 0;
      for (let i = 0; i < 20; i += 1) {
        await new Promise((resolve) => { setTimeout(resolve, 100); });
        meter.getFloatTimeDomainData(data);
        best = Math.max(best, Math.hypot(...data) / Math.sqrt(data.length));
      }
      audio.master.disconnect(meter);
      return best;
    });
    check('o motor faz som', loudness > 0.01 && loudness < 1, loudness.toFixed(3));

    await page.evaluate(() => window.__apex.settings.set('driveCamera', 'cockpit'));
    await page.waitForTimeout(800);
    const match = await page.evaluate(() => {
      const { state, view } = window.__apex.world;
      return Math.abs(view.cockpit.wheel.rotation.z / state.steer);
    });
    check('o volante gira na proporção das rodas', Number.isNaN(match) || Math.abs(match - CAR.steering.wheelAngle / CAR.steering.maxAngle) < 0.01, match.toFixed(2));
    // Aperta o botão "+" do próprio volante, na tela.
    const before = await car('vehicle.setup.brakeBias');
    const spot = await page.evaluate(() => {
      const { world, graphics, clock } = window.__apex;
      clock.paused = true;
      const v = graphics.camera.position.clone().set(0.079, 0.042, 0.005).applyMatrix4(world.view.cockpit.wheel.matrixWorld).project(graphics.camera);
      const box = graphics.canvas.getBoundingClientRect();
      return [box.left + ((v.x + 1) / 2) * box.width, box.top + ((1 - v.y) / 2) * box.height];
    });
    if (options.hasTouch) await page.touchscreen.tap(...spot);
    else await page.mouse.click(...spot);
    check('botão + do volante muda a divisão do freio', (await car('vehicle.setup.brakeBias')) > before, `${before} para ${await car('vehicle.setup.brakeBias')}`);
    await page.evaluate(() => { window.__apex.clock.paused = false; });
    await page.evaluate(() => window.__apex.settings.set('driveCamera', 'chase'));

    // Replay: a simulação para, a gravação anda e tudo volta ao sair.
    await press('#more');
    await layout('menu aberto', ['#menu', '#hud nav']);
    await press('#start-replay');
    const tick = await page.evaluate(() => window.__apex.clock.tick);
    await wait(() => window.__apex.world.replay?.time > 0.5);
    check('replay toca com a corrida parada', (await page.evaluate(() => window.__apex.clock.tick)) === tick);
    await layout('replay', ['#replay', '#hud nav']);
    await shot('3-replay');
    await press('#replay-exit');
    await wait((t) => window.__apex.clock.tick > t + 5, tick);
    check('sair do replay retoma a corrida', (await page.evaluate(() => window.__apex.settings.get('driveCamera'))) === 'chase');
  } else if (part === 'cameras') {
    if (!options.hasTouch) await page.setViewportSize({ width: 800, height: 450 });
    await press('#more');
    await press('#auto');
    await press('#more');
    for (const id of ['cockpit', 'helmet', 'roll', 'nose', 'ground', 'rear', 'trackside', 'cinematic', 'chase']) {
      await press('#camera');
      await page.waitForTimeout(400);
      check(`câmera ${id}`, (await page.evaluate(() => window.__apex.settings.get('driveCamera'))) === id);
      await shot(`2-${id}`);
    }
  } else if (part === 'giroscopio') {
    // Inclinado para a direita é positivo; deitado, o sensor continua medindo no referencial do aparelho em pé.
    const upright = (await page.evaluate(() => screen.orientation.angle)) === 0;
    const tilt = (right) => cdp.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, ...(upright ? { beta: 45, gamma: right } : { beta: right, gamma: -60 }) });
    await page.evaluate(() => { window.__apex.world.autopilot = false; });
    await tilt(0);
    await press('#open-settings');
    await page.click('#settings summary:text("Direção")');
    await page.selectOption('#set-steerMode', 'gyro');
    await tilt(1);
    await wait(() => window.__apex.world.gyro.state === 'active');
    await shot('4-ajustes');
    await press('#gyro-center');
    await press('#settings button[value=close]');
    await wait(() => document.getElementById('hud').dataset.steer === 'gyro');
    await tilt(25);
    await wait(() => window.__apex.world.vehicle.steer < -0.02);
    await tilt(-25);
    await wait(() => window.__apex.world.vehicle.steer > 0.02);
    check('inclinar o celular vira o carro para o mesmo lado', true);
    await layout('giroscópio', ['#drive', '#dash', '#hud nav']);
    await shot('4-giroscopio');
    // Sensor bloqueado, como no aplicativo do Claude: a faixa de deslizar assume.
    await page.evaluate(() => { const { world } = window.__apex; world.gyro.disable(); window.__apex.settings.set('steerMode', 'slide'); });
    await wait(() => document.getElementById('hud').dataset.steer === 'slide');
    const band = await page.locator('.slide').boundingBox();
    const finger = (type, dx) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: band.x + band.width / 2 + dx, y: band.y + band.height / 2 }] });
    await finger('touchStart', 0);
    await finger('touchMove', 60);
    await wait(() => window.__apex.world.vehicle.steer < -0.02);
    await finger('touchMove', -60);
    await wait(() => window.__apex.world.vehicle.steer > 0.02);
    await finger('touchEnd', 0);
    await wait(() => window.__apex.world.input.touch.wheel === null);
    check('deslizar o dedo vira o carro para o mesmo lado e soltar devolve o centro', true);
    await layout('faixa de deslizar', ['#drive', '#dash', '#hud nav', '.slide']);
    await shot('4-deslizar');
  } else if (part === 'corrida' || part === 'classificacao') {
    const race = (path) => page.evaluate((p) => p.split('.').reduce((o, k) => o[k], window.__apex.world.race), path);
    // Adianta a simulação sem desenhar cada quadro; a física e as regras são as mesmas.
    const skip = (seconds, until) => page.evaluate(([n, source]) => {
      const { physics, world } = window.__apex;
      const done = new Function('race', `return ${source}`);
      for (let i = 0; i < n * 120 && !done(world.race); i += 1) { physics.fixedUpdate(1 / 120, 0); world.fixedUpdate(1 / 120); }
    }, [seconds, until]);
    if (part === 'corrida') {
      await press('#race');
      await shot('5-montagem');
      check('botão Largar visível sem rolar', await page.evaluate(() => { const b = document.getElementById('race-go').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }));
      await press('#set-raceLaps [data-laps="1"]');
      await page.selectOption('#set-qualifying', 'none');
      await page.selectOption('#set-raceOpponents', '5');
      await page.selectOption('#set-raceStart', 'last');
      await press('#race-go');
      check('cinco adversários e o jogador em último no grid', (await race('rivals.length')) === 5 && (await race('player.gridSlot')) === 6);
      await skip(20, 'race.weekend.lights >= 3');
      await wait(() => !document.getElementById('start-lights').hidden);
      await layout('largada', ['#drive', '#dash', '#hud nav', '#start-lights']);
      await shot('5-luzes');
      await skip(20, "race.weekend.phase === 'race' && race.weekend.clock > 6");
      check('adversários largam sozinhos', (await race('rivals.0.speed')) > 20);
      await wait(() => window.__apex.world.race.view.near.count + window.__apex.world.race.view.far.count > 0);
      await shot('5-corrida');
      await press('#more');
      await press('#start-replay');
      await wait(() => window.__apex.world.replay?.time > 0.2 && window.__apex.world.race.cars.some((c) => !c.hidden && c.state.position.length() > 1));
      await shot('5-replay');
      await press('#replay-exit');
      // O carro do jogador termina no piloto automático.
      await page.evaluate(() => { window.__apex.world.autopilot = true; });
      await skip(130, "race.weekend.phase === 'over'");
      await wait(() => document.getElementById('race-results').open);
      check('resultado com os seis carros e pontos', (await page.locator('#results-body tr').count()) === 6 && (await race('weekend.results.0.points')) === 25);
      check('todos receberam a bandeirada', (await page.evaluate(() => window.__apex.world.race.weekend.results.every((r) => !r.retired && r.laps === 1))));
      await shot('5-resultado');
      await press('#leave');
      await menu();
      check('voltar ao menu remove os adversários', (await race('rivals.length')) === 0 && (await page.evaluate(() => window.__apex.physics.bodyCount)) === 1);
    } else {
      await press('#race');
      await page.selectOption('#set-qualifying', 'short');
      await page.selectOption('#set-raceOpponents', '21');
      await press('#race-go');
      await wait(() => !document.getElementById('box').hidden && document.querySelectorAll('#box-list li').length === 22);
      const boxes = ['#box header', '#box-note', '#box-list', '#box .row'];
      if (name === 'celular-deitado') await page.setViewportSize({ width: 793, height: 271 });
      await layout('boxes', boxes);
      check('os 22 começam parados na garagem', await page.evaluate(() => window.__apex.world.race.weekend.entrants.every((e) => e.run.stage === 'box' && e.pit !== null)));
      await shot('5-boxes');
      await press('#box-skip');
      check('pular adianta um minuto', Math.abs((await race('weekend.session.clock')) - 60) < 3);
      check('e os adversários já saíram', await page.evaluate(() => window.__apex.world.race.weekend.entrants.some((e) => e.run.stage !== 'box' && e.pit === null)));
      await shot('5-boxes-depois');
      await press('#box-go');
      await skip(75, 'race.player.pit === null');
      const seam = await page.evaluate(() => window.__apex.world.race.player.here?.lateral);
      await skip(1.5, 'race.player.here?.inside');
      check('o carro sai da faixa de boxes sozinho', (await race('player.pit')) === null && (await race('player.here.inside')), `emenda ${seam?.toFixed(1)}, faixa ${await race('player.pit')}, ${((await race('player.speed')) * 3.6).toFixed(0)} km/h`);
      await shot('5-saida-boxes');
      await press('#race');
      await press('#race-box');
      await wait(() => !document.getElementById('box').hidden);
      check('voltar aos boxes', (await race('player.run.stage')) === 'box');
      await press('#box-end');
      check('sem volta marcada: último do grid, à espera do jogador', (await race('weekend.phase')) === 'grid' && (await race('player.gridSlot')) === 22 && (await race('weekend.waiting')));
      await shot('5-grid');
      await press('#box-go');
      await skip(20, 'race.weekend.lights >= 1');
      check('Ir para a largada acende as luzes', (await race('weekend.lights')) >= 1);
      await press('#race');
      await press('#race-quit');
      await menu();
      check('abandonar volta ao menu', (await race('weekend.phase')) === 'idle');
    }
  } else if (part === 'garagem') {
    if (!options.hasTouch) await page.setViewportSize({ width: 800, height: 450 });
    await press('#more');
    await press('#open-garage');
    await shot('6-garagem');
    const wing = await car('vehicle.setup.rearWing');
    const drag = await page.locator('#garage-aero').textContent();
    for (let i = 0; i < 4; i += 1) await press('#garage-items .tuner:nth-of-type(2) button:last-of-type');
    check('a garagem recalcula a aerodinâmica', (await page.locator('#garage-aero').textContent()) !== drag);
    await page.fill('#garage-name', 'Teste <b>');
    await press('#garage-save');
    check('acerto guardado com nome', (await page.locator('#garage-load option:checked').textContent()) === 'Teste <b>');
    for (const id of ['suspension', 'brakes', 'gears', 'tyres']) await press(`#garage-tabs [data-group=${id}]`);
    check('quatro pressões independentes', (await page.locator('#garage-items').textContent()).match(/pneu|bar/gi)?.length >= 4);
    check('Aplicar cabe na tela', await page.evaluate(() => { const b = document.getElementById('garage-apply').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && b.right <= innerWidth; }));
    await press('#garage-apply');
    check('o acerto chega à física', (await car('vehicle.setup.rearWing')) > wing);
    await press('#more');
    await press('#open-garage');
    await page.selectOption('#garage-load', { label: 'Teste <b>' });
    await press('#garage-delete');
    check('acerto apagado', (await page.evaluate(() => window.__apex.settings.get('setups').length)) === 0);
    await press('#garage button[value=close]');
  } else if (part === 'sistemas') {
    // Sem placa de vídeo, janela pequena: a chuva pinta a tela inteira várias vezes.
    await page.setViewportSize(options.hasTouch && options.viewport.width < 500 ? { width: 390, height: 700 } : { width: 700, height: 340 });
    const mode = await car('vehicle.energy.mode');
    await press('#energy');
    check('botão muda o modo da bateria', (await car('vehicle.energy.mode')) !== mode);
    await press('#race');
    await page.selectOption('#set-weather', 'heavy');
    await press('#race-setup button[value=close]');
    await wait(() => window.__apex.world.weather.wet && window.__apex.world.vehicle.compound === 'wet');
    check('temporal molha a pista e troca o pneu automático', true);
    await press('#more');
    await press('#open-telemetry');
    await wait(() => document.querySelectorAll('#telemetry-tyres > div').length === 4);
    await shot('6-telemetria');
    check('telemetria mostra os quatro pneus', (await page.locator('#telemetry-tyres').textContent()).includes('bar'));
    await press('#telemetry');
    check('tocar fecha a telemetria', await page.locator('#telemetry').isHidden());
    await page.evaluate(() => { const w = window.__apex.world; w.vehicle.tyres[0].puncture(); w.autopilot = true; window.__apex.settings.set('racingLine', 'full'); });
    await wait(() => document.querySelector('#tyres i').dataset.heat === 'flat' && window.__apex.world.vehicle.telemetry.forward > 8);
    check('anda na chuva com pneu furado, com traçado desenhado', true);
    await shot('6-chuva');
  } else if (part === 'tela') {
    if (!options.hasTouch) await page.setViewportSize({ width: 800, height: 450 });
    const size = async (selector) => { const b = await page.locator(selector).boundingBox(); return [b.x, b.y, b.width, b.height]; };
    const range = (id, value) => page.locator(id).evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, value);
    const first = options.hasTouch ? '.pedal.gas' : '#energy';
    const [, , width] = await size(first);
    await press('#open-settings');
    await press('#edit-hud');
    check('editar pausa o jogo e mostra as molduras', await page.evaluate(() => window.__apex.clock.paused && document.querySelectorAll('.hud-frame').length >= 4));
    await layout('editor', ['#hud-panel']);
    await range('#hud-size', 130);
    await range('#hud-clear', 50);
    await shot('7-editor');
    check('todos os controles crescem', Math.abs((await size(first))[2] - width * 1.3) < 1.5);
    if (options.hasTouch) {
      const [brake, gas] = [await size('.pedal.brake'), await size('.pedal.gas')];
      check('freio e acelerador aumentados não se cobrem', brake[0] + brake[2] <= gas[0] + 0.5);
    }
    await press('#hud-cancel');
    check('cancelar desfaz', Math.abs((await size(first))[2] - width) < 1);
    await press('#open-settings');
    await press('#edit-hud');
    const frame = await page.locator('.hud-frame[data-item=dash]').boundingBox();
    const from = [frame.x + 12, frame.y + frame.height - 10];
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(from[0] + 30, from[1] - 40, { steps: 3 });
    await page.mouse.up();
    await range('#hud-clear', 60);
    await press('#hud-save');
    const moved = await size('#dash');
    check('arrastar move e a transparência vale só para o escolhido', Math.abs(moved[0] - frame.x - 30) < 2 && Math.abs(moved[1] - frame.y + 40) < 2
      && (await page.evaluate(() => [document.getElementById('dash').style.opacity, document.getElementById('energy').style.opacity].join())) === '0.4,');
    await page.evaluate(() => window.__apex.settings.pendingSave);
    await page.reload();
    await ready();
    check('a tela editada continua depois de reabrir', Math.abs((await size('#dash'))[0] - moved[0]) < 2);
    check('o jogo volta a andar', !(await page.evaluate(() => window.__apex.clock.paused)));
  } else if (part === 'interlagos') {
    await openScene('interlagos');
    await shot('0-interlagos');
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
    await openScene('provingGround');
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
