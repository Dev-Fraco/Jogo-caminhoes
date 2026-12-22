// MixedRealityInterface — painéis com os dados reais da partida (vindos do núcleo em core/).
// Cada painel é independente: agarra, move, muda de tamanho, fecha no ✕ e volta pelo Menu.
// Os painéis só MOSTRAM o que o núcleo calculou; não fazem conta nenhuma de jogo aqui.
import { widget, chip, txt, aurora, F, PX, C } from './widgets.js';
import { nome, naipe, VALORES, NAIPES, SIMBOLO } from './core/cartas.js';
import { pct } from './core/probabilidade.js';

const red = (k) => naipe(k) === 'h' || naipe(k) === 'd';
const corCarta = (k) => (red(k) ? '#ff8aa0' : C.ink);
const P = (x) => (x == null ? '–' : pct(x).replace('.', ','));
const GRAD = (g) => (x0, w) => aurora(g, x0, 0, x0 + w, 0);
const SUAVE = 'rgba(255,255,255,0.08)';

// Texto que corta com "…" se não couber
function linha(g, s, x, y, maxW, size, color = C.sub, weight = 500) {
  g.font = `${weight} ${size}px ${F}`;
  let t = String(s);
  if (g.measureText(t).width > maxW) { while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); t += '…'; }
  return txt(g, t, x, y, size, color, weight);
}
function cabecalho(g, w, s, extra) {
  g.fillStyle = aurora(g, 46, 60, 74, 88); g.beginPath(); g.arc(60, 74, 11, 0, Math.PI * 2); g.fill();
  const tw = txt(g, s, 86, 74, 40, C.ink, 700);
  if (extra) chip(g, 86 + tw + 18, 74, extra[0], 24, { fill: extra[1] || 'rgba(255,255,255,0.08)', color: extra[2] || C.sub, weight: 600 });
}
// Fila de chips de cartas; devolve o x final
function cartas(g, lista, x, y, size = 28, estilo = () => ({})) {
  for (const k of lista) x += chip(g, x, y, nome(k), size, { color: corCarta(k), fill: SUAVE, ...estilo(k) }) + 6;
  return x;
}

// Painel clicável genérico
function painel(id, W, H, desenhar, opts = {}) {
  const CW = Math.round(W * PX), CH = Math.round(H * PX);
  let regioes = [], sujo = true, acc = 0, pulso = 0;
  const root = widget(id, W, H, () => {}, opts);
  const ud = root.userData;
  const area = (x, y, w, h, fn) => regioes.push({ x, y, w, h, fn });
  const botao = (g, x, y, s, fn, o = {}) => { const size = o.size || 28; const w = chip(g, x, y, s, size, o); const x0 = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x; area(x0, y - size, w, size * 2, fn); return w; };
  const render = () => { regioes = []; ud.face.redraw((g, w, h) => desenhar(g, w, h, botao, area)); sujo = false; };
  ud.render = render;
  ud.sujo = () => { sujo = true; };
  ud.front.userData.click = (u, v) => {
    const x = u * CW, y = v * CH;
    const r = regioes.find((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h);
    if (!r) return false; // fora dos botões: agarra o painel
    r.fn(); pulso = 1; render();
    return true;
  };
  ud.tick = (t, dt) => {
    ud.baseTick(t, dt);
    pulso = Math.max(0, pulso - dt * 5); ud.body.scale.multiplyScalar(1 - 0.02 * pulso);
    const agora = performance.now(); // relógio real: redesenha no máximo 5×/s mesmo se os quadros atrasarem
    if (sujo && agora - acc > 200 && root.visible) { acc = agora; render(); }
  };
  render();
  return root;
}


// ---------------- 0. Mesa ao vivo (painel principal) ----------------
// Tudo o que importa num olhar: a jogada recomendada, a sua mão em cartas grandes e o lixo.
// Cartas desenhadas como cartas de verdade: fundo branco, número e naipe grandes, vermelho ou preto.
function cartaGrande(g, k, x, y, w, { destaque = null, apagada = false, rotulo = null } = {}) {
  const h = w * 1.4, r = w * 0.1;
  g.save();
  if (apagada) g.globalAlpha = 0.45;
  g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = w * 0.12; g.shadowOffsetY = w * 0.04;
  g.fillStyle = k ? '#fbfbfd' : 'rgba(255,255,255,0.08)';
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fill();
  g.shadowColor = 'transparent';
  if (!k) {
    g.strokeStyle = 'rgba(255,255,255,0.28)'; g.setLineDash([w * 0.08, w * 0.06]); g.lineWidth = w * 0.025;
    g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); g.setLineDash([]);
    txt(g, '?', x + w / 2, y + h / 2, w * 0.5, 'rgba(255,255,255,0.4)', 700, 'center');
  } else {
    const cor = red(k) ? '#d91a3c' : '#0f172a', v = k.slice(0, -1), sym = SIMBOLO[naipe(k)];
    g.fillStyle = cor; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const fs = v === '10' ? w * 0.42 : w * 0.5;
    g.font = `800 ${fs}px ${F}`; g.fillText(v, x + w * 0.09, y + w * 0.52);
    g.font = `700 ${w * 0.36}px ${F}`; g.fillText(sym, x + w * 0.1, y + w * 0.9);
    g.font = `700 ${w * 0.62}px ${F}`; g.textAlign = 'right'; g.fillText(sym, x + w * 0.92, y + h - w * 0.12);
  }
  if (destaque) {
    g.strokeStyle = destaque; g.lineWidth = w * 0.06;
    g.beginPath(); g.roundRect(x - w * 0.03, y - w * 0.03, w * 1.06, h + w * 0.06, r * 1.2); g.stroke();
  }
  g.restore();
  if (rotulo) chip(g, x + w / 2, y + h + w * 0.2, rotulo[0], Math.max(20, w * 0.15), { align: 'center', fill: rotulo[1], color: '#fff', weight: 800 });
  return h;
}
const ACAO_COR = { comprar_lixo: '#34d399', comprar_monte: '#22d3ee', descartar: '#fb7185', bater: '#fbbf24', declarar_for: '#fbbf24', aguardar: 'rgba(235,238,248,0.8)', ler_mao: '#a5f3fc' };

function painelMesaAoVivo(ctx) {
  return painel('mesa', 0.64, 0.5, (g, w, h, botao) => {
    const a = ctx.analise(1), vis = ctx.visao?.() || {};
    const M = 50;
    // ---- linha de cima: de quem é a vez + estado da câmera ----
    const e = a?.estado;
    const vez = !e ? 'Sem partida' : e.fase === 'fim' ? 'Partida encerrada' : e.vez === e.eu ? `Sua vez · ${e.fase === 'comprar' ? 'comprar' : 'descartar'}` : `Vez de ${e.jogadores[e.vez]}`;
    chip(g, M, 62, vez, 30, { fill: e && e.vez === e.eu ? GRAD(g) : 'rgba(255,255,255,0.10)', weight: 800 });
    const cam = !vis.temCam ? ['câmera desligada', 'rgba(251,113,133,0.3)'] : vis.status !== 'pronto' ? ['carregando leitor…', 'rgba(251,191,36,0.25)'] : vis.pausa ? ['leitura pausada', 'rgba(255,255,255,0.1)'] : ['● lendo a mesa', 'rgba(52,211,153,0.22)'];
    chip(g, w - M, 62, cam[0], 26, { align: 'right', fill: cam[1], weight: 700 });
    if (!a) { txt(g, 'Comece uma partida (Menu → Partida)', M, 220, 52, C.ink, 800); return; }

    // ---- jogada recomendada ----
    const r = a.estrategia;
    g.save(); g.font = `800 64px ${F}`;
    let tit = r.titulo; while (g.measureText(tit).width > w - 2 * M && tit.length > 4) tit = tit.slice(0, -2) + '…';
    g.restore();
    txt(g, tit, M, 165, 64, ACAO_COR[r.acao] || C.ink, 800);
    if (r.razoes?.[0]) linha(g, r.razoes[0], M, 228, w - 2 * M, 30, C.sub, 500);

    // ---- minha mão ----
    const m = a.minhaMao, mao = e.maos[e.eu];
    const yM = 300, nCartas = e.maos[e.eu].n, cw = Math.min(150, Math.floor((w - 2 * M - 60) / Math.max(nCartas, 1)) - 10);
    if (!m.conhecida) {
      const vistas = (vis.vistas || []).slice(0, mao.n);
      txt(g, `Sua mão: vi ${vistas.length} de ${mao.n}`, M, yM - 18, 34, '#a5f3fc', 800);
      txt(g, 'mostre o leque aberto, devagar', M + 430, yM - 18, 28, C.sub, 500);
      for (let i = 0; i < mao.n; i++) cartaGrande(g, vistas[i] || null, M + i * (cw + 14), yM + 40, cw, { apagada: false });
    } else {
      const jogos = m.jogosProntos || [], usados = [];
      for (const j of jogos) usados.push(...j);
      const resto = [...m.mao]; for (const k of usados) { const i = resto.indexOf(k); if (i >= 0) resto.splice(i, 1); }
      txt(g, m.falta === 0 ? 'Sua mão · 3 jogos: pode bater!' : `Sua mão · faltam ${m.falta} para bater`, M, yM - 18, 34, m.falta === 0 ? C.ok : C.ink, 800);
      let x = M;
      let marcada = false; // com duas cartas iguais, só uma ganha a marca
      const marca = (k) => { if (!marcada && r.carta === k && ['descartar', 'bater'].includes(r.acao)) { marcada = true; return ['#fb7185', ['descarte', 'rgba(225,29,72,0.9)']]; } return [null, null]; };
      for (const j of jogos) {
        const x0 = x;
        for (const k of j) { const [d, rot] = marca(k); cartaGrande(g, k, x, yM + 40, cw, { destaque: d, rotulo: rot }); x += cw + 8; }
        g.fillStyle = 'rgba(52,211,153,0.85)'; g.beginPath(); g.roundRect(x0, yM + 40 + cw * 1.4 + 14, x - x0 - 8, 8, 4); g.fill();
        x += 22;
      }
      for (const k of resto) { const [d, rot] = marca(k); cartaGrande(g, k, x, yM + 40, cw, { destaque: d, rotulo: rot }); x += cw + 8; }
    }

    // ---- último registro (com desfazer): mostra em tempo real o que a memória guardou ----
    const ult = ctx.partida.log.filter((x) => x.status === 'ok').slice(-1)[0];
    if (ult) {
      const quem = ult.jogador != null ? (ult.jogador === e.eu ? 'Você' : e.jogadores[ult.jogador]) : '';
      const carta = ult.carta ? nome(ult.carta) : ult.tipo === 'compra_monte' ? '(carta não vista)' : ult.tipo === 'minha_mao' ? `${ult.cartas.length} cartas` : '';
      const yU = h - 50;
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.beginPath(); g.roundRect(M - 10, yU - 34, w - 2 * M + 20, 68, 20); g.fill();
      linha(g, `Último registro: ${quem} ${ACAO[ult.tipo] || ult.tipo} ${carta}${ult.origem === 'camera' ? ' (câmera)' : ''}`, M + 8, yU, w - 2 * M - 260, 30, C.ink, 600);
      botao(g, w - M, yU, '↶ Desfazer', () => ctx.partida.desfazer(), { align: 'right', size: 28, fill: 'rgba(255,255,255,0.14)' });
    }

    // ---- lixo ----
    const yL = 640, lix = e.lixo.slice().reverse();
    txt(g, `Lixo · ${e.lixo.length} carta${e.lixo.length === 1 ? '' : 's'}`, M, yL, 34, C.ink, 800);
    txt(g, `monte: ${Math.round(e.monte)}`, M + 330, yL, 28, C.sub, 500);
    if (!lix.length) { txt(g, 'olhe para o lixo: cada carta nova é guardada', M, yL + 90, 30, C.sub, 500); return; }
    const pegar = r.acao === 'comprar_lixo';
    cartaGrande(g, lix[0], M, yL + 40, 190, { destaque: pegar ? '#34d399' : 'rgba(255,255,255,0.9)', rotulo: pegar ? ['pegue', 'rgba(16,185,129,0.95)'] : ['em cima', 'rgba(255,255,255,0.18)'] });
    let x = M + 230;
    for (const k of lix.slice(1, 10)) { cartaGrande(g, k, x, yL + 70, 115, { apagada: true }); x += 128; }
  });
}

// ---------------- 1. Minha mão ----------------
function painelMao(ctx) {
  let compras = 1;
  return painel('mao', 0.44, 0.3, (g, w, h, botao) => {
    const a = ctx.analise(compras);
    if (!a) { cabecalho(g, w, 'Minha mão'); txt(g, 'Comece uma partida no painel Partida', 46, 200, 32, C.sub); return; }
    const m = a.minhaMao;
    if (!m.conhecida) {
      cabecalho(g, w, 'Minha mão');
      const e = a.estado, mao = e.maos[e.eu];
      txt(g, `Conheço ${mao.conhecidas.length} de ${mao.n} cartas`, 46, 170, 34, C.ink, 700);
      txt(g, 'Mostre a mão para a câmera (modo Minha mão)', 46, 230, 28, C.sub);
      txt(g, 'ou registre no painel Registro.', 46, 274, 28, C.sub);
      cartas(g, mao.conhecidas.map((c) => c.c), 46, 350);
      return;
    }
    cabecalho(g, w, 'Minha mão', m.falta === 0 ? ['3 jogos: pode bater', 'rgba(52,211,153,0.2)', C.ok] : [`faltam ${m.falta} p/ bater`, 'rgba(139,92,246,0.22)', '#c4b5fd']);
    // cartas: destaque = usadas nos melhores planos
    let x = 46;
    const val = new Map(m.valor.map((v) => [v.carta, v.valor]));
    for (const k of m.mao) x += chip(g, x, 160, nome(k), 30, { color: corCarta(k), fill: val.get(k) >= 0.99 ? 'rgba(139,92,246,0.35)' : val.get(k) > 0 ? SUAVE : 'rgba(255,255,255,0.03)' }) + 6;
    txt(g, 'roxo = está em todos os melhores planos · apagada = não entra em nenhum', 46, 212, 22, C.faint);
    // jogos prontos
    x = 46;
    txt(g, 'Prontos', 46, 268, 24, C.faint, 600); x = 170;
    if (!m.jogosProntos.length) txt(g, 'nenhum ainda', x, 268, 26, C.sub);
    for (const j of m.jogosProntos) { x = cartas(g, j, x, 268, 24, () => ({ fill: 'rgba(52,211,153,0.16)' })) + 18; }
    // cartas úteis
    txt(g, 'Te ajudam', 46, 330, 24, C.faint, 600);
    x = 190;
    if (!m.uteis.length) txt(g, m.falta === 0 ? '—' : 'nenhuma sobrando', x, 330, 26, C.sub);
    for (const u of m.uteis.slice(0, 7)) { if (x > w - 200) break; x += chip(g, x, 330, `${nome(u.carta)} ×${+u.noMonte.toFixed(1)}`, 24, { color: corCarta(u.carta), fill: u.restam === 1 ? 'rgba(251,191,36,0.14)' : SUAVE }) + 6; }
    if (m.uteis.length > 7) txt(g, `+${m.uteis.length - 7}`, x + 4, 330, 24, C.faint);
    // chance de melhorar
    g.font = `800 76px ${F}`; g.fillStyle = aurora(g, 46, 400, 300, 470); g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(P(m.chanceMelhorarN), 44, 430);
    txt(g, compras === 1 ? 'de melhorar na próxima compra do monte' : `de melhorar em ${compras} compras do monte`, 46, 488, 24, C.sub);
    let bx = w - 46;
    for (const d of [5, 3, 1]) bx -= botao(g, bx, 430, d === 1 ? '1 compra' : `${d}`, () => { compras = d; }, { align: 'right', fill: d === compras ? GRAD(g) : 'rgba(255,255,255,0.10)' }) + 10;
    if (m.bloqueadas.length) linha(g, `Sem saída: ${m.bloqueadas.slice(0, 2).map((b) => `${b.tem.map(nome).join(' ')} (as 2 ${nome(b.falta)} saíram)`).join(' · ')}`, 46, h - 90, w - 92, 24, C.bad);
    linha(g, `Cartas raras (1 cópia): ${a.raridade.raras.length} · esgotadas: ${a.raridade.esgotadas.length}`, 46, h - 46, w - 92, 22, C.faint);
  });
}

// ---------------- 2. Adversários ----------------
function painelAdversarios(ctx) {
  let sel = null;
  return painel('adversarios', 0.46, 0.34, (g, w, h, botao) => {
    const a = ctx.analise(1);
    cabecalho(g, w, 'Adversários');
    if (!a) { txt(g, 'Comece uma partida no painel Partida', 46, 200, 32, C.sub); return; }
    const advs = a.adversarios.filter(Boolean);
    if (!advs.some((x) => x.jogador === sel)) sel = advs[0]?.jogador ?? null;
    let x = 46;
    for (const ad of advs) x += botao(g, x, 150, ad.nome, () => { sel = ad.jogador; }, { fill: ad.jogador === sel ? GRAD(g) : 'rgba(255,255,255,0.10)' }) + 10;
    const ad = advs.find((x2) => x2.jogador === sel);
    if (!ad) return;
    const e = a.estado;
    txt(g, `${ad.cartasNaMao} cartas · ${ad.escondidas} desconhecidas${e.vez === ad.jogador ? ' · é a vez dele(a)' : ''}`, 46, 214, 26, C.sub);
    let y = 270;
    // comprovadas
    txt(g, 'Comprovadas', 46, y, 24, C.ok, 700);
    if (!ad.comprovadas.length) txt(g, 'nenhuma: tudo o que ele(a) tem é desconhecido', 230, y, 24, C.sub);
    x = 230;
    for (const c of ad.comprovadas.slice(0, 9)) { if (x > w - 160) break; x += chip(g, x, y, `${nome(c.carta)} ${c.origem === 'lixo' ? '· lixo' : ''}`, 24, { color: corCarta(c.carta), fill: 'rgba(52,211,153,0.14)' }) + 6; }
    y += 62;
    if (ad.bateu) {
      txt(g, 'Bateu com', 46, y, 24, C.faint, 600);
      x = 230; for (const j of ad.jogosVisiveis) x = cartas(g, j, x, y, 22) + 14;
      y += 56;
      if (ad.chanceFor) txt(g, `Chance de ele(a) fazer o for na próxima compra: ${P(ad.chanceFor.proxima)} (exato: jogos à mostra)`, 46, y, 24, C.sub);
      y += 56;
    } else {
      // possíveis
      txt(g, 'Possíveis', 46, y, 24, '#a5f3fc', 700);
      const comb = ad.combinacoes.filter((c) => c.forca >= 2 || c.bloqueada).slice(0, 3);
      if (!comb.length) txt(g, ad.combinacoes.length ? `${ad.combinacoes.length} jogos combinam com as comprovadas (1 carta cada)` : '—', 230, y, 24, C.sub);
      x = 230;
      for (const c of comb) {
        const s = `${c.tem.map(nome).join(' ')} + ${c.faltam.map((f) => `${nome(f.carta)}(${f.restam})`).join(' ')}${c.bloqueada ? ' ✕' : ''}`;
        x += chip(g, x, y, s, 22, { fill: c.bloqueada ? 'rgba(251,113,133,0.14)' : 'rgba(34,211,238,0.12)', color: c.bloqueada ? C.bad : C.ink, weight: 600 }) + 8;
        if (x > w - 120) break;
      }
      y += 62;
      // prováveis
      txt(g, 'Provável querer', 46, y, 24, C.mid, 700);
      x = 262;
      if (!ad.desejadas.length) txt(g, 'sem sinais ainda', x, y, 24, C.sub);
      for (const d of ad.desejadas.slice(0, 6)) { if (x > w - 140) break; x += chip(g, x, y, `${nome(d.carta)} · ${d.forca}`, 22, { color: corCarta(d.carta), fill: d.forca === 'forte' ? 'rgba(251,191,36,0.2)' : SUAVE, weight: 600 }) + 6; }
      y += 62;
    }
    const cp = ad.comportamento;
    linha(g, `Compras: ${cp.comprasLixo} do lixo, ${cp.comprasMonte} do monte${cp.taxaLixo != null ? ` (${P(cp.taxaLixo)} do lixo)` : ''}${cp.naipesDescartadosMuito.length ? ` · larga muito ${cp.naipesDescartadosMuito.map((s) => SIMBOLO[s]).join(' ')}` : ''}`, 46, y, w - 92, 24, C.sub);
    y += 48;
    const pr = ad.proximidade;
    linha(g, `Perto de bater: ${pr.nivel} (${pr.confianca}) ${pr.sinais.length ? '· ' + pr.sinais.join(', ') : ''}`, 46, y, w - 92, 24, pr.nivel === 'alta' || pr.nivel === 'bateu' ? C.bad : C.sub);
    y += 48;
    if (ad.perfil) {
      const pl = ad.perfil.preferenciaLixo;
      linha(g, `Histórico (${ad.perfil.partidas} partidas): pega do lixo ${P(pl.media)} [${P(pl.de)}–${P(pl.ate)}], confiança ${pl.confianca}`, 46, y, w - 92, 22, C.faint);
      y += 40;
    }
    const k = ad.conhecimento?.find((x) => x.tipo === 'padrao') || ad.conhecimento?.[0];
    if (k) linha(g, `${k.tipo === 'padrao' ? 'Padrão' : 'Hipótese'}: ${k.texto}`, 46, y, w - 92, 22, k.tipo === 'padrao' ? '#c4b5fd' : C.mid);
    txt(g, 'comprovada = certeza · possível = dá para montar · provável = sinal, não certeza', 46, h - 40, 20, C.faint);
  });
}

// ---------------- 3. Memória da partida ----------------
const ACAO = { minha_mao: 'mão lida', lixo_inicial: 'carta inicial do lixo', compra_monte: 'comprou do monte', compra_lixo: 'pegou do lixo', descarte: 'descartou', bateu: 'BATEU', for: 'fez o FOR', baixou: 'baixou jogo', revelou: 'mostrou', reembaralhar: 'reembaralhou o lixo' };
function painelMemoria(ctx) {
  let topo = 0, sel = null, msg = '';
  return painel('memoria', 0.46, 0.36, (g, w, h, botao, area) => {
    cabecalho(g, w, 'Memória da partida');
    const p = ctx.partida;
    if (!p.ativa) { txt(g, 'Nenhuma partida', 46, 200, 30, C.sub); return; }
    const e = p.estado;
    const log = p.log.filter((x) => x.status !== 'substituido').slice().reverse();
    const N = 8;
    topo = Math.max(0, Math.min(topo, log.length - N));
    txt(g, `${log.length} eventos · turno ${e.turno} · monte ${e.monte} · lixo ${e.lixo.length}`, 46, 130, 24, C.sub);
    let y = 186;
    for (const ev of log.slice(topo, topo + N)) {
      const quem = ev.jogador != null ? e.jogadores[ev.jogador] : (ev.tipo === 'minha_mao' ? e.jogadores[e.eu] : '');
      const carta = ev.carta ? nome(ev.carta) : ev.tipo === 'compra_monte' ? '(carta não vista)' : ev.cartas ? ev.cartas.map(nome).join(' ') : '';
      const hora = new Date(ev.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const on = sel === ev.id;
      g.fillStyle = on ? 'rgba(139,92,246,0.25)' : ev.status === 'ok' ? 'rgba(255,255,255,0.04)' : 'rgba(251,113,133,0.08)';
      g.beginPath(); g.roundRect(40, y - 24, w - 80, 48, 14); g.fill();
      const cor = ev.status === 'ok' ? C.ink : ev.status === 'desfeito' ? C.faint : C.bad;
      txt(g, hora, 56, y, 20, C.faint, 600);
      linha(g, `${quem} ${ACAO[ev.tipo] || ev.tipo} ${carta}`, 160, y, w - 470, 24, cor, 600);
      const fonte = ev.origem === 'camera' ? `câmera ${Math.round((ev.confianca || 0) * 100)}%` : ev.origem === 'correcao' ? 'corrigido' : 'manual';
      txt(g, ev.status === 'ok' ? fonte : ev.status === 'desfeito' ? 'desfeito' : 'inválido', w - 60, y, 20, ev.status === 'ok' ? C.faint : C.bad, 600, 'right');
      area(40, y - 24, w - 80, 48, () => { sel = on ? null : ev.id; });
      y += 54;
    }
    if (log.length > N) {
      botao(g, w - 46, 130, '▲', () => { topo = Math.max(0, topo - N); }, { align: 'right', size: 24 });
      botao(g, w - 110, 130, '▼', () => { topo += N; }, { align: 'right', size: 24 });
    }
    const fy = h - 56;
    let x = 46;
    x += botao(g, x, fy, '↶ Desfazer último', () => { const r = p.desfazer(); msg = r.ok ? 'Desfeito' : r.motivo; }) + 10;
    if (sel != null) {
      x += botao(g, x, fy, 'Remover', () => { const r = p.remover(sel); msg = r.ok ? 'Removido' : r.motivo; sel = null; }, { fill: 'rgba(251,113,133,0.16)', color: C.bad }) + 10;
      const k = ctx.cartaEscolhida();
      const ev = p.log.find((q) => q.id === sel);
      if (k && ev && ev.carta) x += botao(g, x, fy, `Trocar por ${nome(k)}`, () => { const r = p.corrigir(sel, { carta: k }); msg = r.ok ? 'Corrigido' : r.motivo; sel = null; }) + 10;
    }
    const aviso = msg || (p.rejeitados.at(-1) ? `Recusado: ${p.rejeitados.at(-1).motivo}` : '');
    if (aviso) linha(g, aviso, 46, fy - 52, w - 92, 22, msg ? '#a5f3fc' : C.bad, 600);
  });
}

// ---------------- 4. Inteligência estratégica ----------------
function painelEstrategia(ctx) {
  return painel('estrategia', 0.46, 0.27, (g, w, h) => {
    const a = ctx.analise(1);
    if (!a) { cabecalho(g, w, 'Inteligência estratégica'); txt(g, 'Comece uma partida no painel Partida', 46, 200, 30, C.sub); return; }
    const r = a.estrategia;
    cabecalho(g, w, 'Inteligência estratégica', [r.confianca || '—', r.confianca === 'estimativa' ? 'rgba(251,191,36,0.18)' : 'rgba(52,211,153,0.16)', r.confianca === 'estimativa' ? C.mid : C.ok]);
    g.font = `800 64px ${F}`;
    let size = 64; while (size > 36 && g.measureText(r.titulo).width > w - 92) { size -= 4; g.font = `800 ${size}px ${F}`; }
    g.fillStyle = aurora(g, 46, 140, w * 0.7, 210); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(r.titulo, 44, 172);
    let y = 244;
    for (const s of (r.razoes || []).slice(0, 3)) { linha(g, '• ' + s, 46, y, w - 92, 26, C.sub); y += 42; }
    if (r.depois) { linha(g, `Depois: ${r.depois.titulo}`, 46, y, w - 92, 26, C.ok, 700); y += 42; }
    if (r.ranking?.length > 1) {
      txt(g, 'Descarte', 46, h - 110, 22, C.faint, 600);
      let x = 160;
      for (const d of r.ranking.slice(0, 5)) {
        if (x > w - 220) break;
        const risco = d.risco.nivel === 'alto' ? C.bad : d.risco.nivel === 'médio' ? C.mid : null;
        x += chip(g, x, h - 110, `${nome(d.carta)} · falta ${d.falta}`, 22, { color: corCarta(d.carta), fill: d.posicao === 1 ? 'rgba(139,92,246,0.3)' : SUAVE, weight: 600 }) + 6;
        if (risco) { g.fillStyle = risco; g.beginPath(); g.arc(x - 12, h - 132, 6, 0, Math.PI * 2); g.fill(); }
      }
      txt(g, 'ponto vermelho/amarelo = pode ajudar o próximo jogador', 46, h - 60, 20, C.faint);
    }
    const e = a.estado;
    txt(g, e.fase === 'fim' ? 'Partida encerrada' : `Vez de ${e.jogadores[e.vez]} · ${e.fase === 'comprar' ? 'comprar' : 'descartar'}${e.batedor != null ? ` · ${e.jogadores[e.batedor]} bateu` : ''}`, w - 46, h - 32, 22, C.faint, 600, 'right');
  });
}

// ---------------- 5. Aprendizado ----------------
// Mostra o que a memória de longo prazo sabe dos adversários desta mesa, com a classificação de cada informação.
const ROTULO = { validado: ['validado', 'rgba(52,211,153,0.18)', '#34d399'], padrao: ['padrão', 'rgba(139,92,246,0.25)', '#c4b5fd'], hipotese: ['hipótese', 'rgba(251,191,36,0.18)', '#fbbf24'], previsao: ['previsão', 'rgba(251,191,36,0.18)', '#fbbf24'] };
function painelAprendizado(ctx) {
  return painel('aprendizado', 0.46, 0.32, (g, w, h) => {
    cabecalho(g, w, 'Aprendizado');
    txt(g, 'Do histórico de partidas. Só jogadores cadastrados. Nunca muda regras.', 46, 128, 22, C.faint);
    const p = ctx.partida, e = p.estado;
    if (!e) return;
    const c = p.contexto || {};
    let y = 190;
    const advs = e.jogadores.filter((_, j) => j !== e.eu);
    for (const n of advs) {
      if (y > h - 60) break;
      const pr = c.perfis?.[n];
      txt(g, n, 46, y, 30, C.ink, 700);
      if (!pr) { txt(g, ctx.cadastrados.includes(n) ? 'cadastrado, ainda sem partidas' : 'não cadastrado: não é estudado', 240, y, 22, C.faint, 600); y += 56; continue; }
      const pl = pr.preferenciaLixo;
      if (!pl.n) { txt(g, 'cadastrado, ainda sem partidas aprendidas', 240, y, 22, C.faint, 600); y += 56; continue; }
      linha(g, `${pr.partidas} partida(s) · lixo ${P(pl.media)} [${P(pl.de)}–${P(pl.ate)}] em ${pl.n} compras · recente ${P(pr.recenteLixo)}`, 240, y, w - 286, 22, C.sub, 600);
      y += 44;
      for (const k of (c.conhecimento?.[n] || []).slice(0, 2)) {
        const [rot, fill, cor] = ROTULO[k.tipo] || ['?', SUAVE, C.sub];
        const cw = chip(g, 60, y, rot, 20, { fill, color: cor, weight: 700 });
        linha(g, `${k.texto} (${k.observacoes ?? '–'} obs.)`, 70 + cw, y, w - 120 - cw, 22, C.sub);
        y += 40;
      }
      y += 16;
    }
    txt(g, 'Cadastre jogadores e veja o histórico em "Memória e jogadores" (tela inicial).', 46, h - 40, 20, C.faint);
  });
}

// ---------------- 6. Registro manual (e correção) ----------------
function painelRegistro(ctx) {
  let jog = null, acao = 'descarte', valor = null, nnp = null, lista = [], msg = '', msgOk = true;
  ctx.cartaEscolhida = () => (valor && nnp ? valor + nnp : null);
  const ACOES = [['compra_monte', 'Comprou monte'], ['compra_lixo', 'Pegou lixo'], ['descarte', 'Descartou'], ['for', 'For'], ['bateu', 'Bateu'], ['revelou', 'Mostrou'], ['minha_mao', 'Minha mão'], ['lixo_inicial', '1ª do lixo'], ['reembaralhar', 'Reembaralhar']];
  const root = painel('registro', 0.5, 0.33, (g, w, h, botao) => {
    cabecalho(g, w, 'Registro manual');
    const p = ctx.partida;
    if (!p.ativa) { txt(g, 'Comece uma partida no painel Partida', 46, 200, 30, C.sub); return; }
    const e = p.estado;
    if (jog == null || jog >= e.jogadores.length) jog = e.vez;
    let x = 46;
    txt(g, 'Quem', 46, 140, 22, C.faint, 600); x = 130;
    e.jogadores.forEach((n, j) => { x += botao(g, x, 140, n, () => { jog = j; }, { size: 24, fill: j === jog ? GRAD(g) : 'rgba(255,255,255,0.10)' }) + 8; });
    x = 46; let y = 206;
    for (const [id, lab] of ACOES) {
      const cw = chip(g, 0, -100, lab, 22); // mede
      if (x + cw > w - 40) { x = 46; y += 54; }
      x += botao(g, x, y, lab, () => { acao = id; }, { size: 22, fill: id === acao ? GRAD(g) : 'rgba(255,255,255,0.10)' }) + 8;
    }
    // escolher carta
    y += 66; x = 46;
    for (const v of VALORES) x += botao(g, x, y, v, () => { valor = v; }, { size: 24, fill: v === valor ? GRAD(g) : 'rgba(255,255,255,0.10)' }) + 5;
    y += 58; x = 46;
    for (const s of NAIPES) x += botao(g, x, y, SIMBOLO[s], () => { nnp = s; }, { size: 26, color: s === 'h' || s === 'd' ? '#ff8aa0' : C.ink, fill: s === nnp ? GRAD(g) : 'rgba(255,255,255,0.10)' }) + 8;
    const k = ctx.cartaEscolhida();
    x += 20;
    txt(g, k ? `Carta: ${nome(k)}` : 'Carta: —', x, y, 28, k ? corCarta(k) : C.faint, 800);
    // lista (para mão, bateu, for)
    const precisaLista = ['minha_mao', 'bateu', 'for', 'revelou'].includes(acao);
    y += 58;
    if (precisaLista) {
      x = 46;
      x += botao(g, x, y, '+ pôr na lista', () => { if (k) lista.push(k); }, { size: 22 }) + 8;
      x += botao(g, x, y, 'limpar', () => { lista = []; }, { size: 22 }) + 14;
      linha(g, lista.length ? lista.map(nome).join(' ') : (acao === 'for' ? 'lista = as 3 cartas do jogo; carta = o for' : acao === 'bateu' ? 'lista = as 9 cartas (sua mão é usada se for você)' : 'lista vazia'), x, y, w - x - 46, 22, C.sub, 600);
    }
    const fy = h - 50;
    botao(g, w - 46, fy, 'Registrar', () => {
      const ev = { tipo: acao, origem: 'manual' };
      const st = ctx.partida.estado;
      if (!['minha_mao', 'lixo_inicial', 'reembaralhar'].includes(acao)) ev.jogador = jog;
      if (['descarte', 'lixo_inicial', 'for'].includes(acao)) ev.carta = k;
      if (acao === 'compra_monte' && k && jog === st.eu) ev.carta = k;
      if (acao === 'minha_mao') ev.cartas = lista.slice();
      if (acao === 'revelou') ev.cartas = lista.length ? lista.slice() : k ? [k] : [];
      if (acao === 'bateu') ev.cartas = jog === st.eu && lista.length === 0 ? st.maos[st.eu].conhecidas.map((c) => c.c) : lista.slice();
      if (acao === 'for') ev.jogo = lista.slice(0, 3);
      const r = ctx.partida.registrar(ev);
      msg = r.ok ? 'Registrado' : r.motivo; msgOk = r.ok;
      if (r.ok) lista = [];
    }, { align: 'right', fill: GRAD(g), size: 28 });
    if (msg) linha(g, msg, 46, fy, w - 330, 24, msgOk ? C.ok : C.bad, 600);
  });
  return root;
}

// ---------------- 7. Partida ----------------
function painelPartida(ctx) {
  let n = 3, eu = 0, primeiro = 0, confirmar = false, msg = '';
  const nomes = [];
  const nomeDe = (j) => (j === eu ? 'Você' : nomes[j] || `Jogador ${j + 1}`);
  return painel('partida', 0.46, 0.34, (g, w, h, botao) => {
    cabecalho(g, w, 'Partida');
    const p = ctx.partida;
    if (p.ativa) { const e = p.estado; linha(g, `Agora: ${e.jogadores.join(', ')} · vez de ${e.jogadores[e.vez]} · turno ${e.turno}`, 46, 130, w - 92, 24, C.sub); }
    let x;
    txt(g, 'Jogadores', 46, 196, 24, C.faint, 600); x = 230;
    for (const k of [2, 3, 4]) x += botao(g, x, 196, String(k), () => { n = k; eu = Math.min(eu, n - 1); primeiro = Math.min(primeiro, n - 1); }, { fill: k === n ? GRAD(g) : 'rgba(255,255,255,0.10)' }) + 8;
    txt(g, 'Eu sou o', 46, 262, 24, C.faint, 600); x = 230;
    for (let j = 0; j < n; j++) x += botao(g, x, 262, `${j + 1}º`, () => { eu = j; }, { fill: j === eu ? GRAD(g) : 'rgba(255,255,255,0.10)' }) + 8;
    txt(g, 'Começa o', 46, 328, 24, C.faint, 600); x = 230;
    for (let j = 0; j < n; j++) x += botao(g, x, 328, `${j + 1}º`, () => { primeiro = j; }, { fill: j === primeiro ? GRAD(g) : 'rgba(255,255,255,0.10)' }) + 8;
    // quem é quem (toque para trocar entre os cadastrados)
    txt(g, 'Quem é', 46, 394, 24, C.faint, 600); x = 230;
    for (let j = 0; j < n; j++) {
      x += botao(g, x, 394, `${j + 1}º ${nomeDe(j)}`, () => {
        if (j === eu) return;
        const opcoes = [`Jogador ${j + 1}`, ...ctx.cadastrados.filter((c) => !nomes.includes(c) || nomes[j] === c)];
        nomes[j] = opcoes[(opcoes.indexOf(nomeDe(j)) + 1) % opcoes.length];
      }, { size: 24, fill: j !== eu && ctx.cadastrados.includes(nomes[j]) ? 'rgba(139,92,246,0.3)' : 'rgba(255,255,255,0.10)' }) + 8;
      if (x > w - 120) break;
    }
    txt(g, ctx.cadastrados.length ? 'Roxo = cadastrado (a IA estuda e lembra dele).' : 'Nenhum cadastrado: cadastre em "Memória e jogadores" na tela inicial.', 46, 452, 22, C.faint);
    const fy = h - 50;
    let bx = 46;
    bx += botao(g, bx, fy, 'Nova partida', () => {
      const jogadores = Array.from({ length: n }, (_, j) => nomeDe(j));
      if (new Set(jogadores).size !== n) { msg = 'dois lugares com o mesmo nome'; return; }
      p.nova({ jogadores, eu, primeiro }); msg = 'Partida nova. A anterior foi guardada no histórico.';
    }, { fill: GRAD(g) }) + 12;
    bx += botao(g, bx, fy, confirmar ? 'Toque de novo: apagar' : 'Apagar esta partida', () => { if (confirmar) { p.apagarMemoria(); confirmar = false; } else confirmar = true; }, { fill: 'rgba(251,113,133,0.16)', color: C.bad }) + 12;
    if (msg) linha(g, msg, 46, fy - 56, w - 92, 22, '#a5f3fc', 600);
  });
}

// ---------------- Menu: lista de todos os painéis ----------------
export const NOMES_PAINEIS = {
  ar: 'Cartas no ar', mesa: 'Mesa (painel)', estrategia: 'Inteligência estratégica', mao: 'Minha mão', for: 'Chance do For', adversarios: 'Adversários', memoria: 'Memória da partida',
  registro: 'Registro manual', aprendizado: 'Aprendizado', partida: 'Partida', leitura: 'Leitura da câmera', luz: 'Iluminação', historico: 'Lixo (cartas)', lixo: 'Anel do lixo',
};
function painelMenu(ctx) {
  return painel('menu', 0.25, 0.42, (g, w, h, botao) => {
    cabecalho(g, w, 'Menu');
    let y = 150;
    for (const [id, lab] of Object.entries(NOMES_PAINEIS)) {
      const on = ctx.visivel(id);
      botao(g, 46, y, `${on ? '●' : '○'}  ${lab}`, () => ctx.alternar(id), { size: 27, fill: on ? 'rgba(139,92,246,0.28)' : 'rgba(255,255,255,0.06)', color: on ? C.ink : C.sub, weight: 600 });
      y += 58;
    }
    const fy = h - 56;
    let x = 46;
    x += botao(g, x, fy, '⟲ Arrumar', ctx.arrumar, { fill: GRAD(g), size: 24 }) + 10;
    botao(g, x, fy, '✕ Sair', ctx.sair, { size: 24 });
  }, { closable: false });
}

export function construirPaineis(ctx) {
  const registro = painelRegistro(ctx); // define ctx.cartaEscolhida, usada pela Memória
  const ps = [painelMesaAoVivo(ctx), painelEstrategia(ctx), painelMao(ctx), painelAdversarios(ctx), painelMemoria(ctx), registro, painelAprendizado(ctx), painelPartida(ctx), painelMenu(ctx)];
  return ps;
}

// Posição inicial de cada painel em volta da cabeça: [direita, cima, frente] em metros.
export const SLOTS = {
  ar: [0, -0.02, 0.75], mesa: [0, 0.0, 0.85],
  estrategia: [0, 0.17, 0.85], mao: [-0.47, 0.12, 0.8], for: [0.57, -0.03, 0.78], adversarios: [0.49, 0.1, 0.8],
  leitura: [0.47, -0.22, 0.8], luz: [-0.86, 0.2, 0.7], menu: [-0.8, -0.08, 0.55], historico: [-0.86, -0.12, 0.7],
  memoria: [-0.9, -0.05, 0.62], registro: [0, -0.4, 0.62], aprendizado: [0.9, -0.05, 0.62], partida: [0, 0, 0.62], lixo: [0.3, -0.55, 0.5],
};
export const VISIVEIS_PADRAO = ['ar', 'menu'];
export const VERSAO_LAYOUT = 3; // mudou o conjunto de painéis: layouts antigos voltam ao padrão
