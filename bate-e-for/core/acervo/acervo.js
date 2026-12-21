// Acervo — a memória de longo prazo da IA (meses e anos de partidas).
// Memórias separadas:
//   indice + partidas  → histórico de todas as partidas (fatos observados; nunca alterados depois de gravados)
//   observacoes        → estatística de cada jogador em cada partida (fato observado, já contado)
//   jogadores          → cadastro + perfil permanente de cada jogador (padrão estatístico = soma das observações)
//   padroes            → padrões de combinações que cada jogador mostrou
//   estrategias        → recomendações dadas, se foram seguidas e o que aconteceu (previsões e resultados)
//   conhecimento       → itens classificados: validado (regras/matemática), padrão, hipótese, previsão
// Durante a partida só se lê o que é preciso (perfil e padrões dos adversários da mesa), nunca o histórico inteiro.
import { selar, confere, canonico, hash, comprimir, descomprimir, LOJAS } from './armazem.js';
import { Rastreador } from '../eventos.js';
import { verificar } from '../inventario.js';
import { REGRAS } from '../regras.js';
import { extrairObservacao, perfilVazio, somarObservacao, perfilValido, padraoVazio, somarPadrao, detectarMudanca, classificarPreferencia, resumoPerfil } from '../aprendizado.js';

export const CLASSES = { fato: 'fato observado', hipotese: 'hipótese', previsao: 'previsão', padrao: 'padrão estatístico', validado: 'conhecimento validado' };
const CONFIG_PADRAO = { backupCadaPartidas: 5, manterBackups: 10, compactarDepoisDias: 30, manterSemCompactar: 50, recentesParaComparar: 10 };
const DIA = 86400000;
const CAMPOS = ['id', 't', 'tipo', 'jogador', 'carta', 'cartas', 'jogo', 'origem', 'confianca', 'status', 'corrige'];
const TIPOS = ['minha_mao', 'lixo_inicial', 'compra_monte', 'compra_lixo', 'descarte', 'bateu', 'for', 'baixou', 'revelou', 'reembaralhar'];
const ORIGENS = ['manual', 'camera', 'correcao'];
const STATUS = ['ok', 'desfeito', 'substituido', 'invalido'];

// só os campos que importam de cada evento (o resto é recalculado)
export const normalizarLog = (log) => log.map((ev) => Object.fromEntries(CAMPOS.filter((c) => ev[c] != null).map((c) => [c, ev[c]])));

// Formato compacto: cada evento vira uma lista curta; datas viram diferença em relação ao anterior.
export function compactarLog(log) {
  let t0 = 0;
  return normalizarLog(log).map((e) => {
    const r = [e.id, e.t - t0, TIPOS.indexOf(e.tipo), e.jogador ?? -1, e.carta ?? '', (e.cartas || []).join('.'), (e.jogo || []).join('.'), ORIGENS.indexOf(e.origem ?? 'manual'), e.confianca ?? 1, STATUS.indexOf(e.status ?? 'ok'), e.corrige ?? 0];
    t0 = e.t; return r;
  });
}
export function expandirLog(c) {
  let t = 0;
  return c.map(([id, dt, ti, j, carta, cartas, jogo, oi, conf, si, corrige]) => {
    t += dt;
    const e = { id, t, tipo: TIPOS[ti] };
    if (j >= 0) e.jogador = j;
    if (carta) e.carta = carta;
    if (cartas) e.cartas = cartas.split('.');
    if (jogo) e.jogo = jogo.split('.');
    e.origem = ORIGENS[oi]; e.confianca = conf; e.status = STATUS[si];
    if (corrige) e.corrige = corrige;
    return e;
  });
}

export class Acervo {
  constructor(armazem, { agora = () => Date.now() } = {}) { this.a = armazem; this.agora = agora; this.config = { ...CONFIG_PADRAO }; }

  // ---------- início: configuração e conhecimento validado ----------
  async iniciar() {
    const c = await this.a.pegar('meta', 'config');
    if (c) this.config = { ...CONFIG_PADRAO, ...c.valor };
    // Conhecimento validado = regras oficiais + matemática testada. Vem do código, não do aprendizado.
    const hr = await hash(REGRAS);
    const m = await this.a.pegar('meta', 'regras');
    if (m?.valor !== hr) {
      const ops = this.conhecimentoDoSistema().map((reg) => ({ loja: 'conhecimento', reg }));
      ops.push({ loja: 'meta', reg: { id: 'regras', valor: hr } });
      await this.a.escrever(await Promise.all(ops.map(async (o) => ({ ...o, reg: await selar(o.reg) }))));
    }
    return this;
  }
  conhecimentoDoSistema() {
    const t = this.agora();
    const v = (id, texto, origem) => ({ id, sobre: 'regras', tipo: 'validado', classe: CLASSES.validado, texto, origem, confianca: 'regra', observacoes: null, ativo: true, criado: t });
    const h = (id, texto) => ({ id, sobre: 'regras', tipo: 'hipotese', classe: CLASSES.hipotese, texto, origem: 'suposição do sistema: falta o dono do jogo confirmar', confianca: 'baixa', observacoes: null, ativo: true, criado: t });
    return [
      v('regra:baralho', `${REGRAS.baralho} cartas (2 baralhos, sem coringa); cada carta existe ${REGRAS.copias} vezes`, 'regras oficiais'),
      v('regra:mao', `${REGRAS.cartasPorJogador} cartas por jogador; bate com ${REGRAS.jogosParaBater} jogos`, 'regras oficiais'),
      v('regra:jogos', 'sequência = 3 seguidas do mesmo naipe (A-2-3 e Q-K-A valem, K-A-2 não); trinca = 3 do mesmo valor com naipes diferentes', 'regras oficiais'),
      v('regra:compra', 'compra do monte ou a carta de cima do lixo, em sentido horário', 'regras oficiais'),
      v('regra:for', 'o for é a 4ª carta de um jogo próprio; só vale com carta do monte; o primeiro for ganha', 'regras oficiais'),
      v('regra:batida', 'só uma pessoa bate; quem bateu não mexe nas cartas, só compra do monte atrás do for e devolve o que não serve; o jogo continua até sair o for', 'regras oficiais'),
      v('mat:hipergeometrica', 'chance de vir carta boa = hipergeométrica sobre as cartas ainda desconhecidas (conferido nos testes automáticos)', 'matemática testada'),
      v('mat:indisponivel', 'carta que já saiu (lixo, sua mão, comprovada na mão de alguém) nunca conta como disponível (conferido nos testes)', 'matemática testada'),
      h('regra:for-antes-de-bater', 'quem ainda não bateu também pode fazer o for num jogo pronto da própria mão'),
      h('regra:reembaralhar', 'quando o monte acaba, o lixo menos a carta de cima vira o monte novo'),
    ];
  }
  async configurar(mudancas) { this.config = { ...this.config, ...mudancas }; await this.a.colocar('meta', await selar({ id: 'config', valor: this.config })); return this.config; }

  // ---------- jogadores ----------
  async cadastrar(nome) {
    nome = String(nome || '').trim();
    if (!nome) throw new Error('nome vazio');
    if (/^(Você|Jogador \d+)$/.test(nome)) throw new Error('escolha um nome de verdade (ex.: Ana)');
    const atual = await this.a.pegar('jogadores', nome);
    if (atual) return atual;
    const reg = await selar({ id: nome, nome, criado: this.agora(), classe: CLASSES.padrao, perfil: perfilVazio(nome), ultimaPartida: null });
    await this.a.colocar('jogadores', reg);
    return reg;
  }
  listarJogadores() { return this.a.listar('jogadores'); }
  async excluirJogador(nome, { apagarObservacoes = true } = {}) {
    const ops = [{ loja: 'jogadores', del: nome }, { loja: 'padroes', del: nome }];
    for (const k of await this.a.listar('conhecimento', { indice: 'sobre', valor: nome })) ops.push({ loja: 'conhecimento', del: k.id });
    if (apagarObservacoes) for (const o of await this.a.listar('observacoes', { indice: 'jogador', valor: nome })) ops.push({ loja: 'observacoes', del: o.id });
    await this.a.escrever(ops);
  }

  // ---------- partidas ----------
  // Guarda uma partida terminada. Gravar duas vezes a mesma partida não duplica (o id vem do conteúdo).
  async arquivar({ config, log, decisoes = [], inicio = null }) {
    const norm = normalizarLog(log);
    if (!norm.length) return null;
    const hashLog = await hash(norm);
    const fim = Math.max(...norm.map((e) => e.t));
    const id = `p-${String(fim).padStart(14, '0')}-${hashLog.slice(0, 10)}`;
    if (await this.a.pegar('indice', id)) return id;
    const r = new Rastreador(config, { log: structuredClone(norm), proximoId: 1 + Math.max(...norm.map((e) => e.id)) });
    const e = r.estado;
    const cadastrados = new Set((await this.a.listar('jogadores')).map((j) => j.nome));
    const indice = {
      id, classe: CLASSES.fato, inicio: inicio ?? Math.min(...norm.map((x) => x.t)), fim, criado: this.agora(),
      jogadores: config.jogadores.slice(), eu: config.eu, identificados: config.jogadores.filter((n, j) => j !== config.eu && cadastrados.has(n)),
      resultado: { batedor: e.batedor != null ? e.jogadores[e.batedor] : null, forDe: e.forFeito ? e.jogadores[e.forFeito.jogador] : null, terminou: e.fase === 'fim' },
      turnos: e.turno, eventos: norm.filter((x) => x.status === 'ok').length,
      hashLog, compactada: false, aprendida: false, aprendizado: null,
    };
    const partida = { id, config, log: norm, decisoes };
    await this.a.escrever([{ loja: 'partidas', reg: await selar(partida) }, { loja: 'indice', reg: await selar(indice) }]);
    await this.backupAutomatico();
    return id;
  }

  // Lista partidas (mais recentes primeiro). Com `jogador`, usa o índice e só lê as daquela pessoa.
  listarPartidas({ jogador, limite = 50 } = {}) {
    return jogador ? this.a.listar('indice', { indice: 'jogador', valor: jogador, limite, reverso: true }) : this.a.listar('indice', { indice: 'fim', limite, reverso: true });
  }

  // Lê uma partida antiga (só leitura). Confere a integridade antes de devolver.
  async lerPartida(id) {
    const ind = await this.a.pegar('indice', id);
    const p = await this.a.pegar('partidas', id);
    if (!ind || !p) throw new Error('partida não encontrada');
    if (!(await confere(p)) || !(await confere(ind))) throw new Error(`partida ${id} corrompida (hash não confere)`);
    const log = p.compacto ? expandirLog(JSON.parse(await descomprimir(p.compacto))) : p.log;
    if ((await hash(normalizarLog(log))) !== ind.hashLog) throw new Error(`partida ${id} corrompida (eventos mudaram)`);
    return { indice: ind, config: p.config, log, decisoes: p.decisoes || [] };
  }
  // Refaz a partida para consulta, sem mexer no que está gravado
  async reproduzir(id) {
    const { config, log } = await this.lerPartida(id);
    return new Rastreador(config, { log: structuredClone(log), proximoId: 1 + Math.max(0, ...log.map((e) => e.id)) });
  }

  async excluirPartida(id) {
    const ind = await this.a.pegar('indice', id);
    if (!ind) return false;
    const obs = await this.a.listar('observacoes', { indice: 'partida', valor: id });
    const ops = [{ loja: 'indice', del: id }, { loja: 'partidas', del: id }, { loja: 'estrategias', del: id }, ...obs.map((o) => ({ loja: 'observacoes', del: o.id }))];
    await this.a.escrever(ops);
    for (const n of new Set(obs.map((o) => o.jogador))) await this.refazerPerfil(n);
    return true;
  }

  // ---------- aprendizado progressivo (depois de cada partida, nunca a cada jogada) ----------
  async aprender(id) {
    const ind = await this.a.pegar('indice', id);
    if (!ind) return { ok: false, motivo: 'partida não encontrada' };
    if (ind.aprendida) return { ok: true, jaAprendida: true };
    const marcar = async (aprendizado, aprendida) => this.a.colocar('indice', await selar({ ...ind, aprendida, aprendizado: { ...aprendizado, em: this.agora() } }));
    let r;
    try { r = await this.reproduzir(id); } catch (err) { await marcar({ ok: false, motivo: err.message }, false); return { ok: false, motivo: err.message }; }
    // validação: só aprende de partida coerente
    const invalidos = r.log.filter((x) => x.status === 'invalido');
    const probl = verificar(r.estado);
    const validos = r.validos().length;
    const motivo = invalidos.length ? `${invalidos.length} evento(s) inválido(s)` : probl.length ? probl[0] : validos < 6 ? 'partida curta demais para aprender' : null;
    if (motivo) { await marcar({ ok: false, motivo }, true); return { ok: false, motivo }; }

    const e = r.estado, ops = [], atualizacoes = [];
    for (const nome of ind.identificados) {
      const j = e.jogadores.indexOf(nome);
      const jog = await this.a.pegar('jogadores', nome);
      if (j < 0 || !jog) continue;
      const o = extrairObservacao(e, j);
      const perfil = somarObservacao(jog.perfil, o);
      const erro = perfilValido(perfil);
      if (erro) { atualizacoes.push(`${nome}: atualização recusada (${erro})`); continue; }
      const obsReg = { id: `${nome}|${id}`, jogador: nome, partidaId: id, fim: ind.fim, ...o };
      // compara as partidas recentes com as antigas (só busca as últimas N desta pessoa)
      const recentes = [obsReg, ...(await this.a.listar('observacoes', { indice: 'jogador', valor: nome, limite: this.config.recentesParaComparar - 1, reverso: true }))];
      const itens = [detectarMudanca(nome, perfil, recentes), classificarPreferencia(nome, perfil)];
      const padrao = somarPadrao((await this.a.pegar('padroes', nome)) || padraoVazio(nome), o);
      ops.push({ loja: 'observacoes', reg: obsReg }, { loja: 'jogadores', reg: { ...jog, perfil, ultimaPartida: ind.fim } }, { loja: 'padroes', reg: padrao });
      for (const it of itens) {
        const antigo = await this.a.pegar('conhecimento', it.id);
        ops.push({ loja: 'conhecimento', reg: { ...it, classe: CLASSES[it.tipo], criado: antigo?.criado ?? this.agora(), atualizado: this.agora(), evidencia: id } });
        if (it.ativo && (!antigo || antigo.tipo !== it.tipo || !antigo.ativo)) atualizacoes.push(`${nome}: ${CLASSES[it.tipo]} — ${it.texto}`);
      }
      atualizacoes.push(`${nome}: perfil atualizado (${perfil.partidas} partidas)`);
    }
    // estratégias e resultados: o que foi recomendado, se foi seguido e o que aconteceu
    const { decisoes } = await this.lerPartida(id);
    if (decisoes.length) {
      const res = resumoDecisoes(decisoes);
      ops.push({ loja: 'estrategias', reg: { id, partidaId: id, classe: CLASSES.previsao, decisoes, resumo: res } });
      const cal = (await this.a.pegar('meta', 'calibracao'))?.valor || { n: 0, brier: 0, previsto: 0, aconteceu: 0, seguidas: 0, total: 0 };
      cal.n += res.nPrev; cal.brier += res.brierSoma; cal.previsto += res.previstoSoma; cal.aconteceu += res.aconteceu; cal.seguidas += res.seguidas; cal.total += res.n;
      ops.push({ loja: 'meta', reg: { id: 'calibracao', valor: cal } });
      atualizacoes.push(`estratégia: ${res.seguidas} de ${res.n} recomendações seguidas`);
    }
    const selados = await Promise.all(ops.map(async (op) => ({ ...op, reg: await selar(op.reg) })));
    selados.push({ loja: 'indice', reg: await selar({ ...ind, aprendida: true, aprendizado: { ok: true, em: this.agora(), atualizacoes } }) });
    await this.a.escrever(selados); // tudo junto: ou aprende a partida inteira, ou nada
    return { ok: true, atualizacoes };
  }

  // Refaz o perfil e os padrões de um jogador a partir das observações (ex.: depois de excluir uma partida)
  async refazerPerfil(nome) {
    const jog = await this.a.pegar('jogadores', nome);
    if (!jog) return null;
    const obs = await this.a.listar('observacoes', { indice: 'jogador', valor: nome });
    let perfil = perfilVazio(nome), padrao = padraoVazio(nome);
    for (const o of obs) { perfil = somarObservacao(perfil, o); padrao = somarPadrao(padrao, o); }
    const ops = [{ loja: 'jogadores', reg: { ...jog, perfil, ultimaPartida: obs.at(-1)?.fim ?? null } }, { loja: 'padroes', reg: padrao }];
    if (obs.length) { const it = classificarPreferencia(nome, perfil); ops.push({ loja: 'conhecimento', reg: { ...it, classe: CLASSES[it.tipo], atualizado: this.agora() } }); }
    await this.a.escrever(await Promise.all(ops.map(async (o) => ({ ...o, reg: await selar(o.reg) }))));
    return perfil;
  }

  // O que a partida atual precisa saber dos adversários. Lê só os registros dessas pessoas.
  async contexto(nomes) {
    const out = { perfis: {}, padroes: {}, conhecimento: {} };
    for (const n of nomes) {
      const j = await this.a.pegar('jogadores', n);
      if (!j) continue;
      out.perfis[n] = resumoPerfil(j.perfil);
      out.padroes[n] = await this.a.pegar('padroes', n);
      out.conhecimento[n] = (await this.a.listar('conhecimento', { indice: 'sobre', valor: n })).filter((k) => k.ativo);
    }
    return out;
  }

  // ---------- conhecimento ----------
  async salvarConhecimento(item, { sistema = false } = {}) {
    if (!CLASSES[item.tipo]) throw new Error('tipo de conhecimento desconhecido');
    if (item.tipo === 'validado' && !sistema) throw new Error('conhecimento validado só vem das regras e da matemática testada, não do aprendizado');
    if (item.tipo === 'fato') throw new Error('fatos são os eventos das partidas; não se cria fato à mão');
    if (item.observacoes == null && item.tipo === 'padrao') throw new Error('padrão precisa dizer quantas observações o sustentam');
    await this.a.colocar('conhecimento', await selar({ ...item, classe: CLASSES[item.tipo], atualizado: this.agora() }));
  }
  listarConhecimento({ sobre, tipo } = {}) {
    return sobre ? this.a.listar('conhecimento', { indice: 'sobre', valor: sobre }) : tipo ? this.a.listar('conhecimento', { indice: 'tipo', valor: tipo }) : this.a.listar('conhecimento');
  }

  // ---------- manutenção ----------
  // Compacta partidas antigas (eventos em formato curto + gzip). Confere a ida e a volta antes de trocar.
  async compactar() {
    const agora = this.agora();
    const todas = await this.a.listar('indice', { indice: 'fim', reverso: true });
    let feitas = 0, economia = 0;
    for (const [i, ind] of todas.entries()) {
      if (ind.compactada) continue;
      if (i < this.config.manterSemCompactar && agora - ind.fim < this.config.compactarDepoisDias * DIA) continue;
      const p = await this.a.pegar('partidas', ind.id);
      if (!p || p.compacto) continue;
      const antes = canonico(p).length;
      const compacto = await comprimir(JSON.stringify(compactarLog(p.log)));
      const volta = expandirLog(JSON.parse(await descomprimir(compacto)));
      if ((await hash(normalizarLog(volta))) !== ind.hashLog) continue; // não troca se a volta não for idêntica
      const nova = await selar({ id: p.id, config: p.config, decisoes: p.decisoes, compacto });
      economia += antes - canonico(nova).length;
      await this.a.escrever([{ loja: 'partidas', reg: nova }, { loja: 'indice', reg: await selar({ ...ind, compactada: true }) }]);
      feitas++;
    }
    return { compactadas: feitas, bytesEconomizados: economia };
  }

  async verificarIntegridade() {
    const problemas = [];
    let verificados = 0;
    for (const loja of Object.keys(LOJAS)) {
      for (const r of await this.a.listar(loja)) {
        verificados++;
        if (!r.hash) { problemas.push({ loja, id: r.id, motivo: 'sem selo' }); continue; }
        if (!(await confere(r))) problemas.push({ loja, id: r.id, motivo: 'conteúdo alterado (hash não confere)' });
      }
    }
    for (const ind of await this.a.listar('indice')) {
      try { await this.lerPartida(ind.id); } catch (err) { if (!problemas.some((p) => p.id === ind.id)) problemas.push({ loja: 'partidas', id: ind.id, motivo: err.message }); }
    }
    return { ok: !problemas.length, verificados, problemas };
  }

  async exportar() {
    const lojas = {};
    for (const loja of Object.keys(LOJAS)) if (loja !== 'backups') lojas[loja] = await this.a.listar(loja);
    return { formato: 'bate-e-for-acervo', versao: 1, criado: this.agora(), lojas, hash: await hash(lojas) };
  }
  async importar(d, { modo = 'mesclar' } = {}) {
    if (d?.formato !== 'bate-e-for-acervo') throw new Error('arquivo não é um acervo do Bate e For');
    if ((await hash(d.lojas)) !== d.hash) throw new Error('arquivo corrompido (hash não confere)');
    for (const regs of Object.values(d.lojas)) for (const r of regs) if (r.hash && !(await confere(r))) throw new Error(`registro alterado: ${r.id}`);
    if (modo === 'substituir') for (const loja of Object.keys(d.lojas)) await this.a.limpar(loja);
    const ops = [];
    for (const [loja, regs] of Object.entries(d.lojas)) {
      if (!LOJAS[loja] || loja === 'backups') continue;
      for (const r of regs) if (modo === 'substituir' || !(await this.a.pegar(loja, r.id)) || loja === 'meta') ops.push({ loja, reg: r });
    }
    await this.a.escrever(ops);
    for (const j of await this.a.listar('jogadores')) await this.refazerPerfil(j.nome); // perfis sempre coerentes com as observações
    return { importados: ops.length };
  }

  async criarBackup(motivo = 'manual') {
    const dump = await this.exportar();
    const pacote = await comprimir(JSON.stringify(dump));
    const id = `b-${String(this.agora()).padStart(14, '0')}`;
    await this.a.colocar('backups', await selar({ id, criado: this.agora(), motivo, tamanho: pacote.dados.length, hashConteudo: dump.hash, pacote }));
    const todos = await this.a.listar('backups', { indice: 'criado' });
    for (const b of todos.slice(0, Math.max(0, todos.length - this.config.manterBackups))) await this.a.apagar('backups', b.id);
    await this.a.colocar('meta', await selar({ id: 'ultimoBackup', valor: { em: this.agora(), id, partidas: await this.a.contar('indice') } }));
    return id;
  }
  async backupAutomatico() {
    const n = this.config.backupCadaPartidas;
    if (!n) return null;
    const ult = (await this.a.pegar('meta', 'ultimoBackup'))?.valor;
    const total = await this.a.contar('indice');
    if (total - (ult?.partidas ?? 0) >= n) return this.criarBackup('automático');
    return null;
  }
  async listarBackups() { return (await this.a.listar('backups', { indice: 'criado', reverso: true })).map(({ pacote, ...b }) => b); }
  async restaurarBackup(id) {
    const b = await this.a.pegar('backups', id);
    if (!b || !(await confere(b))) throw new Error('backup não encontrado ou corrompido');
    return this.importar(JSON.parse(await descomprimir(b.pacote)), { modo: 'substituir' });
  }

  // Apaga o histórico (partidas e aprendizado). Conhecimento validado e configuração ficam.
  async apagarHistorico({ manterCadastro = true } = {}) {
    for (const loja of ['indice', 'partidas', 'observacoes', 'padroes', 'estrategias']) await this.a.limpar(loja);
    for (const k of await this.a.listar('conhecimento')) if (k.sobre !== 'regras') await this.a.apagar('conhecimento', k.id);
    if (manterCadastro) for (const j of await this.a.listar('jogadores')) await this.refazerPerfil(j.nome);
    else await this.a.limpar('jogadores');
    await this.a.apagar('meta', 'calibracao');
  }

  async estatisticas() {
    const cont = {};
    for (const loja of Object.keys(LOJAS)) cont[loja] = await this.a.contar(loja);
    let espaco = null;
    try { espaco = await globalThis.navigator?.storage?.estimate?.(); } catch {}
    const cal = (await this.a.pegar('meta', 'calibracao'))?.valor;
    return { contagem: cont, espaco, ultimoBackup: (await this.a.pegar('meta', 'ultimoBackup'))?.valor || null, calibracao: cal ? { ...cal, brierMedio: cal.n ? cal.brier / cal.n : null } : null, motor: this.a.tipo };
  }
}

// Resumo das decisões de uma partida (previsão × resultado)
export function resumoDecisoes(decisoes) {
  const comPrev = decisoes.filter((d) => typeof d.p === 'number' && typeof d.melhorou === 'boolean');
  return {
    n: decisoes.length,
    seguidas: decisoes.filter((d) => d.seguiu).length,
    nPrev: comPrev.length,
    brierSoma: comPrev.reduce((a, d) => a + (d.p - (d.melhorou ? 1 : 0)) ** 2, 0),
    previstoSoma: comPrev.reduce((a, d) => a + d.p, 0),
    aconteceu: comPrev.filter((d) => d.melhorou).length,
  };
}
