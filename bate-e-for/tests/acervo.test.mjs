// Testes da memória de longo prazo (acervo). Rodar: node --test tests/
// Roda com o motor em memória e, se a variável FAKE_IDB apontar para o pacote fake-indexeddb, também com IndexedDB.
import test from 'node:test';
import assert from 'node:assert/strict';
import { armazemMemoria, armazemIDB, confere, selar } from '../core/acervo/armazem.js';
import { Acervo, compactarLog, expandirLog, normalizarLog } from '../core/acervo/acervo.js';
import { Partida } from '../core/partida.js';
import { criarBanco } from '../core/banco.js';
import { TODAS } from '../core/cartas.js';
import { REGRAS } from '../core/regras.js';

const motores = [['memória', () => armazemMemoria()]];
if (process.env.FAKE_IDB) {
  const { IDBFactory, IDBKeyRange } = await import(process.env.FAKE_IDB);
  globalThis.IDBKeyRange = IDBKeyRange;
  let n = 0;
  motores.push(['IndexedDB', () => armazemIDB(`teste-${n++}`, new IDBFactory())]);
}

let relogio = Date.UTC(2026, 0, 1);
const agora = () => (relogio += 60000);

// Joga uma partida "de verdade" (baralho embaralhado) pela Partida, com cada adversário pegando do lixo com a chance pLixo.
function jogar(p, { nomes, pLixo = {}, passos = 30, seed = 1, baixou = null }) {
  let s = seed; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  p.nova({ jogadores: nomes, eu: 0, primeiro: 0 });
  const deck = TODAS.flatMap((k) => [k, k]).sort(() => rnd() - 0.5);
  const maos = nomes.map(() => deck.splice(0, 9));
  const ok = (ev) => { const r = p.registrar(ev); if (!r.ok) throw new Error(`${ev.tipo}: ${r.motivo}`); };
  ok({ tipo: 'minha_mao', cartas: maos[0].slice() });
  const lixo = [];
  if (baixou) { const [j, cartas] = baixou; maos[j].splice(0, 3, ...cartas); ok({ tipo: 'baixou', jogador: j, cartas }); }
  for (let i = 0; i < passos; i++) {
    const j = p.estado.vez;
    const chance = j === 0 ? 0.2 : pLixo[nomes[j]] ?? 0.3;
    let c;
    if (lixo.length && rnd() < chance) { c = lixo.pop(); ok({ tipo: 'compra_lixo', jogador: j }); }
    else { c = deck.shift(); ok({ tipo: 'compra_monte', jogador: j, carta: j === 0 ? c : null }); }
    maos[j].push(c);
    const fixos = baixou && baixou[0] === j ? 3 : 0; // não descarta o jogo baixado
    const d = maos[j].splice(fixos + Math.floor(rnd() * (maos[j].length - fixos)), 1)[0];
    lixo.push(d);
    ok({ tipo: 'descarte', jogador: j, carta: d });
  }
}
async function novoAcervo(criar) { const ac = new Acervo(criar(), { agora }); await ac.iniciar(); return ac; }
const fechar = async (p) => { p.guardarParaArquivar(); p.r = null; await p.processarPendentes(); };

for (const [nomeMotor, criar] of motores) {
  test(`[${nomeMotor}] partidas independentes, histórico sem limite e índice por jogador`, async () => {
    const ac = await novoAcervo(criar);
    await ac.cadastrar('Ana'); await ac.cadastrar('Beto');
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    for (let i = 0; i < 12; i++) jogar(p, { nomes: ['Você', i % 2 ? 'Ana' : 'Beto', 'Jogador 3'], seed: i + 1, passos: 12 });
    await fechar(p);
    const st = await ac.estatisticas();
    assert.equal(st.contagem.indice, 12);
    assert.equal((await ac.listarPartidas({ jogador: 'Ana' })).length, 6);
    assert.equal((await ac.listarPartidas({ jogador: 'Beto', limite: 3 })).length, 3);
    const lista = await ac.listarPartidas();
    assert.ok(lista[0].fim > lista.at(-1).fim, 'mais recente primeiro');
    // uma partida não apaga o aprendizado de outra
    const ana = await ac.a.pegar('jogadores', 'Ana');
    assert.equal(ana.perfil.partidas, 6);
    assert.equal(await ac.a.pegar('jogadores', 'Jogador 3'), null, 'jogador não cadastrado não ganha perfil');
  });

  test(`[${nomeMotor}] arquivar e aprender a mesma partida 2 vezes não conta em dobro`, async () => {
    const ac = await novoAcervo(criar);
    await ac.cadastrar('Ana');
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    jogar(p, { nomes: ['Você', 'Ana'], seed: 3 });
    const snap = { config: p.r.config, log: p.r.log, decisoes: p.decisoes };
    const id1 = await ac.arquivar(snap); const id2 = await ac.arquivar(snap);
    assert.equal(id1, id2);
    await ac.aprender(id1); const r2 = await ac.aprender(id1);
    assert.ok(r2.jaAprendida);
    assert.equal((await ac.a.pegar('jogadores', 'Ana')).perfil.partidas, 1);
  });

  test(`[${nomeMotor}] hipótese não vira padrão sem evidência; mudança forte vira padrão estatístico`, async () => {
    const ac = await novoAcervo(criar);
    await ac.cadastrar('Ana');
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    // 2 partidas: pouca coisa → nada é "padrão"
    for (let i = 0; i < 2; i++) jogar(p, { nomes: ['Você', 'Ana'], pLixo: { Ana: 0.1 }, seed: 50 + i });
    await fechar(p);
    let k = await ac.listarConhecimento({ sobre: 'Ana' });
    assert.ok(k.every((x) => x.tipo !== 'padrao'), 'com poucas partidas nada é padrão');
    assert.ok(k.every((x) => x.tipo !== 'fato' && x.tipo !== 'validado'));
    // muitas partidas quase sem lixo, depois várias pegando muito do lixo
    for (let i = 0; i < 18; i++) jogar(p, { nomes: ['Você', 'Ana'], pLixo: { Ana: 0.05 }, seed: 100 + i, passos: 40 });
    for (let i = 0; i < 10; i++) jogar(p, { nomes: ['Você', 'Ana'], pLixo: { Ana: 0.9 }, seed: 300 + i, passos: 40 });
    await fechar(p);
    k = await ac.listarConhecimento({ sobre: 'Ana' });
    const mud = k.find((x) => x.id === 'mudanca-lixo:Ana');
    assert.equal(mud.tipo, 'padrao', mud.texto);
    assert.equal(mud.classe, 'padrão estatístico');
    assert.ok(mud.observacoes > 100 && mud.origem && mud.confianca);
    const ctx = await ac.contexto(['Ana']);
    assert.ok(ctx.perfis.Ana.recenteLixo > ctx.perfis.Ana.preferenciaLixo.media, 'média recente acompanha a mudança');
  });

  test(`[${nomeMotor}] conhecimento validado só vem das regras; aprendizado não consegue criar`, async () => {
    const ac = await novoAcervo(criar);
    const v = await ac.listarConhecimento({ tipo: 'validado' });
    assert.ok(v.length >= 6 && v.every((x) => x.classe === 'conhecimento validado'));
    const sup = (await ac.listarConhecimento({ sobre: 'regras' })).filter((x) => x.tipo === 'hipotese');
    assert.equal(sup.length, 2, 'as suposições de regra ficam como hipótese');
    await assert.rejects(ac.salvarConhecimento({ id: 'x', sobre: 'Ana', tipo: 'validado', texto: 'Ana sempre pega do lixo' }), /validado/);
    await assert.rejects(ac.salvarConhecimento({ id: 'y', sobre: 'Ana', tipo: 'fato', texto: '...' }), /fato/);
    await assert.rejects(ac.salvarConhecimento({ id: 'z', sobre: 'Ana', tipo: 'padrao', texto: '...' }), /observações/);
    assert.ok(Object.isFrozen(REGRAS));
  });

  test(`[${nomeMotor}] compactação: guarda menor e a partida volta idêntica`, async () => {
    const ac = await novoAcervo(criar);
    await ac.configurar({ manterSemCompactar: 0, compactarDepoisDias: 0, backupCadaPartidas: 0 });
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    jogar(p, { nomes: ['Você', 'Ana', 'Beto'], seed: 9, passos: 60 });
    await fechar(p);
    const [ind] = await ac.listarPartidas();
    const antes = (await ac.reproduzir(ind.id)).estado;
    const r = await ac.compactar();
    assert.equal(r.compactadas, 1);
    assert.ok(r.bytesEconomizados > 0);
    const depois = (await ac.reproduzir(ind.id)).estado;
    assert.deepEqual(depois, antes);
    assert.equal((await ac.verificarIntegridade()).ok, true);
  });

  test(`[${nomeMotor}] integridade: registro alterado é detectado`, async () => {
    const ac = await novoAcervo(criar);
    await ac.cadastrar('Ana');
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    jogar(p, { nomes: ['Você', 'Ana'], seed: 4 });
    await fechar(p);
    assert.equal((await ac.verificarIntegridade()).ok, true);
    const [ind] = await ac.listarPartidas();
    const reg = await ac.a.pegar('partidas', ind.id);
    reg.log[3].carta = reg.log[3].carta === 'As' ? 'Ks' : 'As'; // alguém mexeu no histórico
    await ac.a.colocar('partidas', reg);
    const v = await ac.verificarIntegridade();
    assert.equal(v.ok, false);
    assert.ok(v.problemas.some((x) => x.id === ind.id));
    await assert.rejects(ac.lerPartida(ind.id), /corrompida/);
  });

  test(`[${nomeMotor}] consultar partida antiga não altera o histórico`, async () => {
    const ac = await novoAcervo(criar);
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    jogar(p, { nomes: ['Você', 'Ana'], seed: 5 });
    await fechar(p);
    const [ind] = await ac.listarPartidas();
    const antes = await ac.a.pegar('partidas', ind.id);
    const r = await ac.reproduzir(ind.id);
    r.registrar({ tipo: 'compra_monte', jogador: r.estado.vez }); // mexe na cópia
    r.desfazer();
    assert.deepEqual(await ac.a.pegar('partidas', ind.id), antes);
    assert.ok(await confere(antes));
  });

  test(`[${nomeMotor}] backup automático, exportar/importar e restaurar`, async () => {
    const ac = await novoAcervo(criar);
    await ac.configurar({ backupCadaPartidas: 2, manterBackups: 2 });
    await ac.cadastrar('Ana');
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    for (let i = 0; i < 5; i++) jogar(p, { nomes: ['Você', 'Ana'], seed: 20 + i });
    await fechar(p);
    const bks = await ac.listarBackups();
    assert.equal(bks.length, 2, 'guarda só os 2 últimos');
    const dump = await ac.exportar();
    const outro = await novoAcervo(criar);
    await outro.importar(JSON.parse(JSON.stringify(dump)));
    assert.equal((await outro.listarPartidas()).length, 5);
    assert.deepEqual((await outro.a.pegar('jogadores', 'Ana')).perfil, (await ac.a.pegar('jogadores', 'Ana')).perfil);
    // arquivo adulterado é recusado
    const ruim = JSON.parse(JSON.stringify(dump)); ruim.lojas.jogadores[0].perfil.partidas = 99;
    await assert.rejects(outro.importar(ruim), /corrompido|alterado/);
    // restaurar backup volta ao estado daquele momento
    await ac.apagarHistorico();
    assert.equal((await ac.listarPartidas()).length, 0);
    assert.equal((await ac.a.pegar('jogadores', 'Ana')).perfil.partidas, 0, 'apagar histórico zera o perfil mas mantém o cadastro');
    await ac.restaurarBackup(bks[0].id);
    assert.equal((await ac.listarPartidas()).length, 4);
  });

  test(`[${nomeMotor}] recuperação: app fechou antes de arquivar → arquiva na próxima abertura`, async () => {
    const ac = await novoAcervo(criar);
    await ac.cadastrar('Ana');
    const banco = criarBanco(null);
    const p = new Partida({ banco, acervo: ac, agora });
    jogar(p, { nomes: ['Você', 'Ana'], seed: 7 });
    p.guardarParaArquivar(); // gravou o pendente... e o app "fechou" aqui
    assert.equal(p.pendentes().length, 1);
    assert.equal((await ac.listarPartidas()).length, 0);
    const p2 = new Partida({ banco, acervo: ac, agora }); // reabriu
    await p2.processarPendentes();
    assert.equal(p2.pendentes().length, 0);
    assert.equal((await ac.listarPartidas()).length, 1);
    assert.equal((await ac.a.pegar('jogadores', 'Ana')).perfil.partidas, 1);
    // a partida em andamento também volta igual
    assert.deepEqual(p2.estado.lixo, p.estado.lixo);
  });

  test(`[${nomeMotor}] excluir partida refaz o perfil exatamente sem ela`, async () => {
    const ac = await novoAcervo(criar);
    await ac.cadastrar('Ana');
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    jogar(p, { nomes: ['Você', 'Ana'], seed: 11 });
    await fechar(p);
    const so1 = (await ac.a.pegar('jogadores', 'Ana')).perfil;
    jogar(p, { nomes: ['Você', 'Ana'], seed: 12 });
    await fechar(p);
    const [ultima] = await ac.listarPartidas();
    await ac.excluirPartida(ultima.id);
    assert.deepEqual((await ac.a.pegar('jogadores', 'Ana')).perfil, so1);
  });

  test(`[${nomeMotor}] padrões de combinações e uso na análise`, async () => {
    const ac = await novoAcervo(criar);
    await ac.cadastrar('Ana');
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    for (let i = 0; i < 6; i++) {
      try { jogar(p, { nomes: ['Você', 'Ana'], seed: 70 + i, passos: 6, baixou: [1, ['7h', '7s', '7d']] }); }
      catch { p.r = null; continue; } // baralho sorteado já tinha as cartas na minha mão: pula
    }
    await fechar(p);
    const pad = await ac.a.pegar('padroes', 'Ana');
    assert.ok(pad.n >= 5 && pad.trincas === pad.n);
    p.nova({ jogadores: ['Você', 'Ana'], eu: 0, primeiro: 0 });
    await p.carregarContexto();
    const a = p.analise().adversarios[1];
    assert.equal(a.historicoCombinacoes.trinca, 1);
    assert.equal(a.historicoCombinacoes.classe, 'padrão estatístico');
  });

  test(`[${nomeMotor}] estratégia × resultado: decisões e calibração das previsões`, async () => {
    const ac = await novoAcervo(criar);
    const p = new Partida({ banco: criarBanco(null), acervo: ac, agora });
    for (let i = 0; i < 3; i++) jogar(p, { nomes: ['Você', 'Ana'], seed: 90 + i, passos: 30 });
    await fechar(p);
    const st = await ac.estatisticas();
    assert.ok(st.calibracao.total > 0);
    assert.ok(st.calibracao.n > 0 && st.calibracao.brierMedio >= 0 && st.calibracao.brierMedio <= 1);
    const [ind] = await ac.listarPartidas();
    const est = await ac.a.pegar('estrategias', ind.id);
    assert.equal(est.classe, 'previsão');
    assert.ok(est.decisoes.every((d) => typeof d.seguiu === 'boolean'));
  });

  test(`[${nomeMotor}] velocidade: durante a partida só lê os registros da mesa`, async () => {
    const ac = await novoAcervo(criar);
    await ac.configurar({ backupCadaPartidas: 0 });
    for (const n of ['Ana', 'Beto', 'Cris']) await ac.cadastrar(n);
    // 300 partidas no histórico, gravadas direto (rápido)
    const base = { config: { jogadores: ['Você', 'Ana'], eu: 0, primeiro: 0 } };
    for (let i = 0; i < 300; i++) await ac.arquivar({ ...base, log: [{ id: 1, t: 1000 + i, tipo: 'minha_mao', cartas: ['As', '2s', '3s', '4h', '4d', '4c', 'Jc', 'Qc', 'Kc'], origem: 'manual', confianca: 1, status: 'ok' }] });
    ac.a.st.leituras = 0;
    const t = performance.now();
    await ac.contexto(['Ana', 'Beto']);
    const ms = performance.now() - t;
    assert.ok(ac.a.st.leituras <= 12, `leu ${ac.a.st.leituras} registros`);
    assert.ok(ms < 200, `${ms.toFixed(0)} ms`);
  });
}

test('formato compacto de eventos: ida e volta idênticas', () => {
  const log = [
    { id: 1, t: 1000, tipo: 'minha_mao', cartas: ['As', '2s'], origem: 'manual', confianca: 1, status: 'ok', motivo: '' },
    { id: 2, t: 1500, tipo: 'compra_monte', jogador: 0, origem: 'camera', confianca: 0.83, status: 'ok' },
    { id: 3, t: 2100, tipo: 'descarte', jogador: 0, carta: '10h', origem: 'correcao', confianca: 1, status: 'substituido', corrige: 2 },
    { id: 4, t: 2200, tipo: 'for', jogador: 1, carta: '4h', jogo: ['5h', '6h', '7h'], origem: 'manual', confianca: 1, status: 'desfeito' },
  ];
  assert.deepEqual(expandirLog(compactarLog(log)), normalizarLog(log));
});

test('selo de integridade muda com qualquer alteração', async () => {
  const r = await selar({ id: 'x', a: [1, 2], b: { c: 'd' } });
  assert.ok(await confere(r));
  assert.ok(!(await confere({ ...r, a: [1, 3] })));
});
