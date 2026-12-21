// GameEventTracker — histórico completo da partida, em ordem, com hora de cada evento.
// O estado nunca é editado à mão: ele é sempre recalculado aplicando os eventos, um por um, pelas regras.
// Assim dá para desfazer, corrigir um evento antigo e recuperar a partida depois de recarregar a página.
import { estadoInicial, aplicar, RegraErro } from './regras.js';
import { verificar } from './inventario.js';

const JANELA_DUPLICADO_MS = 4000;
const assinatura = (ev) => [ev.tipo, ev.jogador ?? '', ev.carta ?? '', (ev.cartas || []).join('.'), (ev.jogo || []).join('.')].join('|');

export class Rastreador {
  constructor(config, { agora = () => Date.now(), log = [], proximoId = 1 } = {}) {
    this.config = { ...config };
    this.agora = agora;
    this.log = log;               // [{ id, t, tipo, ..., origem, confianca, status: 'ok'|'desfeito'|'invalido', motivo, substitui }]
    this.proximoId = proximoId;
    this.rejeitados = [];         // tentativas recusadas (para mostrar ao usuário)
    this.recalcular();
  }

  // Recalcula o estado do zero. Eventos que ficaram impossíveis depois de uma correção viram 'invalido'.
  recalcular() {
    let e = estadoInicial(this.config);
    for (const ev of this.log) {
      if (ev.status === 'desfeito' || ev.status === 'substituido') continue;
      try { e = aplicar(e, ev); ev.status = 'ok'; ev.motivo = ''; }
      catch (err) { if (!(err instanceof RegraErro)) throw err; ev.status = 'invalido'; ev.motivo = err.message; }
    }
    this.estado = e;
    return e;
  }

  // Registra um evento novo. Devolve { ok, motivo, evento }.
  registrar(dados) {
    const ev = { origem: 'manual', confianca: 1, ...dados, id: this.proximoId, t: dados.t ?? this.agora() };
    if (ev.origem === 'camera') {
      const sig = assinatura(ev);
      const repetido = this.log.slice(-3).find((x) => x.status === 'ok' && assinatura(x) === sig && ev.t - x.t < JANELA_DUPLICADO_MS);
      if (repetido) return this.recusar(ev, 'duplicado: esse mesmo evento acabou de ser registrado');
    }
    let novo;
    try { novo = aplicar(this.estado, ev); }
    catch (err) { if (!(err instanceof RegraErro)) throw err; return this.recusar(ev, err.message); }
    const problemas = verificar(novo);
    if (problemas.length) return this.recusar(ev, problemas[0]);
    this.proximoId++;
    ev.status = 'ok'; ev.motivo = '';
    this.log.push(ev);
    this.estado = novo;
    return { ok: true, evento: ev };
  }

  recusar(ev, motivo) {
    this.rejeitados.push({ ...ev, motivo });
    if (this.rejeitados.length > 50) this.rejeitados.shift();
    return { ok: false, motivo, evento: ev };
  }

  // Desfaz o último evento válido.
  desfazer() {
    const ev = [...this.log].reverse().find((x) => x.status === 'ok');
    if (!ev) return { ok: false, motivo: 'nada para desfazer' };
    ev.status = 'desfeito';
    this.recalcular();
    return { ok: true, evento: ev };
  }

  // Corrige evento(s) antigo(s) (ex.: a câmera leu 8♥ e era 8♦). Aceita uma correção ou uma lista
  // [{ id, mudancas }] aplicada junta. Se qualquer evento ficar impossível, nada muda e o motivo é explicado.
  corrigir(id, mudancas) {
    const lista = Array.isArray(id) ? id : [{ id, mudancas }];
    const copia = this.log.map((x) => ({ ...x }));
    const novos = [];
    for (const { id: alvo, mudancas: m } of lista) {
      const i = this.log.findIndex((x) => x.id === alvo && x.status !== 'substituido');
      if (i < 0) { this.log = copia; return { ok: false, motivo: 'evento não encontrado' }; }
      const antigo = this.log[i];
      const novo = { ...antigo, ...m, id: this.proximoId++, t: antigo.t, origem: 'correcao', corrige: alvo, confianca: 1, status: 'ok' };
      this.log[i] = { ...antigo, status: 'substituido' };
      this.log.splice(i + 1, 0, novo);
      novos.push(novo);
    }
    this.recalcular();
    const quebrado = this.log.find((x) => x.status === 'invalido' && !copia.some((c) => c.id === x.id && c.status === 'invalido'));
    if (quebrado) {
      this.log = copia; this.proximoId -= novos.length; this.recalcular();
      const qual = novos.includes(quebrado) ? 'a correção' : `o evento "${quebrado.tipo}${quebrado.carta ? ' ' + quebrado.carta : ''}"`;
      return { ok: false, motivo: `${qual} fica impossível: ${quebrado.motivo}. Corrija os dois juntos.` };
    }
    return { ok: true, eventos: novos };
  }

  // Remove um evento por engano (marca como desfeito, mantém no histórico)
  remover(id) {
    const ev = this.log.find((x) => x.id === id && x.status !== 'substituido');
    if (!ev) return { ok: false, motivo: 'evento não encontrado' };
    ev.status = 'desfeito';
    this.recalcular();
    return { ok: true, evento: ev };
  }

  validos() { return this.log.filter((x) => x.status === 'ok'); }
  paraSalvar() { return { config: this.config, log: this.log, proximoId: this.proximoId }; }
  static deSalvo(d, opts = {}) { return new Rastreador(d.config, { ...opts, log: d.log || [], proximoId: d.proximoId || 1 }); }
}
