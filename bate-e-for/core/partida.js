// Junta tudo: eventos + regras + inventário + memória + probabilidades + adversários + estratégia + aprendizado + banco + acervo.
// A interface (painéis 3D) só conversa com este arquivo.
// Memória da partida atual: localStorage, gravada a cada evento (volta inteira se o app fechar de repente).
// Memória de longo prazo: o acervo (IndexedDB). A partida só vai para lá quando termina (ou quando começa outra).
import { Rastreador } from './eventos.js';
import { verificar } from './inventario.js';
import { analisarMinhaMao, analisarFor, raridade, chanceProximaDoMonte } from './probabilidade.js';
import { analisarJogador } from './adversarios.js';
import { recomendar } from './estrategia.js';
import { aprenderPartida, resumoPerfil } from './aprendizado.js';
import { criarBanco } from './banco.js';
import { interpretarMao, interpretarNovaNoLixo, interpretarTopoSumiu } from './visao.js';

const PENDENTE = 'bef2-arquivar-pendente';

export class Partida {
  constructor({ banco = criarBanco(), acervo = null, agora = () => Date.now() } = {}) {
    this.banco = banco; this.acervo = acervo; this.agora = agora;
    this.ouvintes = new Set();
    this.perfisLegado = acervo ? {} : banco.perfis(); // sem acervo: perfis simples no localStorage
    this.contexto = { perfis: {}, padroes: {}, conhecimento: {} };
    const salvo = banco.lerPartida();
    this.r = salvo ? Rastreador.deSalvo(salvo, { agora }) : null;
    this.decisoes = salvo?.decisoes || [];
    this.inicio = salvo?.inicio ?? null;
    this.ultimoAviso = '';
    this._analise = null;
  }
  get estado() { return this.r?.estado || null; }
  get ativa() { return !!this.r; }
  on(f) { this.ouvintes.add(f); return () => this.ouvintes.delete(f); }
  avisar(o) { this.ouvintes.forEach((f) => f(o)); }
  salvar() { if (this.r) this.banco.gravarPartida({ ...this.r.paraSalvar(), decisoes: this.decisoes, inicio: this.inicio }); }
  mudou(o) { this._analise = null; this.salvar(); this.avisar(o); }

  // Começa partida nova. A anterior vai para o acervo (e ensina os perfis) sem apagar nada do que já foi aprendido.
  nova(config) {
    this.guardarParaArquivar();
    this.r = new Rastreador(config, { agora: this.agora });
    this.decisoes = []; this.inicio = this.agora();
    this.mudou({ tipo: 'nova' });
    this.processarPendentes();
    this.carregarContexto();
  }
  // Primeiro grava a partida como "pendente" no localStorage (instantâneo); depois manda para o acervo.
  // Se o app fechar no meio, ela continua pendente e é arquivada na próxima abertura.
  guardarParaArquivar() {
    if (!this.r || !this.r.validos().length) return;
    if (!this.acervo) {
      this.perfisLegado = aprenderPartida(this.perfisLegado, this.r.estado);
      this.banco.gravarPerfis(this.perfisLegado);
      const e = this.r.estado;
      this.banco.arquivar({ fim: this.agora(), jogadores: e.jogadores, eu: e.eu, batedor: e.batedor, forFeito: e.forFeito, turnos: e.turno, eventos: this.r.validos().length });
      return;
    }
    const pend = this.pendentes();
    pend.push({ config: this.r.config, log: this.r.log, decisoes: this.decisoes, inicio: this.inicio });
    this.banco.gravarExtra(PENDENTE, pend);
  }
  pendentes() { return this.banco.lerExtra(PENDENTE, []); }
  async processarPendentes() {
    if (!this.acervo) return [];
    if (this._processando) return this._processando.then(() => this.processarPendentes());
    const tarefa = (async () => {
      await null; // garante que a tarefa já está registrada antes de começar
      const feitos = [];
      for (;;) {
        const pend = this.pendentes();
        if (!pend.length) break;
        const p = pend[0];
        const id = await this.acervo.arquivar(p);
        const res = id ? await this.acervo.aprender(id) : null;
        this.banco.gravarExtra(PENDENTE, this.pendentes().slice(1));
        feitos.push({ id, res });
      }
      if (feitos.length) { await this.carregarContexto(); this.avisar({ tipo: 'aprendeu', feitos }); }
      return feitos;
    })();
    this._processando = tarefa.finally(() => { if (this._processando === vigia) this._processando = null; });
    const vigia = this._processando;
    return tarefa;
  }
  // Busca no acervo só o que interessa para esta mesa: perfil, padrões e conhecimentos dos adversários.
  async carregarContexto() {
    if (!this.acervo || !this.r) return;
    const e = this.estado;
    const nomes = e.jogadores.filter((_, j) => j !== e.eu);
    const ctx = await this.acervo.contexto(nomes);
    this.contexto = ctx;
    this._analise = null;
    this.avisar({ tipo: 'contexto' });
  }
  apagarMemoria() { this.r = null; this.decisoes = []; this.banco.apagarPartida(); this.mudou({ tipo: 'apagada' }); }
  async apagarAprendizado() {
    if (this.acervo) await this.acervo.apagarHistorico({ manterCadastro: true });
    else { this.perfisLegado = {}; this.banco.apagarPerfis(); }
    await this.carregarContexto();
    this.mudou({ tipo: 'perfis' });
  }

  registrar(ev) {
    if (!this.r) return { ok: false, motivo: 'comece uma partida primeiro' };
    const antes = this.estado;
    const meu = ev.jogador === antes.eu && ['compra_monte', 'compra_lixo', 'descarte'].includes(ev.tipo);
    const rec = meu ? this.analise().estrategia : null;
    const faltaAntes = meu ? this.analise().minhaMao.falta : null;
    const pMonte = meu ? this.analise().minhaMao.chanceMelhorar : null;
    const res = this.r.registrar(ev);
    if (res.ok) {
      if (meu) this.anotarDecisao(ev, res.evento, rec, faltaAntes, pMonte);
      this.mudou({ tipo: 'evento', evento: res.evento });
    } else { this.ultimoAviso = res.motivo; this.avisar({ tipo: 'recusado', motivo: res.motivo, evento: res.evento }); }
    return res;
  }
  // Estratégia × resultado: guarda a recomendação, se foi seguida e (para a compra do monte) a previsão e o que aconteceu.
  anotarDecisao(ev, salvo, rec, faltaAntes, pMonte) {
    if (!rec || faltaAntes == null) return;
    const d = { ev: salvo.id, turno: this.estado.turno, tipo: ev.tipo, recomendado: rec.acao, cartaRecomendada: rec.carta || null, classe: 'previsão' };
    if (ev.tipo === 'compra_lixo') d.seguiu = rec.acao === 'comprar_lixo';
    if (ev.tipo === 'compra_monte') { d.seguiu = rec.acao === 'comprar_monte'; d.p = pMonte; d.faltaAntes = faltaAntes; }
    if (ev.tipo === 'descarte') {
      d.seguiu = (rec.acao === 'descartar' || rec.acao === 'bater') && rec.carta === ev.carta;
      // fecha a previsão da compra desta vez: a mão melhorou?
      const compra = [...this.decisoes].reverse().find((x) => x.tipo === 'compra_monte' && x.melhorou === undefined);
      const falta = analisarMinhaMao(this.estado).falta;
      if (compra && compra.turno === d.turno - 1 && falta != null) compra.melhorou = falta < compra.faltaAntes;
    }
    this.decisoes.push(d);
  }
  registrarVarios(evs) { const out = []; for (const ev of evs) { const r = this.registrar(ev); out.push(r); if (!r.ok) break; } return out; }
  desfazer() { const r = this.r?.desfazer() || { ok: false }; if (r.ok) this.mudou({ tipo: 'desfeito' }); return r; }
  corrigir(id, m) { const r = this.r?.corrigir(id, m) || { ok: false }; if (r.ok) this.mudou({ tipo: 'corrigido' }); return r; }
  remover(id) { const r = this.r?.remover(id) || { ok: false }; if (r.ok) this.mudou({ tipo: 'removido' }); return r; }

  // ---- câmera ----
  daCameraMao(vistas, conf) { if (!this.r) return null; const i = interpretarMao(this.estado, vistas, conf); if (i.eventos.length) this.registrarVarios(i.eventos); return i; }
  daCameraLixo(carta, conf) { if (!this.r) return null; const i = interpretarNovaNoLixo(this.estado, carta, conf); if (i.eventos.length) this.registrarVarios(i.eventos); return i; }
  daCameraTopoSumiu(conf) { if (!this.r) return null; const i = interpretarTopoSumiu(this.estado, conf); if (i.eventos.length) this.registrarVarios(i.eventos); return i; }

  // ---- tudo calculado para os painéis (usa só a partida atual + o contexto já carregado) ----
  analise(compras = 1) {
    if (!this.r) return null;
    if (this._analise && this._analise.compras === compras) return this._analise;
    const e = this.estado;
    const perfilDe = (n) => (this.acervo ? this.contexto.perfis[n] || null : resumoPerfil(this.perfisLegado[n]));
    const adversarios = e.jogadores.map((n, j) => (j === e.eu ? null : analisarJogador(e, j, perfilDe(n), this.contexto.padroes?.[n] || null, this.contexto.conhecimento?.[n] || [])));
    this._analise = {
      compras, estado: e,
      problemas: verificar(e),
      minhaMao: analisarMinhaMao(e, compras),
      for: analisarFor(e, compras),
      adversarios,
      estrategia: recomendar(e, adversarios),
      raridade: raridade(e),
      proximaDoMonte: (k) => chanceProximaDoMonte(e, k),
    };
    return this._analise;
  }
  get log() { return this.r?.log || []; }
  get rejeitados() { return this.r?.rejeitados || []; }
}
