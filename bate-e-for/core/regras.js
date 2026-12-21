// GameRulesEngine — as regras oficiais do Bate e For, como foram passadas pelo dono do jogo.
// Este módulo é a única fonte das regras. A IA (adversários, estratégia, aprendizado) só LÊ daqui;
// nada fora deste arquivo pode mudar uma regra.
import { VALORES, NAIPES, COPIAS, BARALHO, numero, valor, naipe, nome, contar, contido, subtrair, mesmasCartas, valida } from './cartas.js';
import { contarConhecidas, slotsDesconhecidos, retirarDoMonte } from './inventario.js';
import { memoriaVazia, registrarCompra, registrarDescarte, registrarRevelacao, registrarDeducao } from './memoria.js';

export const REGRAS = Object.freeze({
  cartasPorJogador: 9,
  jogosParaBater: 3,          // 3 jogos de 3 cartas = 9 cartas
  copias: COPIAS,             // 2 baralhos
  baralho: BARALHO,           // 104 cartas, sem coringa
  minJogadores: 2,
  maxJogadores: 4,
  sentido: 'horário',
  compra: 'monte ou a última carta do lixo',
  forSoDoMonte: true,         // o for só vale com carta comprada do monte
  forSoNoProprioJogo: true,   // não pode fazer for no jogo de outro
  umBatedor: true,            // só uma pessoa bate (quem bate primeiro tem prioridade)
  umFor: true,                // o primeiro for ganha
  batedorTravado: true,       // quem bateu não mexe nas cartas: só compra do monte atrás do for e descarta o que comprou
  continuaAteFor: true,       // depois da batida o jogo continua até sair o for
  // Suposições (ainda não confirmadas pelo dono do jogo):
  forAntesDeBater: true,      // quem ainda não bateu também pode fazer o for num jogo pronto da própria mão
  reembaralharDeixaTopo: true // quando o monte acaba, o lixo (menos a carta de cima) vira o monte novo
});

export class RegraErro extends Error {}
const erro = (msg) => { throw new RegraErro(msg); };

// ---------------- jogos ----------------
// Sequência: 3 cartas seguidas do mesmo naipe. Ás vale 1 (A-2-3) ou 14 (Q-K-A). K-A-2 não vale.
function valoresSeq(cartas) {
  const temK = cartas.some((k) => valor(k) === 'K'), temA = cartas.some((k) => valor(k) === 'A');
  return cartas.map((k) => (valor(k) === 'A' && temK && temA ? 14 : numero(k))).sort((a, b) => a - b);
}
export function isSequencia(cartas) {
  if (cartas.length !== 3 || cartas.some((k) => naipe(k) !== naipe(cartas[0]))) return false;
  const v = valoresSeq(cartas);
  return v[1] === v[0] + 1 && v[2] === v[1] + 1;
}
// Trinca: 3 cartas do mesmo valor, naipes diferentes.
export function isTrinca(cartas) {
  return cartas.length === 3 && cartas.every((k) => valor(k) === valor(cartas[0])) && new Set(cartas.map(naipe)).size === 3;
}
export const isJogo = (c) => isSequencia(c) || isTrinca(c);
export const tipoJogo = (c) => (isTrinca(c) ? 'trinca' : isSequencia(c) ? 'sequência' : null);

const V = (n) => VALORES[(n - 1) % 13]; // 14 -> 'A'

// Cartas que fazem o for (a 4ª carta) de um jogo pronto.
export function cartasDoFor(jogo) {
  if (isTrinca(jogo)) return [valor(jogo[0]) + NAIPES.find((s) => !jogo.some((k) => naipe(k) === s))];
  if (isSequencia(jogo)) {
    const v = valoresSeq(jogo), s = naipe(jogo[0]), out = [];
    if (v[0] - 1 >= 1) out.push(V(v[0] - 1) + s);
    if (v[2] + 1 <= 14) out.push(V(v[2] + 1) + s);
    return out;
  }
  return [];
}

// Todos os 100 jogos possíveis (48 sequências + 52 trincas)
export const CATALOGO = Object.freeze((() => {
  const out = [];
  for (const s of NAIPES) for (let v = 1; v <= 12; v++) out.push(Object.freeze([V(v) + s, V(v + 1) + s, V(v + 2) + s]));
  for (const r of VALORES) for (const falta of NAIPES) out.push(Object.freeze(NAIPES.filter((s) => s !== falta).map((s) => r + s)));
  return out;
})());

// Separa cartas em jogos (todas as cartas usadas). Devolve a lista de jogos ou null.
export function separarEmJogos(cartas) {
  if (cartas.length % 3) return null;
  if (!cartas.length) return [];
  const [p, ...resto] = cartas;
  for (let i = 0; i < resto.length; i++) for (let k = i + 1; k < resto.length; k++) {
    const t = [p, resto[i], resto[k]];
    if (!isJogo(t)) continue;
    const r = separarEmJogos(resto.filter((_, x) => x !== i && x !== k));
    if (r) return [t, ...r];
  }
  return null;
}
// Maior número de jogos que dá para montar com a mão (sem repetir carta)
export function melhoresJogos(cartas) {
  const triplas = [];
  for (let a = 0; a < cartas.length; a++) for (let b = a + 1; b < cartas.length; b++) for (let c = b + 1; c < cartas.length; c++) {
    const t = [a, b, c];
    if (isJogo(t.map((i) => cartas[i]))) triplas.push(t);
  }
  let best = [];
  const go = (ini, usados, esc) => {
    if (esc.length > best.length) best = esc.slice();
    for (let k = ini; k < triplas.length; k++) {
      const t = triplas[k];
      if (t.some((i) => usados.has(i))) continue;
      t.forEach((i) => usados.add(i)); esc.push(t);
      go(k + 1, usados, esc);
      esc.pop(); t.forEach((i) => usados.delete(i));
    }
  };
  go(0, new Set(), []);
  return best.map((t) => t.map((i) => cartas[i]));
}

// ---------------- estado da partida ----------------
export function estadoInicial({ jogadores, eu = 0, primeiro = 0 }) {
  if (!Array.isArray(jogadores) || jogadores.length < REGRAS.minJogadores || jogadores.length > REGRAS.maxJogadores)
    erro(`o jogo é de ${REGRAS.minJogadores} a ${REGRAS.maxJogadores} jogadores`);
  if (new Set(jogadores).size !== jogadores.length) erro('dois jogadores com o mesmo nome');
  if (!(eu >= 0 && eu < jogadores.length) || !(primeiro >= 0 && primeiro < jogadores.length)) erro('jogador inválido');
  return {
    jogadores: jogadores.slice(), eu, primeiro,
    vez: primeiro, fase: 'comprar', turno: 1,
    monte: BARALHO - REGRAS.cartasPorJogador * jogadores.length,
    lixo: [],
    maos: jogadores.map(() => ({ n: REGRAS.cartasPorJogador, conhecidas: [], visivel: false })),
    ultimaCompra: null, ultimoEvento: null,
    batedor: null, jogosBatida: null, forFeito: null,
    monteComp: null, reembaralhos: 0,
    memoria: jogadores.map((n) => memoriaVazia(n)),
    deducoes: [],
  };
}

const quem = (e, j) => e.jogadores[j] ?? `jogador ${j}`;
const lugarDe = (e, k) => {
  const l = [];
  if (e.lixo.includes(k)) l.push('no lixo');
  e.maos.forEach((m, j) => { if (m.conhecidas.some((c) => c.c === k)) l.push(`com ${quem(e, j)}`); });
  return l.join(' e ');
};
function confereCopia(e, k, extra = 1) {
  if (contarConhecidas(e, k) + extra > COPIAS) erro(`já existem ${COPIAS} ${nome(k)} registradas (${lugarDe(e, k)}); não pode haver outra`);
}
function cartaOk(k, campo = 'carta') { if (!valida(k)) erro(`${campo} inválida: ${k}`); }
function jogadorOk(e, j) { if (!Number.isInteger(j) || j < 0 || j >= e.jogadores.length) erro('jogador inválido'); }
function daVez(e, j) { if (j !== e.vez) erro(`não é a vez de ${quem(e, j)}: é a vez de ${quem(e, e.vez)}`); }
const conhece = (e, j, k) => e.maos[j].conhecidas.findIndex((c) => c.c === k);
function adicionar(e, j, k, origem) { confereCopia(e, k); e.maos[j].conhecidas.push({ c: k, origem, turno: e.turno }); }

// Mostra cartas da mão de alguém (jogo baixado, batida, for). Cartas já conhecidas continuam; as outras saem
// das cartas escondidas dessa pessoa.
function revelar(e, j, cartas, origem) {
  const conhecidas = e.maos[j].conhecidas.map((c) => c.c);
  const novas = subtrair(cartas, conhecidas);
  if (novas.length > slotsDesconhecidos(e, j)) erro(`${quem(e, j)} não tem cartas escondidas suficientes para mostrar ${cartas.map(nome).join(' ')}`);
  for (const [k, n] of contar(novas)) confereCopia(e, k, n);
  novas.forEach((k) => e.maos[j].conhecidas.push({ c: k, origem, turno: e.turno }));
  e.maos[j].conhecidas.forEach((c) => { if (cartas.includes(c.c)) c.visivel = true; });
}

/**
 * Aplica um evento ao estado e devolve o estado novo. Se o evento quebrar uma regra, lança RegraErro
 * e o estado antigo continua valendo.
 * Eventos: minha_mao, lixo_inicial, compra_monte, compra_lixo, descarte, bateu, for, baixou, revelou, reembaralhar
 */
export function aplicar(e0, ev) {
  if (!ev || typeof ev.tipo !== 'string') erro('evento sem tipo');
  const e = structuredClone(e0);
  const t = ev.t ?? 0;
  const j = ev.jogador;
  if (e.fase === 'fim') erro('a partida já terminou: alguém bateu e o for já saiu');

  switch (ev.tipo) {
    case 'minha_mao': {
      const eu = e.eu, mao = e.maos[eu];
      (ev.cartas || []).forEach((k) => cartaOk(k));
      if (!Array.isArray(ev.cartas) || ev.cartas.length !== mao.n) erro(`sua mão tem ${mao.n} cartas agora; foram lidas ${ev.cartas?.length ?? 0}`);
      if (e.batedor === eu && !mesmasCartas(ev.cartas, mao.conhecidas.map((c) => c.c))) erro('você já bateu: suas cartas não podem mudar');
      const antes = mao.conhecidas; mao.conhecidas = [];
      for (const [k, n] of contar(ev.cartas)) confereCopia(e, k, n);
      mao.conhecidas = ev.cartas.map((k) => ({ c: k, origem: antes.find((a) => a.c === k)?.origem || 'mao', turno: e.turno }));
      break;
    }
    case 'lixo_inicial': {
      cartaOk(ev.carta);
      if (e.lixo.length || e.turno !== 1 || e.ultimaCompra) erro('a carta inicial do lixo só pode ser registrada antes da primeira jogada');
      confereCopia(e, ev.carta);
      e.lixo.push(ev.carta); e.monte--;
      break;
    }
    case 'compra_monte': {
      jogadorOk(e, j); daVez(e, j);
      if (e.fase !== 'comprar') erro(`${quem(e, j)} já comprou nesta vez; agora precisa descartar`);
      if (e.monte <= 0) erro('o monte acabou: registre o reembaralhamento do lixo');
      if (ev.carta != null) cartaOk(ev.carta);
      e.monte--; e.maos[j].n++;
      retirarDoMonte(e, ev.carta || null);
      if (ev.carta) adicionar(e, j, ev.carta, 'monte');
      e.ultimaCompra = { jogador: j, origem: 'monte', carta: ev.carta || null };
      registrarCompra(e.memoria[j], { origem: 'monte', carta: ev.carta || null, turno: e.turno, t });
      e.fase = 'descartar';
      break;
    }
    case 'compra_lixo': {
      jogadorOk(e, j); daVez(e, j);
      if (e.fase !== 'comprar') erro(`${quem(e, j)} já comprou nesta vez; agora precisa descartar`);
      if (e.batedor === j) erro(`${quem(e, j)} já bateu: só pode comprar do monte (atrás do for)`);
      if (!e.lixo.length) erro('o lixo está vazio');
      const k = e.lixo.pop();
      if (ev.carta && ev.carta !== k) erro(`a carta de cima do lixo é ${nome(k)}, não ${nome(ev.carta)}`);
      e.maos[j].n++;
      e.maos[j].conhecidas.push({ c: k, origem: 'lixo', turno: e.turno });
      e.ultimaCompra = { jogador: j, origem: 'lixo', carta: k };
      registrarCompra(e.memoria[j], { origem: 'lixo', carta: k, turno: e.turno, t });
      e.fase = 'descartar';
      break;
    }
    case 'descarte': {
      jogadorOk(e, j); daVez(e, j); cartaOk(ev.carta);
      if (e.fase !== 'descartar') erro(`${quem(e, j)} precisa comprar antes de descartar`);
      const k = ev.carta, mao = e.maos[j], uc = e.ultimaCompra;
      if (e.batedor === j) {
        // quem bateu devolve a carta que comprou
        if (uc.carta && uc.carta !== k) erro(`${quem(e, j)} já bateu: precisa descartar a carta que comprou (${nome(uc.carta)})`);
        if (uc.carta) mao.conhecidas.splice(mao.conhecidas.findLastIndex((c) => c.c === k), 1);
        else {
          confereCopia(e, k);
          e.deducoes.push({ turno: e.turno, texto: `${quem(e, j)} comprou ${nome(k)} do monte e descartou (não era o for)` });
          registrarDeducao(e.memoria[j], { carta: k, turno: e.turno, t });
        }
      } else {
        const i = conhece(e, j, k);
        if (i >= 0) mao.conhecidas.splice(i, 1);
        else {
          if (slotsDesconhecidos(e, j) <= 0) erro(j === e.eu ? `${nome(k)} não está na sua mão` : `${quem(e, j)} não pode ter ${nome(k)}: todas as cartas dele(a) já são conhecidas`);
          confereCopia(e, k);
        }
      }
      mao.n--;
      e.lixo.push(k);
      registrarDescarte(e.memoria[j], { carta: k, turno: e.turno, t, ultimaCompra: uc });
      e.turno++;
      e.vez = (e.vez + 1) % e.jogadores.length;
      e.fase = 'comprar';
      e.ultimaCompra = null;
      break;
    }
    case 'bateu': {
      jogadorOk(e, j);
      if (e.batedor !== null) erro(`${quem(e, e.batedor)} já bateu: só uma pessoa bate`);
      if (!(e0.ultimoEvento && e0.ultimoEvento.tipo === 'descarte' && e0.ultimoEvento.jogador === j)) erro('só dá para bater logo depois de descartar, ficando com 9 cartas');
      (ev.cartas || []).forEach((k) => cartaOk(k));
      if (!Array.isArray(ev.cartas) || ev.cartas.length !== REGRAS.cartasPorJogador) erro('para bater é preciso mostrar as 9 cartas');
      const jogos = separarEmJogos(ev.cartas);
      if (!jogos || jogos.length !== REGRAS.jogosParaBater) erro('essas 9 cartas não formam 3 jogos');
      const conhecidas = e.maos[j].conhecidas.map((c) => c.c);
      if (!contido(conhecidas, ev.cartas)) erro(`as cartas mostradas não batem com o que se sabe da mão de ${quem(e, j)} (${conhecidas.map(nome).join(' ')})`);
      revelar(e, j, ev.cartas, 'batida');
      e.maos[j].visivel = true;
      e.batedor = j; e.jogosBatida = jogos;
      registrarRevelacao(e.memoria[j], { cartas: ev.cartas, motivo: 'bateu', turno: e.turno, t });
      if (e.forFeito) e.fase = 'fim';
      break;
    }
    case 'for': {
      jogadorOk(e, j); cartaOk(ev.carta);
      if (e.forFeito) erro(`o for já saiu (${quem(e, e.forFeito.jogador)} fez primeiro)`);
      const uc = e.ultimaCompra;
      if (!(e.vez === j && e.fase === 'descartar' && uc && uc.jogador === j)) erro('o for só vale na hora da compra, na vez da pessoa');
      if (uc.origem !== 'monte') erro('o for só vale com carta comprada do monte (do lixo não vale)');
      const jogo = ev.jogo || [];
      jogo.forEach((k) => cartaOk(k));
      if (!isJogo(jogo)) erro('o for precisa ser em cima de um jogo pronto (sequência ou trinca)');
      const fors = cartasDoFor(jogo);
      if (!fors.includes(ev.carta)) erro(`${nome(ev.carta)} não é for desse jogo (o for dele é ${fors.map(nome).join(' ou ') || 'nenhum'})`);
      if (e.batedor === j) {
        if (!e.jogosBatida.some((g) => mesmasCartas(g, jogo))) erro('quem bateu só faz for num dos jogos com que bateu');
      } else if (!REGRAS.forAntesDeBater) erro('só quem bateu pode fazer o for');
      if (uc.carta && uc.carta !== ev.carta) erro(`a carta comprada foi ${nome(uc.carta)}, não ${nome(ev.carta)}`);
      if (!uc.carta) {
        if (slotsDesconhecidos(e, j) < 1) erro('carta comprada não encontrada');
        adicionar(e, j, ev.carta, 'for');
        uc.carta = ev.carta;
      }
      if (e.batedor !== j) revelar(e, j, jogo, 'for');
      e.maos[j].conhecidas.forEach((c) => { if (c.c === ev.carta) c.visivel = true; });
      e.forFeito = { jogador: j, carta: ev.carta, jogo: jogo.slice(), turno: e.turno };
      registrarRevelacao(e.memoria[j], { cartas: [...jogo, ev.carta], motivo: 'for', turno: e.turno, t });
      if (e.batedor !== null) e.fase = 'fim';
      break;
    }
    case 'baixou':
    case 'revelou': {
      jogadorOk(e, j);
      if (e.batedor === j) erro(`${quem(e, j)} já bateu e todas as cartas estão à mostra`);
      (ev.cartas || []).forEach((k) => cartaOk(k));
      if (!ev.cartas?.length) erro('nenhuma carta informada');
      if (ev.tipo === 'baixou' && !separarEmJogos(ev.cartas)) erro('as cartas baixadas não formam jogos');
      if (j === e.eu) {
        if (slotsDesconhecidos(e, j) === 0 && !contido(ev.cartas, e.maos[j].conhecidas.map((c) => c.c))) erro('essas cartas não estão na sua mão');
      }
      revelar(e, j, ev.cartas, ev.tipo === 'baixou' ? 'baixou' : 'revelada');
      registrarRevelacao(e.memoria[j], { cartas: ev.cartas, motivo: ev.tipo, turno: e.turno, t });
      break;
    }
    case 'reembaralhar': {
      if (e.monte > 0) erro('ainda tem carta no monte');
      if (e.fase !== 'comprar') erro('só se reembaralha na hora de comprar');
      if (e.lixo.length < 2) erro('não há cartas suficientes no lixo para reembaralhar');
      const topo = e.lixo[e.lixo.length - 1];
      const vai = e.lixo.slice(0, -1);
      e.lixo = [topo];
      e.monte = vai.length;
      e.monteComp = Object.fromEntries(contar(vai));
      e.reembaralhos++;
      break;
    }
    default: erro(`evento desconhecido: ${ev.tipo}`);
  }
  e.ultimoEvento = { tipo: ev.tipo, jogador: j ?? null };
  return e;
}
