// Testes da memória visual (câmera → mão e lixo), com leituras inventadas e com leituras reais dos vídeos do usuário.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MemoriaVisual } from '../core/memoria-visual.js';
import { estadoInicial, aplicar } from '../core/regras.js';
import { interpretarNovaNoLixo } from '../core/visao.js';

// Um leque: cantos lado a lado na mesma altura. Uma carta da mesa: canto pequeno e longe.
const leque = (nomes, y = 0.3, h = 0.08, x0 = 0.2) => nomes.map((name, i) => ({ name, score: 0.9, box: [x0 + i * 0.05, y, 0.04, h] }));
const mesa = (name, x = 0.5, y = 0.8, h = 0.035) => ({ name, score: 0.85, box: [x, y, 0.02, h] });
const MAO = ['5S', '9H', '8C', '7S', 'KC', '8H', 'KS', 'KH', '4D'];

function rodar(m, quadros, t0 = 0, max = 10) {
  const ev = []; let t = t0;
  for (const q of quadros) { t += 200; ev.push(...m.quadro(q, t, max).eventos); }
  return { ev, t };
}

test('a mão vista fica guardada mesmo quando o leque sai da frente', () => {
  const m = new MemoriaVisual();
  rodar(m, Array(5).fill(leque(MAO)));
  assert.deepEqual(m.maoVista(9), ['4d', '5s', '7s', '8c', '8h', '9h', 'Kc', 'Kh', 'Ks']);
  rodar(m, Array(200).fill([])); // 40 s olhando para outro lado
  assert.equal(m.maoVista(9).length, 9);
});

test('a mão é montada aos poucos (o dedo tampa cartas diferentes em cada leitura)', () => {
  const m = new MemoriaVisual();
  rodar(m, [...Array(4).fill(leque(MAO.slice(0, 5))), ...Array(4).fill(leque(MAO.slice(4)))]);
  assert.equal(m.maoVista(9).length, 9);
});

test('uma carta só entra na mão depois de 3 leituras (uma leitura errada não entra)', () => {
  const m = new MemoriaVisual();
  rodar(m, [leque(['QD', '5S', '9H']), ...Array(3).fill(leque(['5S', '9H', '8C']))]);
  assert.ok(!m.maoVista().includes('Qd'));
});

test('duas cartas iguais lado a lado contam 2 (dois baralhos); o canto de baixo da mesma carta não', () => {
  const dupla = new MemoriaVisual();
  rodar(dupla, Array(8).fill(leque(['5S', '9H', '5S', '8C'])));
  assert.deepEqual(dupla.maoVista().filter((k) => k === '5s'), ['5s', '5s']);
  const canto = new MemoriaVisual();
  const q = [...leque(['5S', '9H', 'KC']), { name: 'KC', score: 0.9, box: [0.4, 0.6, 0.04, 0.08] }]; // diagonal, embaixo
  rodar(canto, Array(8).fill(q));
  assert.deepEqual(canto.maoVista().filter((k) => k === 'Kc'), ['Kc']);
});

test('descartar esquece só aquela carta (e só uma cópia)', () => {
  const m = new MemoriaVisual();
  rodar(m, Array(8).fill(leque(['5S', '9H', '5S', '8C'])));
  m.esquecer('5s');
  assert.deepEqual(m.maoVista(), ['5s', '8c', '9h']);
  m.esquecer('9h');
  assert.deepEqual(m.maoVista(), ['5s', '8c']);
});

test('carta nova no lixo: registrada uma vez quando fica firme', () => {
  const m = new MemoriaVisual();
  rodar(m, Array(4).fill(leque(MAO)));
  const { ev } = rodar(m, Array(10).fill([mesa('QD')]));
  assert.deepEqual(ev.filter((e) => e.tipo === 'mesa_nova'), [{ tipo: 'mesa_nova', carta: 'Qd' }]);
});

test('olhar para o lixo de novo não registra a mesma carta outra vez; carta nova por cima sim', () => {
  const m = new MemoriaVisual();
  let { t } = rodar(m, Array(4).fill(leque(MAO)));
  const a = rodar(m, Array(8).fill([mesa('QD')]), t); t = a.t;
  const b = rodar(m, Array(5).fill([]), t); t = b.t; // olhou para outro lado 1 s
  const c = rodar(m, Array(8).fill([mesa('QD')]), t); t = c.t;
  const d = rodar(m, Array(8).fill([mesa('3C')]), t);
  const novas = [...a.ev, ...b.ev, ...c.ev, ...d.ev].filter((e) => e.tipo === 'mesa_nova').map((e) => e.carta);
  assert.deepEqual(novas, ['Qd', '3c']);
});

test('várias cartas abertas na mesa ao mesmo tempo (jogos baixados): nada é registrado como lixo', () => {
  const m = new MemoriaVisual();
  rodar(m, Array(4).fill(leque(MAO)));
  const { ev } = rodar(m, Array(10).fill([mesa('QD', 0.1), mesa('3C', 0.5), mesa('JH', 0.8)]));
  assert.equal(ev.filter((e) => e.tipo === 'mesa_nova').length, 0);
});

test('carta da mão vista solta e grande (perto do rosto) não vira lixo', () => {
  const m = new MemoriaVisual();
  rodar(m, Array(6).fill(leque(MAO)));
  const { ev } = rodar(m, Array(10).fill([{ name: 'KS', score: 0.9, box: [0.5, 0.3, 0.04, 0.08] }]));
  assert.equal(ev.filter((e) => e.tipo === 'mesa_nova').length, 0);
});

test('a sua carta descartada, pequena na mesa, vira lixo', () => {
  const m = new MemoriaVisual();
  rodar(m, Array(6).fill(leque(MAO)));
  const { ev } = rodar(m, Array(10).fill([...leque(MAO.filter((c) => c !== 'KS')), mesa('KS')]));
  assert.deepEqual(ev.filter((e) => e.tipo === 'mesa_nova').map((e) => e.carta), ['Ks']);
});

test('antes de ver a sua mão, nada é registrado como lixo (não dá para separar pelo tamanho)', () => {
  const m = new MemoriaVisual();
  const { ev } = rodar(m, Array(10).fill([mesa('QD')]));
  assert.equal(ev.filter((e) => e.tipo === 'mesa_nova').length, 0);
});

test('mão cheia: fica de fora a carta que não aparece mais no leque (leitura errada antiga)', () => {
  const m = new MemoriaVisual();
  rodar(m, Array(4).fill(leque(['QD', ...MAO.slice(0, 4)])));
  rodar(m, Array(40).fill(leque(MAO)));
  assert.ok(!m.maoVista(9).includes('Qd'));
  assert.equal(m.maoVista(9).length, 9);
});

test('guarda e restaura a mão vista', () => {
  const m = new MemoriaVisual();
  rodar(m, Array(5).fill(leque(MAO)));
  const n = new MemoriaVisual(); n.carregar(JSON.parse(JSON.stringify(m.paraSalvar())));
  assert.deepEqual(n.maoVista(9), m.maoVista(9));
});

// ---- leituras reais (modelo de cartas nos vídeos do usuário, 6 leituras por segundo) ----
const real = (tam) => JSON.parse(fs.readFileSync(new URL(`./fixtures/leituras-${tam}.json`, import.meta.url)));
const VERDADE_V2 = ['5s', '5s', '7s', '8c', '8h', '9h', 'Kc', 'Kh', 'Ks'];
function rodarReal(quadros) {
  const m = new MemoriaVisual(); const ev = []; let t = 0;
  for (const q of quadros) { t += 167; ev.push(...m.quadro(q.map(([name, score, box]) => ({ name, score, box })), t, 10).eventos); }
  return { m, ev, t };
}
const acertos = (vista, verdade) => { const r = [...verdade]; let n = 0; for (const k of vista) { const i = r.indexOf(k); if (i >= 0) { r.splice(i, 1); n++; } } return n; };

test('vídeo real (960 px): a mão sai com pelo menos 7 das 9 cartas e não some depois', () => {
  const { m, t } = rodarReal(real(960).video2);
  const antes = m.maoVista(9);
  assert.ok(acertos(antes, VERDADE_V2) >= 7, `mão vista: ${antes.join(' ')}`);
  for (let i = 0, tt = t; i < 120; i++) m.quadro([], tt += 167, 10);
  assert.deepEqual(m.maoVista(9), antes);
});

test('vídeo real (960 px): na mesa só aparecem cartas que estavam mesmo na cadeira (4♦ e A♠)', () => {
  const { ev } = rodarReal(real(960).video2);
  const mesa = ev.filter((e) => e.tipo === 'mesa_nova').map((e) => e.carta);
  assert.ok(mesa.includes('4d'), mesa.join(' '));
  assert.ok(mesa.every((k) => k === '4d' || k === 'As'), mesa.join(' '));
});

test('vídeo real: nenhuma carta da mão vira lixo no outro vídeo (só o leque, sem descarte)', () => {
  for (const tam of [640, 960]) {
    const { ev } = rodarReal(real(tam).video1_mao);
    assert.equal(ev.filter((e) => e.tipo === 'mesa_nova').length, 0, `${tam}px`);
  }
});

// ---- o núcleo decide o que a carta nova no lixo significa ----
test('lixo: a carta de cima foi pega e a de baixo reapareceu → compra do lixo, não descarte', () => {
  let e = estadoInicial({ jogadores: ['Você', 'Ana'], eu: 0, primeiro: 1 });
  e = aplicar(e, { tipo: 'lixo_inicial', carta: '3c' });
  e = aplicar(e, { tipo: 'compra_monte', jogador: 1, carta: null });
  e = aplicar(e, { tipo: 'descarte', jogador: 1, carta: 'Qd' });
  e = aplicar(e, { tipo: 'compra_monte', jogador: 0, carta: null });
  e = aplicar(e, { tipo: 'descarte', jogador: 0, carta: '9h' });
  // vez da Ana, fase de comprar: o 9♥ sumiu e o Q♦ (de baixo) aparece de novo
  const i = interpretarNovaNoLixo(e, 'Qd', 0.9);
  assert.deepEqual(i.eventos.map((x) => [x.tipo, x.jogador]), [['compra_lixo', 1]]);
});

test('lixo: a primeira carta vista antes de qualquer jogada é a carta inicial do lixo', () => {
  const e = estadoInicial({ jogadores: ['Você', 'Ana'], eu: 0, primeiro: 1 });
  assert.deepEqual(interpretarNovaNoLixo(e, '4d', 0.9).eventos.map((x) => x.tipo), ['lixo_inicial']);
});

// Partida de verdade gravada pelo Quest (85 s): a mão muda, cartas vão e vêm, ninguém deu a mão inteira de uma vez.
// No fim a mão é Q♥ A♥ 2♥ 3♥ 3♦ 8♥ 8♣ 9♦ 9♠.
const VERDADE_QUEST = ['2h', '3d', '3h', '8c', '8h', '9d', '9s', 'Ah', 'Qh'];
test('partida real no Quest: no fim, a mão guardada tem pelo menos 8 das 9 cartas certas', () => {
  const quadros = real(960).quest_partida;
  const m = new MemoriaVisual(); let t = 0;
  for (const q of quadros) { t += 167; m.quadro(q.map(([name, score, box]) => ({ name, score, box })), t, 9); }
  const vista = m.maoVista(9); const resto = [...VERDADE_QUEST];
  const certas = vista.filter((k) => { const i = resto.indexOf(k); if (i < 0) return false; resto.splice(i, 1); return true; }).length;
  assert.ok(certas >= 8, `${certas}/9: ${vista.join(' ')}`);
});

test('partida real no Quest: mexer na mão (carta de baixo, mão arrumando) não vira carta no lixo', () => {
  const { ev } = rodarReal(real(960).quest_partida);
  assert.deepEqual(ev.filter((e) => e.tipo === 'mesa_nova').map((e) => e.carta), []);
});

test('mesma carta lida ora ♥ ora ♦ conta uma vez só; duas de verdade (vistas juntas) contam as duas', () => {
  const um = new MemoriaVisual();
  const base = ['Q', 'A', '2'].map((r, i) => ({ name: r + 'H', score: 0.9, box: [0.1 + i * 0.05, 0.2, 0.04, 0.07] }));
  const q = (n) => [...base, { name: n, score: 0.9, box: [0.25, 0.2, 0.04, 0.07] }];
  rodar(um, [...Array(8).fill(q('3H')), ...Array(4).fill(q('3D'))].map((x) => x.map((d) => ({ ...d }))), 0, 9);
  assert.deepEqual(um.maoVista(9).filter((k) => k[0] === '3'), ['3h']);
  const dois = new MemoriaVisual();
  const ambos = [...base, { name: '3H', score: 0.9, box: [0.25, 0.2, 0.04, 0.07] }, { name: '3D', score: 0.9, box: [0.3, 0.2, 0.04, 0.07] }];
  rodar(dois, Array(8).fill(ambos), 0, 9);
  assert.deepEqual(dois.maoVista(9).filter((k) => k[0] === '3'), ['3d', '3h']);
});
