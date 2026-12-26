{
'use strict';
const $ = id => document.getElementById(id);
const say = (() => {
  let t;
  return (text, ms = 2600) => { $('msg').textContent = text; $('msg').hidden = false; clearTimeout(t); t = setTimeout(() => { $('msg').hidden = true; }, ms); };
})();

// ---------- armazenamento (IndexedDB, com memória como reserva) ----------
const mem = { roms: new Map(), saves: new Map() };
let warned = false;
const dbReady = new Promise(done => {
  try {
    const q = indexedDB.open('cartucho', 1);
    q.onupgradeneeded = () => { q.result.createObjectStore('roms'); q.result.createObjectStore('saves'); };
    q.onsuccess = () => done(q.result);
    q.onerror = q.onblocked = () => done(null);
  } catch { done(null); }
});
async function db(store, mode, fn) {
  const d = await dbReady;
  if (!d) return undefined;
  return new Promise((ok, fail) => {
    const tx = d.transaction(store, mode), q = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(q.result);
    tx.onerror = tx.onabort = () => fail(tx.error);
  });
}
const store = {
  async get(s, k) { return mem[s].get(k) ?? await db(s, 'readonly', o => o.get(k)).catch(() => undefined); },
  async all(s) { const list = await db(s, 'readonly', o => o.getAll()).catch(() => []) || []; return [...list, ...mem[s].values()]; },
  async put(s, k, v) {
    try { if (!await dbReady) throw 0; await db(s, 'readwrite', o => o.put(v, k)); mem[s].delete(k); }
    catch { mem[s].set(k, v); if (!warned) { warned = true; say('O navegador não deixou guardar no aparelho. O jogo salvo vale só até fechar a página.', 6000); } }
  },
  async del(s, k) { mem[s].delete(k); await db(s, 'readwrite', o => o.delete(k)).catch(() => {}); },
};
const prefs = { sound: true, vibrate: true, soft: false, pal: 0 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('cartucho') || '{}')); } catch {}
const savePrefs = () => { try { localStorage.setItem('cartucho', JSON.stringify(prefs)); } catch {} };

// ---------- os dois consoles com a mesma interface ----------
const KEYS = ['a', 'b', 'select', 'start', 'up', 'down', 'left', 'right'];
const GB_BIT = { right: 0, left: 1, up: 2, down: 3, a: 4, b: 5, select: 6, start: 7 };
const PALETTES = [
  ['Verde', [0xe8f0d0, 0xa0b878, 0x506848, 0x182820]],
  ['Cinza', [0xffffff, 0xb0b0b0, 0x606060, 0x101010]],
  ['Creme', [0xfff3d6, 0xeab07a, 0xa3503c, 0x2f1a26]],
];
class NesConsole {
  constructor(rom, rate, onAudio) {
    this.w = 256; this.h = 240; this.fps = 60.0988;
    this.px = new Uint32Array(256 * 240);
    this.nes = new jsnes.NES({ sampleRate: rate, onAudioSample: onAudio, onFrame: b => { const p = this.px; for (let i = 0; i < p.length; i++) p[i] = b[i] | 0xff000000; } });
    this.nes.loadROM(rom);
  }
  frame() { this.nes.frame(); }
  key(k, down) { this.nes[down ? 'buttonDown' : 'buttonUp'](1, KEYS.indexOf(k)); }
  save() { return this.nes.toJSON(); }
  load(s) { this.nes.fromJSON(s); }
  battery() { return this.nes.rom.batteryRam ? Uint8Array.from(this.nes.cpu.mem.slice(0x6000, 0x8000)) : null; }
  setBattery(d) { for (let i = 0; i < d.length; i++) this.nes.cpu.mem[0x6000 + i] = d[i]; }
  reset() { const b = this.battery(); this.nes.reset(); if (b) this.setBattery(b); }
}
class GbConsole {
  constructor(rom, rate, onAudio) {
    this.w = 160; this.h = 144; this.fps = 59.7275;
    this.gb = new GB(rom, { sampleRate: rate, onAudio, shades: PALETTES[prefs.pal][1] });
    this.px = this.gb.fb;
  }
  frame() { this.gb.frame(); }
  key(k, down) { this.gb.setKey(GB_BIT[k], down); }
  save() { return this.gb.saveState(); }
  load(s) { this.gb.loadState(s); }
  battery() { return this.gb.getBattery(); }
  setBattery(d) { this.gb.setBattery(d); }
  reset() { const b = this.battery(); this.gb.reset(); if (b) this.setBattery(b); }
}

// ---------- som ----------
const audio = {
  ctx: null, n: 0, next: 0, skip: 0, L: new Float32Array(1024), R: new Float32Array(1024),
  start() {
    try { this.ctx ??= new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); this.ctx.resume(); } catch {}
  },
  get rate() { return this.ctx ? this.ctx.sampleRate : 48000; },
  push(l, r) {
    if (!prefs.sound || !this.ctx) return;
    if (speed > 1 && ++this.skip % speed) return;
    this.L[this.n] = l; this.R[this.n] = r;
    if (++this.n < 1024) return;
    this.n = 0;
    const { ctx } = this;
    if (ctx.state !== 'running') return;
    if (this.next < ctx.currentTime + 0.005) this.next = ctx.currentTime + 0.06; // atrasou: refaz a folga
    if (this.next > ctx.currentTime + 0.2) return; // adiantou: descarta um bloco
    const buf = ctx.createBuffer(2, 1024, ctx.sampleRate), src = ctx.createBufferSource();
    buf.getChannelData(0).set(this.L); buf.getChannelData(1).set(this.R);
    src.buffer = buf; src.connect(ctx.destination); src.start(this.next);
    this.next += 1024 / ctx.sampleRate;
  },
};

// ---------- jogo em andamento ----------
const lcd = $('lcd'), g2d = lcd.getContext('2d', { alpha: false });
let game = null, core = null, image = null, running = false, speed = 1, last = 0, debt = 0, raf = 0, batteryTimer = 0;

function draw() { image.data.set(new Uint8Array(core.px.buffer, core.px.byteOffset, core.px.byteLength)); g2d.putImageData(image, 0, 0); }
function loop(now) {
  if (!running) return;
  raf = requestAnimationFrame(loop);
  pollGamepad();
  debt = Math.min(debt + (now - last) / 1000 * core.fps * speed, 4 * speed);
  last = now;
  if (debt < 1) return;
  const until = performance.now() + 30; // celular lento: não deixa a tela travar
  try { while (debt >= 1) { core.frame(); debt--; if (performance.now() > until) { debt = 0; break; } } }
  catch (e) { console.error(e); running = false; draw(); say('O jogo travou. Reinicie pelo Menu ou carregue um jogo salvo.', 5000); return; }
  draw();
  if (now - batteryTimer > 5000) { batteryTimer = now; saveBattery(); }
}
function run() { if (running || !core) return; running = true; last = performance.now(); debt = 0; raf = requestAnimationFrame(loop); audio.start(); }
function pause() { running = false; cancelAnimationFrame(raf); releaseAll(); }

const thumb = () => lcd.toDataURL('image/png');
let lastBattery = '';
async function saveBattery() {
  const b = core.battery();
  if (!b) return;
  let h = 0;
  for (const v of b) h = Math.imul(h, 31) + v | 0;
  const tag = game.id + h;
  if (tag === lastBattery) return;
  lastBattery = tag;
  await store.put('saves', game.id + ':sram', b);
}
// Guarda onde a pessoa parou, para continuar na próxima vez
async function autosave() {
  if (!core) return;
  const { id } = game;
  await Promise.all([saveBattery(), store.put('saves', id + ':auto', { state: core.save(), thumb: thumb(), at: Date.now() })]);
}

const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function open(g) {
  audio.start();
  try {
    const rom = g.rom ? b64(g.rom) : g.data;
    const c = new (g.sys === 'nes' ? NesConsole : GbConsole)(rom, audio.rate, (l, r) => audio.push(l, r));
    const [sram, auto] = await Promise.all([store.get('saves', g.id + ':sram'), store.get('saves', g.id + ':auto')]);
    if (sram) c.setBattery(sram);
    if (auto) try { c.load(auto.state); say('Continuando de onde você parou'); } catch { c.reset(); }
    core = c;
  } catch (e) { say(/mapper|suportado/i.test(e.message) ? 'Este jogo usa um chip que o emulador ainda não suporta.' : 'Não consegui abrir este jogo: ' + e.message, 5000); return; }
  game = g; speed = 1; lastBattery = '';
  lcd.width = core.w; lcd.height = core.h; image = g2d.createImageData(core.w, core.h);
  $('name').textContent = g.name; $('badge').hidden = true; lcd.classList.toggle('soft', prefs.soft);
  $('home').hidden = true; $('play').hidden = false;
  layout(); run();
}
async function leave() {
  pause();
  await autosave();
  core = game = null;
  $('play').hidden = true; $('home').hidden = false;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  shelf();
}
function layout() {
  if (!core) return;
  const land = matchMedia('(orientation:landscape)').matches, box = $('bezel'), ratio = core.w / core.h;
  const pad = land ? 0 : 20;
  const maxW = box.clientWidth - pad, maxH = land ? box.clientHeight : innerHeight * 0.52;
  const w = Math.min(maxW, maxH * ratio);
  lcd.style.width = Math.floor(w) + 'px'; lcd.style.height = Math.floor(w / ratio) + 'px';
}
addEventListener('resize', layout);
document.addEventListener('visibilitychange', () => {
  if (!core) return;
  if (document.hidden) { pause(); autosave(); } else if (!$('sheet').open) run();
});
addEventListener('pagehide', () => { if (core) autosave(); });

// ---------- controles ----------
const held = new Map(), down = new Set(); // origem -> teclas; teclas apertadas agora
function sync() {
  if (!core) return;
  const want = new Set([...held.values()].flat());
  for (const k of KEYS) {
    if (want.has(k) === down.has(k)) continue;
    want.has(k) ? down.add(k) : down.delete(k);
    core.key(k, want.has(k));
    document.querySelector(`#pad [data-k=${k}]`).classList.toggle('on', want.has(k));
    if (want.has(k) && prefs.vibrate && navigator.vibrate) try { navigator.vibrate(8); } catch {}
  }
}
function releaseAll() { held.clear(); sync(); }
function hit(x, y, prev) {
  const d = $('dpad').getBoundingClientRect(), dx = x - d.x - d.width / 2, dy = y - d.y - d.height / 2, r = Math.hypot(dx, dy);
  const steering = prev && prev.some(k => KEYS.indexOf(k) > 3);
  if (steering || r < d.width * 0.68) { // o dedo pode escorregar para fora sem soltar
    if (r < d.width * 0.1) return prev || [];
    const out = [];
    if (Math.abs(dx) > r * 0.4) out.push(dx < 0 ? 'left' : 'right');
    if (Math.abs(dy) > r * 0.4) out.push(dy < 0 ? 'up' : 'down');
    return out;
  }
  const near = [];
  for (const k of ['a', 'b', 'select', 'start']) {
    const q = document.querySelector(`#pad [data-k=${k}]`).getBoundingClientRect();
    const ox = Math.max(q.x - x, 0, x - q.right), oy = Math.max(q.y - y, 0, y - q.bottom);
    near.push([Math.hypot(ox, oy), k]);
  }
  near.sort((p, q) => p[0] - q[0]);
  if (near[0][0] > 26) return [];
  // No meio dos dois botões, aperta A e B juntos
  return near[0][1] <= 'b' && near[1][1] <= 'b' && near[1][0] < 4 ? ['a', 'b'] : [near[0][1]];
}
const pad = $('pad');
pad.addEventListener('pointerdown', e => {
  if (!running) return;
  e.preventDefault(); audio.start();
  try { pad.setPointerCapture(e.pointerId); } catch {}
  held.set(e.pointerId, hit(e.clientX, e.clientY)); sync();
});
pad.addEventListener('pointermove', e => { if (held.has(e.pointerId)) { held.set(e.pointerId, hit(e.clientX, e.clientY, held.get(e.pointerId))); sync(); } });
for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, e => { held.delete(e.pointerId); sync(); });
$('play').addEventListener('contextmenu', e => e.preventDefault());
for (const t of ['touchstart', 'touchmove']) pad.addEventListener(t, e => e.preventDefault(), { passive: false }); // iPhone: sem zoom nem lupa

const KEYMAP = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyX: 'a', KeyZ: 'b', Enter: 'start', ShiftRight: 'select', Backspace: 'select' };
addEventListener('keydown', e => {
  if (!running) return;
  if (e.code === 'Escape') { e.preventDefault(); openMenu(); return; }
  const k = KEYMAP[e.code];
  if (!k || e.target.closest?.('button') && e.code === 'Enter') return;
  e.preventDefault(); held.set(e.code, [k]); sync();
});
addEventListener('keyup', e => { if (held.delete(e.code)) sync(); });
function pollGamepad() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of list) {
    if (!p) continue;
    const b = i => p.buttons[i]?.pressed, x = p.axes[0] || 0, y = p.axes[1] || 0, out = [];
    if (b(0) || b(1)) out.push('a'); if (b(2) || b(3)) out.push('b');
    if (b(8)) out.push('select'); if (b(9)) out.push('start');
    if (b(12) || y < -.5) out.push('up'); if (b(13) || y > .5) out.push('down');
    if (b(14) || x < -.5) out.push('left'); if (b(15) || x > .5) out.push('right');
    held.set('pad' + p.index, out); sync();
  }
}

// ---------- menu ----------
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const when = t => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
async function drawSlots() {
  const { id } = game;
  const saved = await Promise.all([1, 2, 3].map(n => store.get('saves', `${id}:${n}`)));
  $('slots').replaceChildren(...saved.map((s, i) => {
    const n = i + 1;
    const save = el('button', { textContent: 'Salvar', ariaLabel: `Salvar no espaço ${n}` });
    save.onclick = async () => { await store.put('saves', `${id}:${n}`, { state: core.save(), thumb: thumb(), at: Date.now() }); say(`Salvo no espaço ${n}`); drawSlots(); };
    const load = el('button', { textContent: 'Carregar', className: 'light', disabled: !s, ariaLabel: `Carregar o espaço ${n}` });
    load.onclick = () => { try { core.load(s.state); $('sheet').close(); } catch { say('Este jogo salvo não abre nesta versão.'); } };
    return el('div', { className: 'slot' }, s ? el('img', { src: s.thumb, alt: '' }) : el('i'), el('span', { textContent: s ? `Espaço ${n}, ${when(s.at)}` : `Espaço ${n}, vazio` }), save, load);
  }));
}
function choice(label, options, value, pick) {
  const seg = el('div', { className: 'seg' });
  options.forEach(([text, v]) => {
    const b = el('button', { textContent: text });
    b.setAttribute('aria-pressed', v === value);
    b.onclick = () => { pick(v); savePrefs(); drawOptions(); };
    seg.append(b);
  });
  return el('div', { className: 'opt' }, el('span', { textContent: label }), seg);
}
function drawOptions() {
  const yes = [['Sim', true], ['Não', false]];
  const rows = [
    choice('Velocidade', [['1x', 1], ['2x', 2], ['4x', 4]], speed, v => { speed = v; $('badge').hidden = v === 1; $('badge').textContent = v + 'x'; }),
    choice('Som', yes, prefs.sound, v => { prefs.sound = v; }),
    choice('Imagem', [['Nítida', false], ['Suave', true]], prefs.soft, v => { prefs.soft = v; lcd.classList.toggle('soft', v); }),
  ];
  if (navigator.vibrate) rows.push(choice('Vibrar ao tocar', yes, prefs.vibrate, v => { prefs.vibrate = v; }));
  if (core.gb && !core.gb.cgb) rows.push(choice('Cores', PALETTES.map((p, i) => [p[0], i]), prefs.pal, v => { prefs.pal = v; core.gb.opts.shades = PALETTES[v][1]; }));
  $('opts').replaceChildren(...rows);
}
function openMenu() {
  if (!core || $('sheet').open) return;
  pause(); drawOptions(); drawSlots();
  $('full').hidden = !document.fullscreenEnabled;
  $('sheet').showModal(); $('sheet').scrollTop = 0;
}
$('menu').onclick = openMenu;
$('resume').onclick = () => $('sheet').close();
$('sheet').addEventListener('close', () => { if (core && !document.hidden) run(); });
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) $('sheet').close(); });
$('full').onclick = () => {
  const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  p.then(() => $('sheet').close(), () => say('O navegador não permitiu a tela cheia aqui.'));
};
$('restart').onclick = async () => {
  if (await ask('Reiniciar o jogo?', 'O que não estiver salvo num espaço será perdido.', 'Reiniciar')) { core.reset(); $('sheet').close(); }
};
$('exit').onclick = leave;
function ask(title, info, yes) {
  $('askText').textContent = title; $('askInfo').textContent = info; $('askYes').textContent = yes;
  $('ask').showModal();
  return new Promise(done => {
    let answer = false;
    $('askYes').onclick = () => { answer = true; $('ask').close(); };
    $('askNo').onclick = () => $('ask').close();
    $('ask').addEventListener('close', () => done(answer), { once: true });
  });
}

// ---------- estante ----------
const SYSTEM = { nes: 'NES', gb: 'Game Boy', gbc: 'Game Boy Color' };
async function shelf() {
  const mine = (await store.all('roms')).sort((a, b) => b.added - a.added);
  const games = [...mine, ...self.JOGOS];
  const autos = await Promise.all(games.map(g => store.get('saves', g.id + ':auto')));
  $('shelf').replaceChildren(...games.map((g, i) => {
    const src = autos[i]?.thumb || g.thumb;
    const label = src ? el('img', { src, alt: '' }) : el('span', { className: 'blank', textContent: g.name });
    const cart = el('button', { className: 'cart' }, el('span', { className: 'case' }, label), el('h3', { textContent: g.name }),
      el('span', { className: 'about', textContent: autos[i] ? `Continuar, ${when(autos[i].at)}` : g.about || SYSTEM[g.sys] }));
    cart.onclick = () => open(g);
    const li = el('li', { className: g.data ? g.sys + ' mine' : g.sys }, cart);
    if (g.data) {
      const more = el('button', { className: 'more', textContent: '×', ariaLabel: `Apagar ${g.name}` });
      more.onclick = async () => {
        if (!await ask(`Apagar ${g.name}?`, 'O jogo e tudo o que você salvou nele saem deste aparelho.', 'Apagar')) return;
        await Promise.all([store.del('roms', g.id), ...['sram', 'auto', 1, 2, 3].map(k => store.del('saves', `${g.id}:${k}`))]);
        shelf();
      };
      li.append(more);
    }
    return li;
  }));
}

// ---------- adicionar jogos ----------
async function unzip(d) {
  const v = new DataView(d.buffer, d.byteOffset, d.length), out = [];
  let end = d.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('zip incompleto');
  for (let n = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true); n; n--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), full = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(d.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!/\.(nes|gbc?|sgb)$/i.test(name) || full > 16 << 20) continue;
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = d.slice(from, from + size);
    if (method === 0) out.push([name, raw]);
    else if (method === 8) out.push([name, new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())]);
  }
  return out;
}
function identify(d) {
  if (d[0] === 0x4e && d[1] === 0x45 && d[2] === 0x53 && d[3] === 0x1a) return 'nes';
  if (GB.isCartridge(d)) return d[0x143] & 0x80 ? 'gbc' : 'gb';
  return null;
}
async function addFiles(files) {
  let added = 0, problem = '';
  for (const f of files) {
    try {
      if (f.size > 32 << 20) throw new Error('arquivo grande demais');
      const d = new Uint8Array(await f.arrayBuffer());
      const list = d[0] === 0x50 && d[1] === 0x4b ? await unzip(d) : [[f.name, d]];
      if (!list.length) problem = `${f.name}: não achei jogo .nes, .gb ou .gbc dentro do zip.`;
      for (const [name, data] of list) {
        const sys = identify(data);
        if (!sys) { problem = `${name.split('/').pop()} não é um jogo de NES, Game Boy ou Game Boy Color.`; continue; }
        let h = 2166136261;
        for (const b of data) h = Math.imul(h ^ b, 16777619);
        const id = 'rom:' + (h >>> 0).toString(16) + data.length.toString(36);
        await store.put('roms', id, { id, sys, data, added: Date.now(), name: name.split('/').pop().replace(/\.\w+$/, '').replace(/\s*[([].*$/, '').replace(/_/g, ' ').trim() || 'Sem nome' });
        added++;
      }
    } catch (e) { problem = `Não consegui abrir ${f.name}: ${e.message}`; }
  }
  if (added) await shelf();
  say(problem || (added === 1 ? 'Jogo adicionado' : `${added} jogos adicionados`), problem ? 5000 : 2600);
  if (added) { scrollTo(0, 0); navigator.storage?.persist?.().catch(() => {}); }
}
$('add').onclick = () => $('file').click();
$('file').onchange = async e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); if ($('play').hidden && e.dataTransfer.files.length) addFiles([...e.dataTransfer.files]); });

shelf();
}
