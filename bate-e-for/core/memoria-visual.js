// Memória visual: transforma as leituras da câmera (cartas + caixas, quadro a quadro) em fatos estáveis.
//  • Sua mão: cantos de carta lado a lado (3 ou mais, do mesmo tamanho) formam o leque.
//    Cada carta do leque ganha "provas" a cada leitura. A mão NÃO é esquecida quando sai de vista:
//    uma carta só sai quando o jogo diz que você a descartou (esquecer()).
//  • Mesa/lixo: uma carta sozinha (fora do leque), firme em várias leituras seguidas, que não estava lá.
//    Se várias cartas abertas aparecem juntas na mesa (jogos baixados), nada é registrado: não dá para saber qual é o lixo.
// Não decide jogadas: só diz "vi esta mão" e "apareceu esta carta na mesa". Quem decide é o núcleo da partida (visao.js).
// Caixas: [x, y, w, h] em fração da imagem (0–1), canto superior esquerdo.

const chaveDoModelo = (n) => n.slice(0, -1) + n.slice(-1).toLowerCase(); // '10H' → '10h'
const cx = (b) => b[0] + b[2] / 2, cy = (b) => b[1] + b[3] / 2;

export const PADRAO = {
  nota: 0.6,          // leitura abaixo disso é ignorada
  provasMao: 3,       // leituras no leque para uma carta entrar na mão
  janelaRecente: 60,  // leituras de leque usadas para ver o que está na mão AGORA (compra nova)
  mesaJanelaMs: 2000, mesaFirmeMs: 1200, // carta na mesa: vista em 60% das leituras dos últimos 2 s, há pelo menos 1,2 s
  mesaFirme: 3,       // e em pelo menos 3 leituras
  zonaMaoMs: 1500,    // por quanto tempo vale a região do leque depois que ele sai de vista
  mesaVistaMs: 4000,  // uma carta da mesa que sumiu e voltou dentro deste tempo não conta como nova
  mesaMax: 2,         // mais do que isto de cartas abertas na mesa ao mesmo tempo: não é o lixo
};

export class MemoriaVisual {
  constructor(opcoes = {}) {
    this.o = { ...PADRAO, ...opcoes };
    this.zerar();
  }

  zerar() {
    this.mao = new Map();    // carta → { provas, copias, duplas, recentes: [] }
    this.leituraLeque = 0;   // conta as leituras em que um leque foi visto
    this.mesaHist = [];      // últimas leituras: { t, cartas: Set } das cartas soltas na mesa
    this.mesaDesde = new Map(); // carta → desde quando aparece solta na mesa sem sumir
    this.zona = null;        // região da mão: { x0, x1, y0, y1, t } (o leque e as cartas abaixo dele)
    this.mesaFirmes = new Set();
    this.mesaVistas = new Map(); // carta → quando foi vista firme na mesa pela última vez
    this.alturaLeque = 0;    // tamanho médio dos cantos do leque (cartas na mão ficam maiores que as da mesa)
    this.ultimaMao = '';
  }

  // Uma leitura da câmera. dets: [{ name: '10H', score, box }]. maxMao: quantas cartas a mão pode ter agora.
  quadro(dets, t = 0, maxMao = 10) {
    const o = this.o;
    const vistos = dedup(dets.filter((d) => d.score >= o.nota).map((d) => ({ k: chaveDoModelo(d.name), b: d.box, s: d.score })));
    const grupos = agrupar(vistos);
    const leque = grupos.filter((g) => new Set(g.map((d) => d.k)).size >= 3).flat();
    const noLeque = new Set(leque.map((d) => d.k));
    const eventos = [];

    // ---- mão ----
    if (leque.length) {
      this.leituraLeque++;
      const alt = mediana(leque.map((d) => d.b[3]));
      // Primeira vez que a mão aparece: o que se achava "na mesa" antes disso é reavaliado já com a regra do tamanho.
      if (!this.alturaLeque) { this.mesaHist = []; this.mesaDesde.clear(); }
      this.alturaLeque = this.alturaLeque ? this.alturaLeque * 0.8 + alt * 0.2 : alt;
      const vezes = contarCopias(leque);
      for (const [k, n] of vezes) {
        const m = this.mao.get(k) || novaCarta();
        m.provas++;
        m.recentes.push(this.leituraLeque);
        if (vezes.has(irmao(k))) m.comIrmao++;
        if (n >= 2) { m.duplas++; if (vezes.has(irmao(k))) m.duplasComIrmao++; }
        if (m.duplas >= 5 && m.duplas >= 0.3 * m.provas) m.copias = 2; // dois baralhos: duas iguais lado a lado em várias leituras
        this.mao.set(k, m);
      }
      // A mão segurada ocupa o leque e o resto das cartas abaixo dele (o canto de baixo de uma carta também aparece ali).
      const h = this.alturaLeque, w = mediana(leque.map((d) => d.b[2]));
      this.zona = {
        x0: Math.min(...leque.map((d) => d.b[0])) - 0.8 * w, x1: Math.max(...leque.map((d) => d.b[0] + d.b[2])) + 0.8 * w,
        y0: Math.min(...leque.map((d) => d.b[1])) - 0.5 * h, y1: Math.max(...leque.map((d) => d.b[1] + d.b[3])) + 3 * h, t,
      };
      for (const m of this.mao.values()) while (m.recentes.length && m.recentes[0] <= this.leituraLeque - o.janelaRecente) m.recentes.shift();
    }
    const lista = this.maoVista(maxMao);
    const sig = lista.join(',');
    if (sig !== this.ultimaMao) { this.ultimaMao = sig; eventos.push({ tipo: 'mao', cartas: lista }); }

    // ---- mesa / lixo ----
    // Uma carta solta conta como mesa se não está no leque agora e é bem menor que as cartas da mão.
    const zona = this.zona && t - this.zona.t <= o.zonaMaoMs ? this.zona : null;
    const soltos = grupos.filter((g) => new Set(g.map((d) => d.k)).size < 3).flat()
      .filter((d) => !noLeque.has(d.k) && !this.pareceDaMao(d) && !(zona && dentro(zona, d.b) && d.b[3] > 0.55 * this.alturaLeque));
    const agora = new Set(soltos.map((d) => d.k));
    this.mesaHist.push({ t, cartas: agora });
    while (this.mesaHist.length && this.mesaHist[0].t <= t - o.mesaJanelaMs) this.mesaHist.shift();
    for (const k of [...this.mesaDesde.keys()]) if (!agora.has(k) && !this.mesaHist.slice(-3).some((q) => q.cartas.has(k))) this.mesaDesde.delete(k);
    for (const k of agora) if (!this.mesaDesde.has(k)) this.mesaDesde.set(k, t);
    const cont = new Map();
    this.mesaHist.forEach((q) => q.cartas.forEach((k) => cont.set(k, (cont.get(k) || 0) + 1)));
    const lidas = this.mesaHist.length;
    const firmes = new Set([...cont].filter(([k, n]) => n >= o.mesaFirme && n >= 0.6 * lidas
      && t - (this.mesaDesde.get(k) ?? t) >= o.mesaFirmeMs).map(([k]) => k));
    const novas = [...firmes].filter((k) => !this.mesaFirmes.has(k) && !(t - (this.mesaVistas.get(k) ?? -Infinity) < o.mesaVistaMs));
    // Só depois de ver sua mão uma vez: antes disso não dá para separar carta da mão de carta da mesa pelo tamanho.
    // (Uma carta que já estava na mesa antes disso é anunciada assim que a mão aparece.)
    if (this.alturaLeque) {
      for (const k of firmes) this.mesaVistas.set(k, t);
      if (novas.length === 1 && firmes.size <= o.mesaMax) eventos.push({ tipo: 'mesa_nova', carta: novas[0] });
      this.mesaFirmes = firmes;
    }

    return { leque: [...noLeque], mesa: [...firmes], eventos };
  }

  // Carta solta grande (perto do rosto) é da mão, não da mesa. Uma carta que está na sua mão
  // só conta como mesa se estiver bem pequena (longe: foi para o lixo).
  pareceDaMao(d) {
    if (!this.alturaLeque) return false;
    const r = d.b[3] / this.alturaLeque;
    return this.temNaMao(d.k) ? r > 0.6 : r > 0.75;
  }

  temNaMao(k) { return (this.mao.get(k)?.provas || 0) >= this.o.provasMao; }

  // Cartas da mão que a câmera já confirmou (com repetidas). Se houver mais do que cabem,
  // ficam as que aparecem no leque recentemente (uma carta lida errado some da conta assim).
  maoVista(maxMao = 10) {
    const forca = (m) => m.recentes.length * 1000 + m.provas;
    let ok = [...this.mao].filter(([, m]) => m.provas >= this.o.provasMao);
    // Mesmo número e mesma cor (3♥/3♦, 9♠/9♣) quase nunca vistos juntos: é uma carta só, lida ora de um jeito, ora de outro.
    ok = ok.filter(([k, m]) => {
      const i = this.mao.get(irmao(k));
      if (!i || i.provas < this.o.provasMao || juntas(m, i)) return true;
      return forca(m) > forca(i) || (forca(m) === forca(i) && k < irmao(k));
    });
    ok.sort((a, b) => forca(b[1]) - forca(a[1]));
    const out = [];
    for (const [k, m] of ok) {
      // Duas iguais lado a lado quando a irmã de cor também está na mão: só vale se as três já apareceram juntas.
      const i = this.mao.get(irmao(k));
      const copias = m.copias > 1 && i && i.provas >= this.o.provasMao && juntas(m, i) && m.duplasComIrmao < 2 ? 1 : m.copias;
      for (let c = 0; c < copias && out.length < maxMao; c++) out.push(k);
    }
    return out.sort();
  }

  // O jogo confirmou que esta carta saiu da sua mão (descarte): esquece uma cópia.
  esquecer(k) {
    const m = this.mao.get(k);
    if (!m) return;
    if (m.copias > 1) { m.copias--; m.duplas = 0; } else this.mao.delete(k);
    this.ultimaMao = '';
  }

  // Guarda/restaura (a mão vista sobrevive a recarregar a página)
  paraSalvar() { return { mao: [...this.mao].map(([k, m]) => [k, m.provas, m.copias, m.comIrmao]), alturaLeque: this.alturaLeque }; }
  carregar(d) {
    if (!d) return;
    this.mao = new Map((d.mao || []).map(([k, provas, copias, comIrmao = 0]) => [k, { ...novaCarta(), provas, copias, comIrmao }]));
    this.alturaLeque = d.alturaLeque || 0;
  }
}

const novaCarta = () => ({ provas: 0, copias: 1, duplas: 0, duplasComIrmao: 0, comIrmao: 0, recentes: [] });
// Mesmo número, outro naipe da mesma cor: as trocas de leitura mais comuns (♥↔♦, ♠↔♣).
const IRMAO = { h: 'd', d: 'h', s: 'c', c: 's' };
export const irmao = (k) => k.slice(0, -1) + IRMAO[k.slice(-1)];
// As duas foram vistas lado a lado num bom pedaço das leituras (não é só uma lida de dois jeitos).
const juntas = (m, i) => m.comIrmao >= 3 && m.comIrmao >= 0.25 * Math.min(m.provas, i.provas);
const dentro = (z, b) => cx(b) >= z.x0 && cx(b) <= z.x1 && cy(b) >= z.y0 && cy(b) <= z.y1;

// O mesmo canto lido duas vezes (caixas quase em cima uma da outra) conta uma vez só.
function dedup(ds) {
  const out = [];
  for (const d of ds.sort((a, b) => b.s - a.s)) if (!out.some((e) => e.k === d.k && iou(e.b, d.b) > 0.4)) out.push(d);
  return out;
}

// Junta cantos vizinhos de tamanho parecido (o leque: lado a lado, mesma altura).
function agrupar(ds) {
  const pai = ds.map((_, i) => i);
  const raiz = (i) => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) {
    const a = ds[i].b, b = ds[j].b;
    const h = Math.max(a[3], b[3]), w = Math.max(a[2], b[2]);
    if (Math.max(a[3], b[3]) / Math.min(a[3], b[3]) > 1.7) continue;
    if (Math.abs(cy(a) - cy(b)) <= 1.2 * h && Math.abs(cx(a) - cx(b)) <= 2.4 * w) pai[raiz(i)] = raiz(j);
  }
  const g = new Map();
  ds.forEach((d, i) => { const r = raiz(i); (g.get(r) || g.set(r, []).get(r)).push(d); });
  return [...g.values()];
}

// Duas caixas iguais lado a lado (mesma altura) = duas cartas iguais. O canto de baixo da mesma carta fica na diagonal.
function contarCopias(ds) {
  const por = new Map();
  for (const d of ds) (por.get(d.k) || por.set(d.k, []).get(d.k)).push(d.b);
  const out = new Map();
  for (const [k, bs] of por) {
    let n = 1;
    for (let i = 0; i < bs.length && n < 2; i++) for (let j = i + 1; j < bs.length; j++) {
      const a = bs[i], b = bs[j], h = Math.max(a[3], b[3]), w = Math.max(a[2], b[2]);
      if (Math.abs(cy(a) - cy(b)) < 0.8 * h && Math.abs(cx(a) - cx(b)) > 0.6 * w) { n = 2; break; }
    }
    out.set(k, n);
  }
  return out;
}

function iou(a, b) {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  return i / (a[2] * a[3] + b[2] * b[3] - i + 1e-9);
}
const mediana = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] || 0; };
