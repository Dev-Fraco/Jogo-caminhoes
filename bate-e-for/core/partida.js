// Junta tudo: eventos + regras + inventário + memória + probabilidades + adversários + estratégia + aprendizado + banco.
// A interface (painéis 3D) só conversa com este arquivo.
import { Rastreador } from './eventos.js';
import { verificar } from './inventario.js';
import { analisarMinhaMao, analisarFor, raridade, chanceProximaDoMonte } from './probabilidade.js';
import { analisarJogador } from './adversarios.js';
import { recomendar } from './estrategia.js';
import { aprenderPartida, resumoPerfil } from './aprendizado.js';
import { criarBanco } from './banco.js';
import { interpretarMao, interpretarNovaNoLixo, interpretarTopoSumiu } from './visao.js';

export class Partida {
  constructor({ banco = criarBanco(), agora = () => Date.now() } = {}) {
    this.banco = banco; this.agora = agora;
    this.ouvintes = new Set();
    this.perfis = banco.perfis();
    const salvo = banco.lerPartida();
    this.r = salvo ? Rastreador.deSalvo(salvo, { agora }) : null;
    this.ultimoAviso = '';
    this._analise = null;
  }
  get estado() { return this.r?.estado || null; }
  get ativa() { return !!this.r; }
  on(f) { this.ouvintes.add(f); return () => this.ouvintes.delete(f); }
  mudou(o) { this._analise = null; if (this.r) this.banco.gravarPartida(this.r.paraSalvar()); this.ouvintes.forEach((f) => f(o)); }

  // Começa partida nova. A anterior vai para o histórico e ensina os perfis (se teve jogadas).
  nova(config) {
    this.arquivar();
    this.r = new Rastreador(config, { agora: this.agora });
    this.mudou({ tipo: 'nova' });
  }
  arquivar() {
    if (!this.r || !this.r.validos().length) return;
    const e = this.r.estado;
    this.perfis = aprenderPartida(this.perfis, e);
    this.banco.gravarPerfis(this.perfis);
    this.banco.arquivar({ fim: this.agora(), jogadores: e.jogadores, eu: e.eu, batedor: e.batedor, forFeito: e.forFeito, turnos: e.turno, eventos: this.r.validos().length });
  }
  apagarMemoria() { this.r = null; this.banco.apagarPartida(); this.mudou({ tipo: 'apagada' }); }
  apagarAprendizado() { this.perfis = {}; this.banco.apagarPerfis(); this.mudou({ tipo: 'perfis' }); }

  registrar(ev) {
    if (!this.r) return { ok: false, motivo: 'comece uma partida primeiro' };
    const res = this.r.registrar(ev);
    if (res.ok) this.mudou({ tipo: 'evento', evento: res.evento });
    else { this.ultimoAviso = res.motivo; this.ouvintes.forEach((f) => f({ tipo: 'recusado', motivo: res.motivo, evento: res.evento })); }
    return res;
  }
  registrarVarios(evs) { const out = []; for (const ev of evs) { const r = this.registrar(ev); out.push(r); if (!r.ok) break; } return out; }
  desfazer() { const r = this.r?.desfazer() || { ok: false }; if (r.ok) this.mudou({ tipo: 'desfeito' }); return r; }
  corrigir(id, m) { const r = this.r?.corrigir(id, m) || { ok: false }; if (r.ok) this.mudou({ tipo: 'corrigido' }); return r; }
  remover(id) { const r = this.r?.remover(id) || { ok: false }; if (r.ok) this.mudou({ tipo: 'removido' }); return r; }

  // ---- câmera ----
  daCameraMao(vistas, conf) { if (!this.r) return null; const i = interpretarMao(this.estado, vistas, conf); if (i.eventos.length) this.registrarVarios(i.eventos); return i; }
  daCameraLixo(carta, conf) { if (!this.r) return null; const i = interpretarNovaNoLixo(this.estado, carta, conf); if (i.eventos.length) this.registrarVarios(i.eventos); return i; }
  daCameraTopoSumiu(conf) { if (!this.r) return null; const i = interpretarTopoSumiu(this.estado, conf); if (i.eventos.length) this.registrarVarios(i.eventos); return i; }

  // ---- tudo calculado para os painéis ----
  analise(compras = 1) {
    if (!this.r) return null;
    if (this._analise && this._analise.compras === compras) return this._analise;
    const e = this.estado;
    const adversarios = e.jogadores.map((n, j) => (j === e.eu ? null : analisarJogador(e, j, resumoPerfil(this.perfis[n]))));
    this._analise = {
      compras, estado: e,
      problemas: verificar(e),
      minhaMao: analisarMinhaMao(e, compras),
      for: analisarFor(e, compras),
      adversarios,
      estrategia: recomendar(e, adversarios),
      raridade: raridade(e),
      proximaDoMonte: (k) => chanceProximaDoMonte(e, k),
      perfis: Object.fromEntries(Object.entries(this.perfis).map(([n, p]) => [n, resumoPerfil(p)])),
    };
    return this._analise;
  }
  get log() { return this.r?.log || []; }
  get rejeitados() { return this.r?.rejeitados || []; }
}
