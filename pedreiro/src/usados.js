// Veículos usados: estado de cada um, defeitos, preço e conversa de compra e venda. Sem dependência de tela.
import { FICHA, NCOR } from './veiculos.js';
import { rng, clamp } from './util.js';
export const HOJE = 2024;
// onde aparece, fração da tabela, custo mínimo, o que piora
const D = (nome, onde, f, min, ef = {}, o = {}) => ({ nome, onde, f, min, ef, ...o });
export const DEFEITOS = {
  amassado: D('Amassado na lateral', 'lataria', .03, 250, { am: .55 }), queimado: D('Pintura queimada de sol', 'lataria', .035, 300, { de: .75 }), ferrugem: D('Ferrugem na parte de baixo', 'lataria', .05, 350, { fe: .65 }, { velho: 1 }), repintado: D('Peça repintada, já bateu', 'lataria', .06, 400, { rep: 1 }), riscos: D('Riscos fundos', 'lataria', .015, 150, { de: .4 }),
  careca: D('Pneus carecas', 'pneus', .025, 320, { pneus: -55 }), torto: D('Pneu comido por dentro, desalinhado', 'pneus', .012, 180, { pneus: -25 }),
  oleo: D('Vazamento de óleo', 'motor', .03, 280, { motor: -14 }), fumaca: D('Fumaça azul, queima óleo', 'motor', .10, 900, { motor: -36 }), bateria: D('Bateria fraca', 'motor', .008, 220, { motor: -5 }), correia: D('Correia vencida', 'motor', .015, 260, { motor: -8 }, { carro: 1 }), relacao: D('Relação gasta', 'motor', .025, 220, { motor: -10 }, { moto: 1 }),
  banco: D('Banco rasgado', 'interior', .012, 140), ar: D('Ar-condicionado não gela', 'interior', .02, 380, {}, { carro: 1, novo: 1 }), vidro: D('Vidro da porta não sobe', 'interior', .01, 160, {}, { carro: 1 }), painel: D('Luz do motor acesa no painel', 'interior', .02, 260, { motor: -9 }, { novo: 1 }),
  cambio: D('Câmbio arranha a segunda', 'teste', .045, 550, { motor: -12 }), freio: D('Freio baixo', 'teste', .02, 230, { freio: -45 }), suspensao: D('Suspensão batendo', 'teste', .03, 380, { freio: -12 }),
  ipva: D('IPVA atrasado', 'documento', .035, 250), leilao: D('Passagem por leilão', 'documento', .16, 900, {}, { fixo: 1 }), kmvoltada: D('Quilometragem adulterada', 'documento', .07, 500, {}, { fixo: 1 }),
};
export const ONDE = { lataria: 'Olhar a lataria', pneus: 'Conferir os pneus', motor: 'Ligar e ouvir o motor', interior: 'Olhar por dentro', documento: 'Consultar o documento', teste: 'Fazer um test drive' };
let serie = 0;
const arr = (v, n = 100) => Math.round(v / n) * n;
export const tabela = c => { const F = FICHA[c.tipo], [a, b] = F.anos || [2005, 2015], m = (a + b) / 2, idade = HOJE - c.ano, normal = idade * (F.moto ? 6500 : 11000); return Math.max(1500, F.preco * Math.pow(1.055, c.ano - m) * clamp(1.06 - .1 * (c.km / Math.max(normal, 1)), .78, 1.06)); };
export const custoDef = (c, d) => { const x = DEFEITOS[d]; return Math.max(x.min * (FICHA[c.tipo].moto ? .6 : 1), arr(tabela(c) * x.f, 10)); };
export const valorReal = c => Math.max(600, tabela(c) - (c.defs || []).reduce((s, d) => s + custoDef(c, d), 0) - tabela(c) * .35 * (c.dano || 0) / 100);
// estado calculado a partir dos defeitos
export function estado(c) { const e = { motor: 97, freio: 97, pneus: c.pn ?? 85, am: 0, de: 0, fe: 0, rep: 0 }; for (const d of c.defs || []) { const f = DEFEITOS[d]?.ef || {}; for (const k in f) e[k] = k.length > 3 ? e[k] + f[k] : Math.max(e[k], f[k]); } e.am = Math.min(1, e.am + (c.dano || 0) / 70); for (const k of ['motor', 'freio', 'pneus']) e[k] = clamp(e[k], 12, 100); return e; }
export function visual(c) { const e = estado(c), id = HOJE - (c.ano || 2012); return { s: [clamp(c.suj ?? .2, 0, 1), clamp(e.de + id * .008, 0, 1), clamp(e.fe + (id > 24 ? .18 : 0), 0, 1), e.am], k: (c.sem ?? .37) % 1 + (e.rep ? 1 : 0) }; }
export function completar(c, r = Math.random) { const F = FICHA[c.tipo], [a, b] = F.anos || [2005, 2012]; c.ano ??= Math.round(a + (b - a) * r()); if (c.km === undefined || c.km < 1000) c.km = Math.round((HOJE - c.ano) * (F.moto ? 6500 : 11000) * (.7 + r() * .6)); c.defs ??= []; c.pn ??= 60 + Math.round(r() * 35); c.sem ??= r(); c.suj ??= .15 + r() * .25; c.dano ??= 0; return c; }
export function gerar(tipo, loja, vaga, seed) {
  const r = rng(seed), F = FICHA[tipo], c = completar({ id: ++serie + '-' + (seed >>> 0).toString(36), tipo, loja, vaga, cor: F.moto ? r.um([2, 3, 3, 5, 1, 4]) : r.um([0, 1, 1, 2, 3, 4, 6, 7, 5]) }, r), ofi = loja === 'o', n = Math.min(5, Math.floor(r() * (ofi ? 3 : 2.6) + (ofi ? 2 : .7) + (HOJE - c.ano > 18 ? .8 : 0)));
  if (tipo.startsWith('gol_')) c.cor = r.um([1, 3, 5, 4, 2, 9, 8, 0]); const ps = Object.keys(DEFEITOS).filter(k => { const d = DEFEITOS[k]; return !(d.moto && !F.moto) && !(d.carro && F.moto) && !(d.velho && HOJE - c.ano < 9) && !(d.novo && c.ano < 2008) && (k !== 'leilao' || r() < .5); });
  while (c.defs.length < n && ps.length) c.defs.push(ps.splice(Math.floor(r() * ps.length), 1)[0]);
  if (ofi) c.suj = .35 + r() * .45; const tb = tabela(c); c.visto = {}; c.sabe = c.defs.filter(k => ['lataria'].includes(DEFEITOS[k].onde) && r() < (ofi ? .8 : .35)); // o que o vendedor já conta
  const conta = c.sabe.reduce((s, k) => s + custoDef(c, k), 0); c.min = tb * (ofi ? .84 + r() * .08 : .90 + r() * .08) - conta * .8; c.pede = arr(tb * (ofi ? 1.0 + r() * .1 : 1.08 + r() * .13) - conta * .5); c.min = Math.max(700, Math.min(c.min, c.pede * .95)); c.pac = 3 + Math.floor(r() * 4); c.apont = [...c.sabe]; for (const k of c.sabe) c.visto[k] = 1; return c;
}
const um = l => l[Math.floor(Math.random() * l.length)];
export const dinheiro = v => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
// ---- comprando
export function apontar(c, k) { const custo = custoDef(c, k); c.apont.push(k); const antes = c.pede; c.pede = arr(Math.max(c.min * .9, c.pede - custo * (.45 + Math.random() * .3))); c.min = Math.max(500, c.min - custo * (.55 + Math.random() * .3)); if (c.pede < c.min) c.pede = arr(c.min * 1.02); const q = DEFEITOS[k].nome.toLowerCase(); return c.pede < antes ? um([`É verdade, ${q}. Tiro isso do preço: ${dinheiro(c.pede)}.`, `Você entende do assunto. Com ${q}, faço por ${dinheiro(c.pede)}.`, `Tá certo, isso eu tenho que considerar. Fica ${dinheiro(c.pede)}.`]) : 'Isso eu já descontei no preço.'; }
// devolve {ok, preco, fala, fim}
export function ofertar(c, v) {
  const p = c.pede; if (v >= p) return { ok: true, preco: p, fala: um(['Fechado! Pode preparar a papelada.', 'Negócio fechado. Vai levar um carro bom.', 'Então aperta aqui. É seu.']) };
  if (c.pac <= 0) { if (v >= c.min * 1.01 && v >= p * .97) return { ok: true, preco: v, fala: 'Tá bom, você venceu pelo cansaço. Fechado.' }; if (c.ult) return { fim: true, fala: 'Olha, desse jeito não dá. Volta amanhã com a cabeça mais fria.' }; c.ult = true; return { fala: `Meu último preço é ${dinheiro(p)}. Menos que isso eu perco dinheiro.` }; }
  if (v < c.min * .72) { c.pac -= 2; return { fala: um(['Assim você me quebra! Desse preço eu nem abro a conversa.', 'Por esse valor não compra nem as rodas.', 'Tá brincando comigo? Faz uma proposta séria.']) }; }
  c.pac--; const x = (v - c.min) / Math.max(1, p - c.min); if (x > 0 && (Math.random() < x * .75 || p - v < p * .012)) return { ok: true, preco: v, fala: um([`${dinheiro(v)}? Tá apertado, mas fecho com você.`, 'Vai, leva. Gostei de você.', 'Deixa eu falar com o gerente... Ele liberou. Fechado!']) };
  const alvo = Math.max(c.min * 1.005, p - (p - Math.max(v, c.min)) * (.22 + Math.random() * .3)); c.pede = Math.min(p, arr(alvo)); if (c.pede <= v) return { ok: true, preco: v, fala: 'Fechou então. Bom negócio pra nós dois.' };
  return { fala: c.pede < p ? um([`Por ${dinheiro(v)} não consigo. Mas faço ${dinheiro(c.pede)}.`, `Chega mais um pouco. ${dinheiro(c.pede)} e é seu.`, `Vamos no meio do caminho: ${dinheiro(c.pede)}.`]) : `Já está no osso. ${dinheiro(p)} é o que dá.` };
}
export function sairAndando(c) { if (c.saiu || c.pede < c.min * 1.03) return null; c.saiu = true; c.pede = arr(c.min + (c.pede - c.min) * .45); return `Espera, espera! Pra você não ir embora: ${dinheiro(c.pede)}.`; }
// ---- vendendo o seu
export function avaliar(c) { const v = valorReal(c); return { oferta: arr(v * (.66 + Math.random() * .06)), max: v * (.80 + Math.random() * .08), pac: 3 + Math.floor(Math.random() * 3) }; }
export function pedir(n, v) { if (v <= n.oferta) return { ok: true, preco: n.oferta, fala: 'Fechado. Já vou buscar o contrato.' }; if (n.pac <= 0) return n.ult ? { fim: true, fala: 'Então fica pra próxima.' } : (n.ult = true, { fala: `É pegar ou largar: ${dinheiro(n.oferta)}.` }); n.pac--; if (v <= n.max && Math.random() < .55) return { ok: true, preco: v, fala: um(['Tá bom, pago isso.', 'Vou ficar sem comissão, mas fecho.']) }; if (v > n.max * 1.35) { n.pac--; return { fala: 'Por esse preço eu compro um zero! Baixa isso aí.' }; } n.oferta = arr(Math.min(n.max, n.oferta + (Math.min(v, n.max) - n.oferta) * (.3 + Math.random() * .25))); return n.oferta >= v ? { ok: true, preco: v, fala: 'Fechado então.' } : { fala: um([`Consigo chegar em ${dinheiro(n.oferta)}.`, `Tenho que revender depois, né? Pago ${dinheiro(n.oferta)}.`]) }; }
export const nomeCompleto = c => `${FICHA[c.tipo].nome} ${c.ano}`;
export const resumo = c => `${FICHA[c.tipo].marca}, ${NCOR[c.cor % 12]}, ${Math.round(c.km).toLocaleString('pt-BR')} km`;
