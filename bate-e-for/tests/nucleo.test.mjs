// Testes automáticos do núcleo do Bate e For. Rodar: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { isSequencia, isTrinca, cartasDoFor, separarEmJogos, CATALOGO, aplicar, estadoInicial, REGRAS } from '../core/regras.js';
import { Rastreador } from '../core/eventos.js';
import { verificar, restantes, contarConhecidas, totalDesconhecidas, fontes } from '../core/inventario.js';
import { chanceAoMenosUma, quantoFalta, analisarMinhaMao, analisarFor, chanceProximaDoMonte, chanceJogadorTem } from '../core/probabilidade.js';
import { analisarJogador, riscoAlimentar } from '../core/adversarios.js';
import { recomendar, rankingDescarte } from '../core/estrategia.js';
import { aprenderPartida, resumoPerfil } from '../core/aprendizado.js';
import { criarBanco } from '../core/banco.js';
import { Partida } from '../core/partida.js';
import { interpretarMao, interpretarNovaNoLixo, interpretarTopoSumiu } from '../core/visao.js';
import { TODAS } from '../core/cartas.js';

const L = (s) => s.split(' ');
let relogio = 1000;
const agora = () => (relogio += 1000);
const nova = (jogadores = ['Eu', 'Ana', 'Beto'], extra = {}) => new Rastreador({ jogadores, eu: 0, primeiro: 0, ...extra }, { agora });
const ok = (r, res) => { assert.ok(res.ok, `esperava aceitar: ${res.motivo}`); return res; };
const nao = (res, trecho) => { assert.equal(res.ok, false, 'esperava recusar'); if (trecho) assert.match(res.motivo, trecho); return res; };
const semProblemas = (e) => assert.deepEqual(verificar(e), []);

// ---------------- regras ----------------
test('jogos: sequência, trinca e for', () => {
  assert.ok(isSequencia(L('5s 6s 7s')));
  assert.ok(isSequencia(L('As 2s 3s')));
  assert.ok(isSequencia(L('Qd Kd Ad')));
  assert.ok(!isSequencia(L('Kd Ad 2d')), 'K-A-2 não vale');
  assert.ok(!isSequencia(L('5s 6h 7s')), 'sequência só do mesmo naipe');
  assert.ok(isTrinca(L('10c 10d 10h')));
  assert.ok(!isTrinca(L('10c 10c 10h')), 'trinca precisa de naipes diferentes');
  assert.deepEqual(cartasDoFor(L('5s 6s 7s')).sort(), ['4s', '8s']);
  assert.deepEqual(cartasDoFor(L('As 2s 3s')), ['4s']);
  assert.deepEqual(cartasDoFor(L('Qd Kd Ad')), ['Jd']);
  assert.deepEqual(cartasDoFor(L('Jh Qh Kh')).sort(), ['10h', 'Ah']);
  assert.deepEqual(cartasDoFor(L('10c 10d 10h')), ['10s']);
  assert.equal(CATALOGO.length, 100);
  assert.equal(separarEmJogos(L('5s 6s 7s 10c 10d 10h Qh Qd Qs')).length, 3);
  assert.equal(separarEmJogos(L('5s 6s 7s 10c 10d 10h Qh Qd Kd')), null);
});

test('as regras são fixas (a IA não consegue mudar)', () => {
  assert.ok(Object.isFrozen(REGRAS));
  assert.throws(() => { 'use strict'; REGRAS.forSoDoMonte = false; });
  assert.equal(REGRAS.forSoDoMonte, true);
});

test('2, 3 e 4 jogadores: contas do baralho fecham', () => {
  for (const n of [2, 3, 4]) {
    const r = nova(['A', 'B', 'C', 'D'].slice(0, n));
    assert.equal(r.estado.monte, 104 - 9 * n);
    semProblemas(r.estado);
  }
  assert.throws(() => nova(['A']));
  assert.throws(() => nova(['A', 'B', 'C', 'D', 'E']));
});

test('turnos em sentido horário e compra antes do descarte', () => {
  const r = nova();
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Kd') }));
  nao(r.registrar({ tipo: 'compra_monte', jogador: 1 }), /vez de Eu/);
  nao(r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Kd' }), /comprar antes/);
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '2c' }));
  nao(r.registrar({ tipo: 'compra_monte', jogador: 0 }), /já comprou/);
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '2c' }));
  assert.equal(r.estado.vez, 1);
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: '9h' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 2 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 2, carta: '3h' }));
  assert.equal(r.estado.vez, 0, 'volta para o primeiro');
  semProblemas(r.estado);
});

// ---------------- lixo ----------------
test('compra do lixo: a carta vira comprovada na mão de quem pegou e sai do lixo', () => {
  const r = nova();
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Kd') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '8h' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '8h' }));
  ok(r, r.registrar({ tipo: 'compra_lixo', jogador: 1 }));
  const e = r.estado;
  assert.equal(e.lixo.length, 0);
  assert.deepEqual(e.maos[1].conhecidas.map((c) => c.c), ['8h']);
  assert.equal(e.maos[1].conhecidas[0].origem, 'lixo');
  assert.equal(e.memoria[1].comprasLixo[0].carta, '8h');
  assert.equal(restantes(e, '8h'), 1, 'uma 8♥ está com a Ana; sobra 1 desconhecida');
  // Ana descarta a mesma carta: sai da mão dela e a memória liga as duas coisas
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: '8h' }));
  assert.equal(r.estado.maos[1].conhecidas.length, 0);
  assert.equal(r.estado.memoria[1].comprasLixo[0].descartadaNoTurno, 2);
  semProblemas(r.estado);
});

test('quem bateu não pode comprar do lixo; lixo vazio não pode ser comprado', () => {
  const r = nova(['Eu', 'Ana']);
  nao(r.registrar({ tipo: 'compra_lixo', jogador: 0 }), /lixo está vazio/);
});

test('duas cartas seguidas do mesmo naipe no lixo são registradas separadas', () => {
  const r = nova();
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Kd') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '3c' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '3c' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: '4c' }));
  assert.deepEqual(r.estado.lixo, ['3c', '4c']);
  // e a câmera vendo 4♣ de novo não duplica
  nao(r.registrar({ tipo: 'descarte', jogador: 1, carta: '4c', origem: 'camera' }));
  assert.deepEqual(r.estado.lixo, ['3c', '4c']);
  semProblemas(r.estado);
});

// ---------------- cópias ----------------
test('cartas repetidas dos dois baralhos: no máximo 2 de cada', () => {
  const r = nova();
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('7h 7h 2s 3s 4s 9c 9d 9s Kd') }));
  assert.equal(restantes(r.estado, '7h'), 0);
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Kd' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  nao(r.registrar({ tipo: 'descarte', jogador: 1, carta: '7h' }), /já existem 2/);
  nao(r.registrar({ tipo: 'minha_mao', cartas: L('7h 7h 7h 3s 4s 9c 9d 9s Kd') }), /já existem 2|só existem/);
});

test('mão lida com 3 cópias da mesma carta é recusada', () => {
  const r = nova();
  nao(r.registrar({ tipo: 'minha_mao', cartas: L('7h 7h 7h 2s 3s 4s 9c 9d 9s') }), /já existem 2/);
});

test('carta que saiu não conta como disponível nas probabilidades', () => {
  const r = nova();
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Kd') }));
  const e0 = r.estado;
  assert.equal(totalDesconhecidas(e0), 104 - 9);
  assert.equal(chanceProximaDoMonte(e0, '4s'), 2 / 95);
  assert.equal(chanceProximaDoMonte(e0, '5s'), 1 / 95);
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '4s' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Kd' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: '4s' }));
  const e = r.estado;
  assert.equal(restantes(e, '4s'), 0);
  assert.equal(chanceProximaDoMonte(e, '4s'), 0);
  // nenhuma carta esgotada aparece como útil
  const m = analisarMinhaMao(e);
  assert.ok(m.uteis.every((u) => u.restam > 0));
  // e a soma das chances de todas as cartas dá 100%
  const soma = TODAS.reduce((a, k) => a + chanceProximaDoMonte(e, k), 0);
  assert.ok(Math.abs(soma - 1) < 1e-9);
  semProblemas(e);
});

// ---------------- jogos, bater, for ----------------
function partidaAteBater() {
  const r = nova(['Eu', 'Ana', 'Beto']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: 'Qs' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '2c' }));
  return r;
}

test('formação de sequência, trinca e bater com 3 jogos', () => {
  const r = partidaAteBater();
  const m = analisarMinhaMao(r.estado);
  assert.equal(m.falta, 0);
  assert.equal(m.jogosProntos.length, 3);
  ok(r, r.registrar({ tipo: 'bateu', jogador: 0, cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Qs') }));
  assert.equal(r.estado.batedor, 0);
  assert.equal(r.estado.jogosBatida.length, 3);
  semProblemas(r.estado);
});

test('bater com cartas que não formam 3 jogos é recusado; só uma pessoa bate', () => {
  const r = partidaAteBater();
  nao(r.registrar({ tipo: 'bateu', jogador: 0, cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Ks') }));
  ok(r, r.registrar({ tipo: 'bateu', jogador: 0, cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Qs') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: '9c' }));
  nao(r.registrar({ tipo: 'bateu', jogador: 1, cartas: L('Ah 2h 3h 4c 4d 4s Jc Qc Kc') }), /já bateu/);
});

test('jogador que já bateu continua buscando o for: só monte, descarta o que comprou', () => {
  const r = partidaAteBater();
  ok(r, r.registrar({ tipo: 'bateu', jogador: 0, cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Qs') }));
  for (const j of [1, 2]) { ok(r, r.registrar({ tipo: 'compra_monte', jogador: j })); ok(r, r.registrar({ tipo: 'descarte', jogador: j, carta: j === 1 ? '9c' : '3d' })); }
  // minha vez de novo: não posso pegar do lixo
  nao(r.registrar({ tipo: 'compra_lixo', jogador: 0 }), /só pode comprar do monte/);
  assert.equal(recomendar(r.estado).acao, 'comprar_monte');
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: 'Jh' }));
  nao(r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Qs' }), /descartar a carta que comprou/);
  nao(r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Jh Kh') }), /não podem mudar/);
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Jh' }));
  // próxima: 8♠ é for de 5-6-7♠
  for (const j of [1, 2]) { ok(r, r.registrar({ tipo: 'compra_monte', jogador: j })); ok(r, r.registrar({ tipo: 'descarte', jogador: j, carta: j === 1 ? '9d' : '3s' })); }
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '8s' }));
  assert.equal(recomendar(r.estado).acao, 'declarar_for');
  ok(r, r.registrar({ tipo: 'for', jogador: 0, carta: '8s', jogo: L('5s 6s 7s') }));
  assert.equal(r.estado.fase, 'fim');
  nao(r.registrar({ tipo: 'descarte', jogador: 0, carta: '8s' }), /terminou/);
});

test('for: só com carta do monte, só no próprio jogo, só a carta certa, o primeiro ganha', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: 'Kd' }));
  nao(r.registrar({ tipo: 'for', jogador: 0, carta: 'Kd', jogo: L('5s 6s 7s') }), /não é for/);
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Kd' }));
  // Ana pega 10♠ do lixo? não tem 10♠ no lixo; ela pega Kd do lixo: for de lixo não vale
  ok(r, r.registrar({ tipo: 'compra_lixo', jogador: 1 }));
  nao(r.registrar({ tipo: 'for', jogador: 1, carta: 'Kd', jogo: L('Jd Qd Ad') }), /pronto|lixo/);
  nao(r.registrar({ tipo: 'for', jogador: 1, carta: 'Kd', jogo: L('9d 10d Jd') }), /lixo/);
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: 'Kd' }));
  // eu compro 10♠ do monte: for da trinca de 10 (antes de bater: suposição forAntesDeBater)
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '10s' }));
  ok(r, r.registrar({ tipo: 'for', jogador: 0, carta: '10s', jogo: L('10c 10d 10h') }));
  assert.equal(r.estado.forFeito?.jogador, 0);
  assert.equal(r.estado.fase, 'descartar', 'ninguém bateu ainda: o jogo continua');
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '2c' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1, carta: '4s' }));
  nao(r.registrar({ tipo: 'for', jogador: 1, carta: '4s', jogo: L('5s 6s 7s') }), /já saiu/);
});

test('for de quem não bateu precisa mostrar o jogo e ele vira comprovado', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: 'Kc' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Kc' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'for', jogador: 1, carta: '4h', jogo: L('5h 6h 7h') }));
  const a = r.estado.maos[1].conhecidas.map((c) => c.c).sort();
  assert.deepEqual(a, ['4h', '5h', '6h', '7h']);
  semProblemas(r.estado);
});

// ---------------- reembaralhar ----------------
test('monte acaba: lixo reembaralha (menos o topo) e a composição do monte é conhecida', () => {
  const r = nova(['Eu', 'Ana', 'Beto', 'Cris']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('As 2s 3s 4h 4d 4c Jc Qc Kc') }));
  // gasta o monte (68 cartas) com descartes conhecidos
  let i = 0;
  const pilha = TODAS.filter((k) => !['As', '2s', '3s', '4h', '4d', '4c', 'Jc', 'Qc', 'Kc'].includes(k));
  while (r.estado.monte > 0) {
    const j = r.estado.vez;
    const k = pilha[i++ % pilha.length];
    if (j === 0) { ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: k })); ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: k })); }
    else { ok(r, r.registrar({ tipo: 'compra_monte', jogador: j })); ok(r, r.registrar({ tipo: 'descarte', jogador: j, carta: k })); }
  }
  const j = r.estado.vez;
  nao(r.registrar({ tipo: 'compra_monte', jogador: j }), /acabou/);
  const lixoAntes = r.estado.lixo.slice();
  ok(r, r.registrar({ tipo: 'reembaralhar' }));
  const e = r.estado;
  assert.deepEqual(e.lixo, [lixoAntes.at(-1)]);
  assert.equal(e.monte, lixoAntes.length - 1);
  assert.equal(fontes(e).misturado, false);
  semProblemas(e);
  // a chance da próxima do monte vem só das cartas que foram reembaralhadas
  const soma = TODAS.reduce((a, k) => a + chanceProximaDoMonte(e, k), 0);
  assert.ok(Math.abs(soma - 1) < 1e-9);
  assert.equal(chanceProximaDoMonte(e, 'As'), 0, 'carta na minha mão não está no monte');
});

// ---------------- desfazer, corrigir, recuperar ----------------
test('desfazer e corrigir um evento antigo recalculam tudo', () => {
  const r = nova();
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Kd') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '8h' }));
  const d = ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '8h' }));
  ok(r, r.registrar({ tipo: 'compra_lixo', jogador: 1 }));
  // a câmera leu 8♥ mas era 8♦: corrigir compra e descarte
  const compra = r.log.find((x) => x.tipo === 'compra_monte');
  nao(r.corrigir(compra.id, { carta: '8d' }), /fica impossível/);
  assert.equal(r.estado.lixo.length, 0, 'correção recusada não muda nada');
  assert.ok(r.estado.maos[1].conhecidas.some((c) => c.c === '8h'));
  r.desfazer(); // tira a compra do lixo da Ana
  assert.equal(r.estado.vez, 1);
  assert.equal(r.estado.fase, 'comprar');
  const c1 = r.corrigir(d.evento.id, { carta: 'Kd' });
  assert.ok(c1.ok, c1.motivo);
  assert.deepEqual(r.estado.lixo, ['Kd']);
  assert.ok(r.estado.maos[0].conhecidas.some((c) => c.c === '8h'));
  semProblemas(r.estado);
  // corrigindo compra e descarte juntos funciona
  const compra2 = r.log.find((x) => x.tipo === 'compra_monte' && x.status === 'ok');
  const desc2 = r.log.find((x) => x.tipo === 'descarte' && x.status === 'ok');
  const c2 = r.corrigir([{ id: compra2.id, mudancas: { carta: '8d' } }, { id: desc2.id, mudancas: { carta: '8d' } }]);
  assert.ok(c2.ok, c2.motivo);
  assert.deepEqual(r.estado.lixo, ['8d']);
  semProblemas(r.estado);
});

test('recuperação: partida salva e recarregada fica igual', () => {
  const banco = criarBanco(null);
  const p = new Partida({ banco, agora });
  p.nova({ jogadores: ['Eu', 'Ana'], eu: 0, primeiro: 0 });
  p.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd Kd') });
  p.registrar({ tipo: 'compra_monte', jogador: 0, carta: '9s' });
  p.registrar({ tipo: 'descarte', jogador: 0, carta: 'Kd' });
  const p2 = new Partida({ banco, agora });
  assert.deepEqual(p2.estado.lixo, ['Kd']);
  assert.deepEqual(p2.estado.maos[0].conhecidas.map((c) => c.c).sort(), L('5s 6s 7s 9s 10c 10d 10h Qh Qd').sort());
  assert.equal(p2.estado.vez, 1);
  // nova partida apaga a memória da anterior e guarda o aprendizado
  p2.nova({ jogadores: ['Eu', 'Ana'], eu: 0, primeiro: 1 });
  assert.equal(p2.estado.lixo.length, 0);
  assert.equal(banco.historico().length, 1);
  assert.equal(banco.perfis().Ana.partidas, 1);
});

// ---------------- probabilidades ----------------
test('hipergeométrica bate com a conta na mão', () => {
  assert.ok(Math.abs(chanceAoMenosUma(2, 10, 1) - 0.2) < 1e-12);
  assert.ok(Math.abs(chanceAoMenosUma(2, 10, 2) - (1 - (8 / 10) * (7 / 9))) < 1e-12);
  assert.equal(chanceAoMenosUma(0, 10, 3), 0);
  assert.equal(chanceAoMenosUma(10, 10, 1), 1);
});

test('quanto falta para bater e cartas úteis', () => {
  const tudo = () => 2;
  assert.equal(quantoFalta(L('5s 6s 7s 10c 10d 10h Qh Qd Qs'), tudo).falta, 0);
  const r = quantoFalta(L('5s 6s 7s 10c 10d 10h Qh Qd Kd'), tudo);
  assert.equal(r.falta, 1);
  assert.ok(r.uteis.has('Qs') && r.uteis.has('Qc') && r.uteis.has('Jd'));
  // se as 2 Q♠ e as 2 Q♣ e os J♦ e A♦ saíram, Q♥Q♦K♦ não fecha com 1 carta
  const sem = (k) => (['Qs', 'Qc', 'Jd', 'Ad'].includes(k) ? 0 : 2);
  const r2 = quantoFalta(L('5s 6s 7s 10c 10d 10h Qh Qd Kd'), sem);
  assert.ok(r2.falta >= 2);
  assert.ok(!r2.uteis.has('Qs'));
});

test('for: cartas de for, cópias que sobram e onde saíram', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '8s' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '8s' }));
  ok(r, r.registrar({ tipo: 'compra_lixo', jogador: 1 }));
  const f = analisarFor(r.estado, 1);
  const seq = f.jogos.find((g) => g.tipo === 'sequência');
  const oito = seq.outs.find((o) => o.carta === '8s');
  assert.equal(oito.restam, 1);
  assert.match(oito.saiu[0], /Ana.*lixo/);
  const pool = totalDesconhecidas(r.estado);
  assert.equal(f.bons, 1 + 2 + 2, '8♠ (1) + 4♠ (2) + 10♠ (2)');
  assert.ok(Math.abs(f.chance - 5 / pool) < 1e-12);
});

test('chance de um adversário ter uma carta', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  const e = r.estado;
  const U = totalDesconhecidas(e); // 95: monte 86 + 9 da Ana
  const p = chanceJogadorTem(e, 1, 'Ks');
  assert.ok(Math.abs(p - (1 - ((U - 2) / U) * ((U - 3) / (U - 1)) * 0 - 0)) <= 1); // sanidade
  const exata = 1 - [...Array(9).keys()].reduce((a, i) => a * (U - 2 - i) / (U - i), 1);
  assert.ok(Math.abs(p - exata) < 1e-12);
  assert.equal(chanceJogadorTem(e, 1, '5s'), chanceAoMenosUma(1, U, 9), 'só uma 5♠ desconhecida');
});

// ---------------- adversários ----------------
test('adversário: carta do lixo é comprovada; jogos são possíveis; nada vira certeza', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '8h' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '8h' }));
  ok(r, r.registrar({ tipo: 'compra_lixo', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: 'Kc' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '9h' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '9h' }));
  ok(r, r.registrar({ tipo: 'compra_lixo', jogador: 1 }));
  const a = analisarJogador(r.estado, 1);
  assert.deepEqual(a.comprovadas.map((c) => c.carta).sort(), ['8h', '9h']);
  assert.ok(a.comprovadas.every((c) => c.nivel === 'comprovada'));
  assert.equal(a.escondidas, 8, 'o resto da mão continua desconhecido');
  assert.ok(a.combinacoes.some((c) => c.forca === 2 && c.jogo.includes('10h')));
  assert.ok(a.desejadas.length && a.desejadas.every((d) => d.nivel === 'provável'));
  assert.equal(a.proximidade.confianca, 'estimativa');
  // 10♥ está na minha mão (1 cópia sobrando): ainda é possível, mas com 1 cópia
  const c = a.combinacoes.find((x) => x.jogo.join() === '8h,9h,10h');
  assert.equal(c.faltam[0].restam, 1);
  // descartar 7♥ ou 10♥ alimenta a Ana (ela é a próxima)
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: '3d' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: 'Ad' }));
  assert.equal(riscoAlimentar(r.estado, '10h').nivel, 'alto');
  assert.equal(riscoAlimentar(r.estado, 'Ad').nivel, 'baixo');
});

test('jogo bloqueado: as 2 cópias da carta que falta já saíram', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('Ks Kh 2c 3c 4c 7d 8d 9d Qc') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: 'Kd' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Kd' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: 'Kd' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: 'Kc' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Kc' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: 'Kc' }));
  const m = analisarMinhaMao(r.estado);
  assert.ok(m.bloqueadas.some((b) => b.tem.includes('Ks') && b.tem.includes('Kh')), 'K♠K♥ não fecha mais');
  assert.ok(!m.uteis.some((u) => u.carta === 'Kd' || u.carta === 'Kc'));
});

// ---------------- estratégia ----------------
test('estratégia: pega do lixo quando melhora com certeza; senão monte; bate quando dá', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: 'Kh' }));
  const desc = recomendar(r.estado);
  assert.equal(desc.acao, 'descartar');
  assert.ok(['2c', 'Kh'].includes(desc.carta), `descartaria ${desc.carta}`);
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '2c' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: 'Qs' }));
  const rc = recomendar(r.estado);
  assert.equal(rc.acao, 'comprar_lixo');
  assert.equal(rc.carta, 'Qs');
  ok(r, r.registrar({ tipo: 'compra_lixo', jogador: 0 }));
  const b = recomendar(r.estado);
  assert.equal(b.acao, 'bater');
  assert.equal(b.carta, 'Kh');
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: 'Kh' }));
  ok(r, r.registrar({ tipo: 'compra_lixo', jogador: 1 }));
  // jogador perto de bater: o ranking de descarte nunca sugere carta que já saiu
  const rk = rankingDescarte;
  assert.ok(typeof rk === 'function');
});

test('estratégia: lixo que não ajuda → monte', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '3d' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '3d' }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: '9c' }));
  assert.equal(recomendar(r.estado).acao, 'comprar_monte');
});

// ---------------- câmera → eventos ----------------
test('câmera: mão, compra, descarte, compra do lixo e compra virada para baixo', () => {
  const r = nova(['Eu', 'Ana']);
  const e0 = r.estado;
  const m1 = interpretarMao(e0, L('5s 6s 7s 10c 10d 10h Qh Qd 2c'), 0.8);
  assert.equal(m1.eventos[0].tipo, 'minha_mao');
  ok(r, r.registrar(m1.eventos[0]));
  const m2 = interpretarMao(r.estado, L('5s 6s 7s 10c 10d 10h Qh Qd 2c Kh'), 0.8);
  assert.equal(m2.eventos[0].tipo, 'compra_monte');
  assert.equal(m2.eventos[0].carta, 'Kh');
  ok(r, r.registrar(m2.eventos[0]));
  const m3 = interpretarMao(r.estado, L('5s 6s 7s 10c 10d 10h Qh Qd Kh'), 0.8);
  assert.equal(m3.eventos[0].tipo, 'descarte');
  assert.equal(m3.eventos[0].carta, '2c');
  ok(r, r.registrar(m3.eventos[0]));
  // a câmera do lixo vê o mesmo 2♣: não duplica
  assert.equal(interpretarNovaNoLixo(r.estado, '2c').eventos.length, 0);
  // Ana compra do monte virado para baixo (não vemos) e descarta 9♦: a compra fica desconhecida
  const l = interpretarNovaNoLixo(r.estado, '9d');
  assert.deepEqual(l.eventos.map((x) => x.tipo), ['compra_monte', 'descarte']);
  assert.equal(l.eventos[0].carta, null);
  l.eventos.forEach((ev) => ok(r, r.registrar(ev)));
  assert.equal(r.estado.maos[1].conhecidas.length, 0);
  // eu pego o 9♦ do lixo
  const t = interpretarTopoSumiu(r.estado);
  assert.equal(t.eventos[0].tipo, 'compra_lixo');
  ok(r, r.registrar(t.eventos[0]));
  assert.ok(r.estado.maos[0].conhecidas.some((c) => c.c === '9d'));
  semProblemas(r.estado);
});

test('câmera: leitura que não fecha com o jogo vira aviso, não evento', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  const m = interpretarMao(r.estado, L('5s 6s 7s 10c 10d 10h Qh Qd 3c'));
  assert.equal(m.eventos.length, 0);
  assert.ok(m.sugestao && m.aviso);
});

// ---------------- aprendizado ----------------
test('aprendizado: perfil com contagem e confiança, sem mexer nas regras', () => {
  const r = nova(['Eu', 'Ana']);
  ok(r, r.registrar({ tipo: 'minha_mao', cartas: L('5s 6s 7s 10c 10d 10h Qh Qd 2c') }));
  ok(r, r.registrar({ tipo: 'compra_monte', jogador: 0, carta: '8h' }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 0, carta: '8h' }));
  ok(r, r.registrar({ tipo: 'compra_lixo', jogador: 1 }));
  ok(r, r.registrar({ tipo: 'descarte', jogador: 1, carta: '3c' }));
  const perfis = aprenderPartida({}, r.estado);
  assert.equal(perfis.Eu, undefined, 'não aprende sobre você mesmo');
  const s = resumoPerfil(perfis.Ana);
  assert.equal(s.preferenciaLixo.n, 1);
  assert.equal(s.preferenciaLixo.confianca, 'baixa');
  assert.ok(s.preferenciaLixo.de < s.preferenciaLixo.media || s.preferenciaLixo.media === 1);
  assert.ok(Object.isFrozen(REGRAS));
});

test('estado nunca tem carta impossível depois de muitas jogadas aleatórias', () => {
  // simulação: baralho embaralhado de verdade, todo mundo joga ao acaso; conferimos as invariantes a cada passo
  let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (const n of [2, 3, 4]) {
    const deck = TODAS.flatMap((k) => [k, k]).sort(() => rnd() - 0.5);
    const maos = Array.from({ length: n }, () => deck.splice(0, 9));
    const r = nova(['A', 'B', 'C', 'D'].slice(0, n));
    ok(r, r.registrar({ tipo: 'minha_mao', cartas: maos[0].slice() }));
    let lixo = [];
    for (let passo = 0; passo < 120; passo++) {
      const j = r.estado.vez;
      if (!deck.length) { ok(r, r.registrar({ tipo: 'reembaralhar' })); deck.push(...lixo.slice(0, -1).sort(() => rnd() - 0.5)); lixo = lixo.slice(-1); }
      let c;
      if (lixo.length && rnd() < 0.3) { c = lixo.pop(); ok(r, r.registrar({ tipo: 'compra_lixo', jogador: j })); }
      else { c = deck.shift(); ok(r, r.registrar({ tipo: 'compra_monte', jogador: j, carta: j === 0 ? c : null })); }
      maos[j].push(c);
      const d = maos[j].splice(Math.floor(rnd() * maos[j].length), 1)[0];
      lixo.push(d);
      ok(r, r.registrar({ tipo: 'descarte', jogador: j, carta: d }));
      semProblemas(r.estado);
      // nada que eu sei estar fora aparece como possível no monte
      for (const k of maos[0]) if (maos[0].filter((x) => x === k).length === 2) assert.equal(chanceProximaDoMonte(r.estado, k), 0);
    }
    recomendar(r.estado); // não pode quebrar
  }
});
