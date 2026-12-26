// Robôs jogam os três jogos para conferir que dá para jogar, pontuar, perder e recomeçar.
// Rode antes: node ../jogos-src/build.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert';
process.chdir(import.meta.dirname + '/../jogos-src/build');
await import('../vendor/jsnes.min.js');
const A = 0, START = 3, UP = 4, DOWN = 5, LEFT = 6, RIGHT = 7;
function boot(id) {
  const g = { fb: null, held: new Set() };
  g.nes = new globalThis.jsnes.NES({ onFrame: b => { g.fb = b; }, emulateSound: false });
  g.nes.loadROM(new Uint8Array(readFileSync(id + '.nes')));
  const lbl = {};
  for (const m of readFileSync(id + '.lbl', 'latin1').matchAll(/al (\w+) \.(\S+)/g)) lbl[m[2]] = parseInt(m[1], 16);
  g.v = (n, i = 0) => { assert(lbl['_' + n], n); return g.nes.cpu.mem[lbl['_' + n] + i]; };
  g.w = n => g.v(n) | g.v(n, 1) << 8;
  g.keys = (...k) => { for (let b = 0; b < 8; b++) k.includes(b) ? g.nes.buttonDown(1, b) : g.nes.buttonUp(1, b); };
  g.run = n => { while (n--) g.nes.frame(); };
  g.tap = k => { g.keys(k); g.run(3); g.keys(); g.run(3); };
  g.text = () => { let s = ''; for (let i = 0; i < 960; i++) { const c = g.nes.ppu.vramMem[0x2000 + i]; s += c < 96 ? String.fromCharCode(c) : ' '; } return s.replace(/\s+/g, ' '); };
  g.run(90);
  assert(g.text().includes('APERTE START'), id + ' não abriu');
  g.tap(START); g.run(20);
  return g;
}

{ // Estrada: sem tocar em nada perde; desviando vai mais longe
  const idle = boot('estrada');
  idle.run(6000);
  assert(/FIM DE JOGO|SEM DIESEL/.test(idle.text()));
  const lazy = idle.w('best');
  idle.run(60); idle.tap(START); idle.run(30); idle.tap(START); idle.run(60);
  assert(idle.w('dist') < 20, 'deveria recomeçar');
  const g = boot('estrada');
  let frames = 0;
  while (!/FIM DE JOGO|SEM DIESEL/.test(g.text()) && frames < 20000) {
    const px = g.v('px'), py = g.v('py');
    let best = px, cost = 1e9;
    for (let x = 66; x <= 174; x += 4) {
      let c = Math.abs(x - px) * 0.3;
      for (let i = 0; i < 4; i++) { const y = g.v('cy', i); if (y < py + 30 && y > py - 110 && Math.abs(g.v('cx', i) - x) < 16) c += 100; }
      if (g.v('fy') < py + 20) c += Math.abs(g.v('fx') - x) * 0.6;
      if (c < cost) { cost = c; best = x; }
    }
    g.keys(...(best < px - 1 ? [LEFT] : best > px + 1 ? [RIGHT] : []));
    g.run(1); frames++;
  }
  console.log('estrada: parado', lazy, '| robô', g.w('dist'), 'pontos em', (frames / 60).toFixed(0) + 's', 'vidas', g.v('lives'));
  assert(g.w('dist') > lazy * 2);
}
{ // Cobrinha: segue a maçã sem bater
  const g = boot('cobrinha');
  let frames = 0;
  while (!g.text().includes('FIM DE JOGO') && frames < 60000) {
    const pos = g.v('pos'), food = g.v('food'), dir = g.v('dir'), free = [[UP, -14, 0], [DOWN, 14, 1], [LEFT, -1, 2], [RIGHT, 1, 3]].filter(([, d, n]) => {
      const x = pos % 14, t = pos + d;
      return (n ^ 1) !== dir && t >= 0 && t < 154 && !(d === -1 && !x) && !(d === 1 && x === 13) && !g.v('grid', t);
    });
    const dist = t => Math.abs(t % 14 - food % 14) + Math.abs((t / 14 | 0) - (food / 14 | 0));
    free.sort((a, b) => dist(pos + a[1]) - dist(pos + b[1]));
    if (free[0]) g.keys(free[0][0]);
    g.run(2); g.keys(); g.run(1); frames += 3;
  }
  const score = g.w('score');
  console.log('cobrinha: robô', score, 'maçãs,', g.text().match(/PONTOS \d+/)[0]);
  assert(score > 10 && g.text().includes('PONTOS ' + String(score).padStart(5, '0')));
  g.run(60); g.tap(START); g.run(30); g.tap(START); g.run(30);
  assert.equal(g.w('score'), 0);
}
{ // Quebra Blocos: passa de fase e depois perde
  const g = boot('blocos');
  let frames = 0, top = 0;
  while (g.v('lv') < 4 && frames < 200000) {
    const bx = (g.w('bx') >> 4) + 3, px = g.v('px') + 16 + Math.sin(frames / 90) * 11;
    g.keys(...(bx < px - 2 ? [LEFT] : bx > px + 2 ? [RIGHT] : []), ...(g.v('stuck') && frames % 20 < 3 ? [A] : []));
    g.run(1); frames++;
    if (g.v('lv') > top) { top = g.v('lv'); console.log('blocos: fase', top + 1, 'aos', (frames / 60).toFixed(0) + 's', 'pontos', g.w('score'), 'vidas', g.v('lives')); }
    if (g.text().includes('FIM DE JOGO')) break;
  }
  assert(top >= 1, 'não passou de fase');
  for (let i = 0; i < 9000 && !g.text().includes('FIM DE JOGO'); i++) { g.keys(...(g.v('stuck') && i % 20 < 3 ? [A] : [LEFT])); g.run(1); }
  assert(g.text().includes('FIM DE JOGO'));
}
console.log('jogos ok');
