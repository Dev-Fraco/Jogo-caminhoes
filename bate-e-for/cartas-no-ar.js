// Cartas no ar: a mesa inteira desenhada como cartas de verdade flutuando, sem janelas.
//  • embaixo: a sua mão em leque grande (luz verde = jogo formado; a carta para descartar sobe e brilha);
//  • no meio: a jogada, só a frase, em letra grande;
//  • à esquerda: o lixo (a de cima grande; as que saíram antes em fila acima; ×2 quando as duas cópias saíram);
//  • à direita: uma fila por adversário (o que ele descartou; o que pegou do lixo brilha em rosa);
//  • no alto: quantas das 104 cartas o app conhece agora.
// Só MOSTRA o que o núcleo (core/) calculou. Agarre pela alça de baixo para mudar de lugar.
import * as THREE from './lib/three.module.min.js';
import { nome, naipe, valor, SIMBOLO } from './core/cartas.js';

const F = '"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const red = (k) => naipe(k) === 'h' || naipe(k) === 'd';
const ACAO_COR = { comprar_lixo: '#4ade80', comprar_monte: '#67e8f9', descartar: '#ffffff', bater: '#fde047', declarar_for: '#fde047', aguardar: '#e5e7eb', ler_mao: '#a5f3fc' };
const CARTA = 0.062; // largura da carta da mão, em metros
const ROSA = '#ff5ec4', VERDE = '#34ff9a', VERMELHO = '#ff2d55';

function textura(w, h, desenhar) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  desenhar(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return t;
}

// ---------- cartas: frente branca com número e naipe enormes ----------
const faces = new Map();
function face(k) {
  if (!faces.has(k)) faces.set(k, textura(400, 560, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(0, 0, w, h, 34); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 4; g.stroke();
    const cor = red(k) ? '#d4123a' : '#0b1220', v = valor(k), s = SIMBOLO[naipe(k)];
    g.fillStyle = cor; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.font = `900 ${v.length > 1 ? 150 : 180}px ${F}`; g.fillText(v, 22, 178);
    g.font = `700 130px ${F}`; g.fillText(s, 34, 310);
    g.font = `700 240px ${F}`; g.textAlign = 'right'; g.fillText(s, w - 26, h - 34);
  }));
  return faces.get(k);
}
let interrogacao = null;
const faceVazia = () => (interrogacao ??= textura(400, 560, (g, w, h) => {
  g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 34); g.fill();
  g.setLineDash([28, 20]); g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 8; g.stroke();
  g.fillStyle = '#fff'; g.font = `800 230px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', w / 2, h / 2 + 10);
}));
const geoCarta = new Map();
const geo = (w, h) => { const k = `${w.toFixed(4)}x${h.toFixed(4)}`; if (!geoCarta.has(k)) geoCarta.set(k, new THREE.PlaneGeometry(w, h)); return geoCarta.get(k); };
const matSombra = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.38, depthWrite: false });

function carta(k, s = CARTA, { apagada = false } = {}) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo(s, s * 1.4), new THREE.MeshBasicMaterial({ map: k ? face(k) : faceVazia(), transparent: true, opacity: apagada ? 0.55 : 1 }));
  const sombra = new THREE.Mesh(geo(s * 1.07, s * 1.47), matSombra);
  sombra.position.set(s * 0.06, -s * 0.08, -0.002);
  g.add(sombra, m);
  return g;
}

// ---------- brilho (luz colorida atrás de uma carta ou embaixo de um jogo) ----------
let texBrilho = null;
function brilho(cor, w, h, opacidade = 1) {
  texBrilho ??= textura(256, 256, (g) => {
    const r = g.createRadialGradient(128, 128, 8, 128, 128, 128);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,0.5)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
  });
  return new THREE.Mesh(geo(w, h), new THREE.MeshBasicMaterial({ map: texBrilho, color: cor, transparent: true, opacity: opacidade, blending: THREE.AdditiveBlending, depthWrite: false }));
}

// ---------- textos soltos no ar (com sombra, para ler em cima de qualquer fundo) ----------
const rotulos = new Map();
const ESCALA = 0.00052; // metros por pixel do texto
function rotulo(s, tam, cor = '#fff', { peso = 900, fundo = null } = {}) {
  const chave = [s, tam, cor, peso, fundo].join('|');
  let r = rotulos.get(chave);
  if (!r) {
    const px = 4, med = document.createElement('canvas').getContext('2d');
    med.font = `${peso} ${tam * px}px ${F}`;
    const w = Math.ceil(med.measureText(s).width + tam * px * (fundo ? 1.3 : 0.5)), h = Math.ceil(tam * px * 1.65);
    const t = textura(w, h, (g) => {
      if (fundo) { g.fillStyle = fundo; g.beginPath(); g.roundRect(0, 0, w, h, h / 2); g.fill(); }
      g.font = `${peso} ${tam * px}px ${F}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (!fundo) { g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = tam * px * 0.28; g.lineWidth = tam * px * 0.12; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.strokeText(s, w / 2, h / 2 + 2); }
      g.fillStyle = cor; g.fillText(s, w / 2, h / 2 + 2);
    });
    r = { tex: t, w: w * ESCALA, h: h * ESCALA };
    rotulos.set(chave, r);
    if (rotulos.size > 400) { const [k0, v0] = rotulos.entries().next().value; v0.tex.dispose(); rotulos.delete(k0); }
  }
  const m = new THREE.Mesh(geo(r.w, r.h), new THREE.MeshBasicMaterial({ map: r.tex, transparent: true, depthWrite: false }));
  m.renderOrder = 3; m.userData.largura = r.w;
  return m;
}

const pos = (o, x, y, z, ry = 0, rz = 0) => { o.position.set(x, y, z); o.rotation.set(0, ry, rz); return o; };
const contar = (lista) => lista.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());

// ================= a cena =================
export function cartasNoAr(ctx) {
  const root = new THREE.Group();
  const conteudo = new THREE.Group(); root.add(conteudo);
  let sujo = true, ultimoDesenho = 0, assinatura = '';

  // alça para agarrar e mover a cena inteira (fica embaixo da sua mão de cartas)
  const alca = new THREE.Mesh(new THREE.CapsuleGeometry(0.007, 0.12, 4, 16).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
  alca.position.set(0, -0.208, 0.1);
  // área invisível em volta da mão: também agarra
  const area = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.16), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  area.position.set(0, -0.12, 0.085);
  // botão desfazer (sempre o mesmo objeto; só muda o texto e o lugar)
  const desfazer = new THREE.Group();
  const alvoDesfazer = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.032), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  alvoDesfazer.userData.button = () => { ctx.partida.desfazer(); sujo = true; };
  desfazer.add(alvoDesfazer);
  root.add(alca, area, desfazer);

  const ud = { id: 'ar', body: root, pick: [alca, area, alvoDesfazer], k: 0, alvo: 0, novos: [] };
  ud.hover = (on) => { ud.alvo = on ? 1 : 0; };
  ud.sujo = () => { sujo = true; };
  ud.tick = (t, dt) => {
    ud.k += (ud.alvo - ud.k) * Math.min(1, dt * 10);
    alca.material.opacity = 0.35 + 0.55 * ud.k;
    alca.material.color.set(ud.k > 0.5 ? '#22d3ee' : '#ffffff');
    conteudo.position.y = 0.002 * Math.sin(t * 0.8);
    // carta que acabou de aparecer: cresce e brilha por um instante
    for (const n of ud.novos) {
      n.t += dt;
      const p = Math.min(1, n.t / 0.35);
      n.obj.scale.setScalar(0.6 + 0.4 * (1 - (1 - p) ** 3));
      if (n.luz) n.luz.material.opacity = Math.max(0, 1 - n.t / 1.6);
    }
    ud.novos = ud.novos.filter((n) => n.t < 1.6);
    const agora = performance.now();
    if (sujo && agora - ultimoDesenho > 200 && root.visible) { ultimoDesenho = agora; sujo = false; montar(); }
  };
  root.userData = ud;

  const anteriores = new Set(); // cartas que já estavam na cena (para animar só as novas)
  function animarSeNova(chave, obj, cor) {
    if (anteriores.has(chave)) return;
    let luz = null;
    if (cor) { luz = brilho(cor, 0.16, 0.2, 1); luz.position.set(0, 0, -0.004); obj.add(luz); }
    ud.novos.push({ obj, luz, t: 0 });
  }

  function montar() {
    const a = ctx.analise(1), vis = ctx.visao?.() || {};
    const e = a?.estado;
    // nada mudou? não refaz (evita piscar)
    const sig = JSON.stringify([e && ctx.partida.log.length, e?.lixo, e?.maos?.map((m) => [m.n, m.conhecidas.length]), e?.vez, e?.fase, vis.vistas, vis.temCam, vis.status, vis.pausa]);
    if (sig === assinatura) return;
    assinatura = sig;
    for (const c of [...conteudo.children]) { conteudo.remove(c); c.traverse((o) => { if (o.material && o.material !== matSombra) o.material.dispose(); }); }
    const vistasAgora = new Set();
    const por = (o) => { conteudo.add(o); return o; };

    // ---- aviso da câmera (só quando algo não está certo) ----
    const camAviso = !vis.temCam ? 'câmera desligada' : vis.status !== 'pronto' ? 'carregando o leitor…' : vis.pausa ? 'leitura pausada' : null;
    if (camAviso) por(pos(rotulo(camAviso, 9, '#fff', { peso: 800, fundo: 'rgba(225,29,72,0.85)' }), 0, 0.245, 0));

    if (!a) {
      por(pos(rotulo('Comece uma partida', 24), 0, 0.03, 0.05));
      por(pos(rotulo('Menu → Partida', 11, '#d9f99d', { peso: 700 }), 0, -0.03, 0.05));
      desfazer.visible = false; alvoDesfazer.scale.setScalar(0.0001);
      return;
    }
    const r = a.estrategia, m = a.minhaMao, eu = e.eu;

    // ---- contador discreto ----
    const conhecidas = e.lixo.length + e.maos.reduce((s, mm) => s + mm.conhecidas.length, 0);
    por(pos(rotulo(`conheço ${conhecidas} de 104 cartas`, 9, '#fff', { peso: 800, fundo: 'rgba(0,0,0,0.55)' }), 0, 0.2, 0));
    const vez = e.fase === 'fim' ? 'partida encerrada' : e.vez === eu ? `sua vez · ${e.fase === 'comprar' ? 'comprar' : 'descartar'}` : `vez de ${e.jogadores[e.vez]}`;
    por(pos(rotulo(vez, 9, '#fff', { peso: 800, fundo: e.vez === eu ? 'rgba(124,58,237,0.9)' : 'rgba(0,0,0,0.55)' }), 0, 0.16, 0));

    // ---- a jogada: só a frase, grande ----
    const titulo = r.acao === 'ler_mao' ? 'Mostre sua mão' : r.titulo;
    const tit = por(pos(rotulo(titulo, 26, ACAO_COR[r.acao] || '#fff'), 0, 0.08, 0.04));
    if (tit.userData.largura > 0.5) tit.scale.setScalar(0.5 / tit.userData.largura); // frase longa: diminui em vez de invadir o lixo
    const sub = !m.conhecida ? `mostre sua mão: vi ${Math.min((vis.vistas || []).length, e.maos[eu].n)} de ${e.maos[eu].n}`
      : m.falta === 0 ? 'três jogos: pode bater!' : `falta${m.falta > 1 ? 'm' : ''} ${m.falta} jogo${m.falta > 1 ? 's' : ''} para bater`;
    por(pos(rotulo(sub, 11, '#d9f99d', { peso: 700 }), 0, 0.03, 0.04));

    // ---- sua mão: leque grande embaixo ----
    let grupos;
    if (m.conhecida) {
      const jogos = m.jogosProntos || [], usados = jogos.flat(), resto = [...m.mao];
      for (const k of usados) { const i = resto.indexOf(k); if (i >= 0) resto.splice(i, 1); }
      grupos = [...jogos.map((j) => ({ cartas: j, jogo: true })), { cartas: resto, jogo: false }];
    } else {
      const vistas = (vis.vistas || []).slice(0, e.maos[eu].n);
      grupos = [{ cartas: [...vistas, ...Array(Math.max(0, e.maos[eu].n - vistas.length)).fill(null)], jogo: false }];
    }
    const total = grupos.reduce((s, g) => s + g.cartas.length, 0), nGrupos = grupos.filter((g) => g.cartas.length).length;
    const passo = total > 10 ? CARTA * 0.92 : CARTA * 1.07, folga = 0.028;
    const largura = total * passo + (nGrupos - 1) * folga;
    let x = -largura / 2 + passo / 2, marcada = false;
    const curva = (xx) => ({ y: -0.13 - xx * xx * 0.55, z: 0.13 - Math.abs(xx) * 0.12, ry: -xx * 0.9, rz: -xx * 0.45 });
    for (const gr of grupos) {
      if (!gr.cartas.length) continue;
      const x0 = x;
      for (const k of gr.cartas) {
        const c = curva(x);
        const ehDescarte = !marcada && k && r.carta === k && ['descartar', 'bater'].includes(r.acao);
        if (ehDescarte) marcada = true;
        const o = carta(k, CARTA);
        pos(o, x, c.y + (ehDescarte ? 0.035 : 0), c.z, c.ry, c.rz);
        if (ehDescarte) {
          const luz = brilho(VERMELHO, CARTA * 2.1, CARTA * 2.6, 0.95); luz.position.z = -0.003; o.add(luz);
          por(pos(rotulo('descarte', 8, '#fff', { peso: 900, fundo: 'rgba(255,45,85,0.95)' }), x, c.y + 0.035 + CARTA * 0.95, c.z + 0.002, c.ry));
        }
        por(o);
        if (k) { const ch = `mao:${k}:${gr.cartas.indexOf(k)}`; vistasAgora.add(ch); animarSeNova(ch, o, null); }
        x += passo;
      }
      if (gr.jogo) {
        const meio = (x0 + x - passo) / 2, c = curva(meio);
        por(pos(brilho(VERDE, x - x0 + 0.03, 0.035, 0.9), meio, c.y - CARTA * 0.85, c.z - 0.01, c.ry));
      }
      x += folga;
    }
    if (!m.conhecida) por(pos(rotulo('olhe para o leque aberto, devagar', 9, '#fff', { peso: 700, fundo: 'rgba(0,0,0,0.55)' }), 0, -0.245, 0.12));

    // ---- último registro + desfazer (para corrigir uma leitura errada) ----
    const ult = ctx.partida.log.filter((ev) => ev.status === 'ok').slice(-1)[0];
    if (ult) {
      const quem = ult.jogador != null ? (ult.jogador === eu ? 'você' : e.jogadores[ult.jogador]) : '';
      const oque = { minha_mao: 'mão lida', lixo_inicial: 'carta inicial do lixo', compra_monte: 'comprou do monte', compra_lixo: 'pegou do lixo', descarte: 'descartou', bateu: 'BATEU', for: 'fez o FOR', baixou: 'baixou jogo', revelou: 'mostrou', reembaralhar: 'reembaralhou o lixo' }[ult.tipo] || ult.tipo;
      const cartaTxt = ult.carta ? nome(ult.carta) : '';
      const lab = por(pos(rotulo(`último: ${quem} ${oque} ${cartaTxt}`.replace(/\s+/g, ' ').trim(), 8, '#fff', { peso: 700, fundo: 'rgba(0,0,0,0.6)' }), 0, -0.285, 0.12));
      const bt = rotulo('↶ desfazer', 8, '#fff', { peso: 800, fundo: 'rgba(255,255,255,0.22)' });
      desfazer.visible = true; alvoDesfazer.scale.setScalar(1);
      desfazer.position.set(lab.userData.largura / 2 + 0.012 + bt.userData.largura / 2, -0.285, 0.121);
      alvoDesfazer.scale.set(bt.userData.largura / 0.11, 1, 1);
      bt.position.set(0, 0, 0.001); bt.name = 'rotuloDesfazer';
      for (const c of [...desfazer.children]) if (c.name === 'rotuloDesfazer') { desfazer.remove(c); c.material.dispose(); }
      desfazer.add(bt);
    } else { desfazer.visible = false; alvoDesfazer.scale.setScalar(0.0001); }

    // ---- lixo: à esquerda ----
    const LX = -0.42, LZ = 0.0, LR = 0.45;
    const lix = e.lixo.slice().reverse();
    por(pos(rotulo('LIXO', 12, '#fde68a'), LX, 0.105, LZ + 0.01, LR));
    if (!lix.length) {
      const o = por(pos(carta(null, 0.075), LX, 0.02, LZ, LR));
      o.children[1].material.opacity = 0.5;
      por(pos(rotulo('olhe para o lixo', 8, '#fff', { peso: 700, fundo: 'rgba(0,0,0,0.55)' }), LX, -0.06, LZ + 0.01, LR));
    } else {
      const topo = por(pos(carta(lix[0], 0.085), LX, 0.02, LZ, LR));
      const chTopo = `lixo:${e.lixo.length}:${lix[0]}`; vistasAgora.add(chTopo); animarSeNova(chTopo, topo, '#fde68a');
      const minhaCompra = e.vez === eu && e.fase === 'comprar';
      const [txtLixo, corLixo] = r.acao === 'comprar_lixo' ? ['pegue esta', 'rgba(22,163,74,0.95)'] : minhaCompra ? ['não pegue', 'rgba(0,0,0,0.7)'] : ['em cima', 'rgba(0,0,0,0.55)'];
      por(pos(rotulo(txtLixo, 9, '#fff', { peso: 900, fundo: corLixo }), LX, -0.07, LZ + 0.01, LR));
      if (r.acao === 'comprar_lixo') { const luz = brilho('#4ade80', 0.2, 0.25, 0.9); luz.position.z = -0.004; topo.add(luz); }
      // as que saíram antes, em fila acima (as duas cópias juntas ficam empilhadas com ×2)
      const vezes = contar(e.lixo), ja = new Set();
      let i = 0;
      for (const k of lix.slice(1)) {
        if (ja.has(k)) continue; ja.add(k);
        if (i >= 9) break;
        const xx = LX + 0.06 - i * 0.062, zz = LZ - i * 0.012;
        if (vezes.get(k) >= 2) por(pos(carta(k, 0.055), xx - 0.01, 0.172, zz - 0.004, 0.3));
        por(pos(carta(k, 0.055), xx, 0.165, zz, 0.3));
        if (vezes.get(k) >= 2) por(pos(rotulo('×2', 8, '#fff', { peso: 900, fundo: 'rgba(220,38,38,0.95)' }), xx + 0.02, 0.215, zz + 0.003, 0.3));
        i++;
      }
    }
    // cartas que acabaram (as duas cópias fora do seu alcance)
    const acabaram = a.raridade.esgotadas.filter((k) => !(m.mao || []).includes(k));
    if (acabaram.length) por(pos(rotulo(`acabaram: ${acabaram.slice(0, 4).map(nome).join(' ')}${acabaram.length > 4 ? ` +${acabaram.length - 4}` : ''}`, 8, '#fff', { peso: 800, fundo: 'rgba(220,38,38,0.9)' }), LX - 0.08, 0.255, LZ - 0.02, 0.3));

    // ---- adversários: uma fila para cada um, à direita ----
    const advs = e.jogadores.map((_, j) => j).filter((j) => j !== eu);
    const AX = 0.37, AR = -0.42;
    advs.forEach((j, n) => {
      const ay = 0.15 - n * 0.165, z = -0.02 - n * 0.01;
      const nomeJ = e.jogadores[j] + (e.batedor === j ? ' · BATEU' : '') + (e.vez === j ? '  ◀ vez' : '');
      por(pos(rotulo(nomeJ, 10, e.batedor === j ? '#fde047' : '#fff'), AX + 0.06, ay + 0.06, z, AR));
      const descartes = ctx.partida.log.filter((ev) => ev.status === 'ok' && ev.tipo === 'descarte' && ev.jogador === j && ev.carta).map((ev) => ev.carta).reverse().slice(0, 4);
      const pegou = e.maos[j].conhecidas.map((c) => c.c).slice(0, 4);
      if (!descartes.length && !pegou.length) por(pos(rotulo('nada visto ainda', 8, '#fff', { peso: 700, fundo: 'rgba(0,0,0,0.5)' }), AX + 0.06, ay, z, AR));
      descartes.forEach((k, i2) => por(pos(carta(k, 0.05, { apagada: i2 > 0 }), AX + i2 * 0.056, ay, z - i2 * 0.016, AR)));
      pegou.forEach((k, i2) => {
        const xx = AX + (descartes.length + 0.4 + i2) * 0.056, zz = z - (descartes.length + i2) * 0.016;
        const o = por(pos(carta(k, 0.05), xx, ay, zz, AR));
        const luz = brilho(ROSA, 0.1, 0.12, 0.9); luz.position.z = -0.003; o.add(luz);
      });
      if (pegou.length) por(pos(rotulo('pegou do lixo', 7, '#fff', { peso: 800, fundo: 'rgba(192,38,211,0.95)' }), AX + (descartes.length + 0.9) * 0.056, ay - 0.055, z - 0.03, AR));
      if (descartes.length) por(pos(rotulo('descartou', 7, '#fff', { peso: 700, fundo: 'rgba(0,0,0,0.55)' }), AX, ay - 0.055, z, AR));
    });

    anteriores.clear(); vistasAgora.forEach((c) => anteriores.add(c));
  }
  return root;
}
