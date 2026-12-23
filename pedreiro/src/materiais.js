import * as T from 'three';
const L = new T.TextureLoader(), todas = [];
export const carregando = new Promise((ok) => { T.DefaultLoadingManager.onLoad = ok; });
export function tex(n, srgb = true, rep = true) { const t = L.load('t/' + n); if (srgb) t.colorSpace = T.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; todas.push(t); return t; }
export const M = {};
const std = (n, o) => (M[n] = new T.MeshStandardMaterial({ name: n, vertexColors: true, roughness: .92, ...o }), M[n].color.multiplyScalar(1.275), M[n]);
const par = (n, k = 1, e = 'jpg') => ({ map: tex(n + '_d.' + e), normalMap: tex(n + '_n.jpg', false), normalScale: new T.Vector2(k, k) });
std('reboco', { ...par('reboco', .07) }); std('tijolo', { ...par('tijolo', .8) }); std('telha', { ...par('telha', 1.1), roughness: .88 });
std('concreto', { ...par('concreto', .6) }); std('asfalto', { ...par('asfalto', .7), roughness: .95 }); std('calcada', { ...par('calcada', .7) });
std('terra', { ...par('terra', .9) }); std('grama', { ...par('grama', .8) }); std('madeira', { ...par('madeira', .7), roughness: .8 }); std('pedra', { ...par('pedra', 1) });
std('piso', { ...par('piso', .6), roughness: .75 }); std('areia', { ...par('areia', .8) }); std('massa', { ...par('massa', .9), roughness: .8 });
std('barro', { ...par('barro', .7) });
std('liso', { roughness: .55 }); std('metal', { roughness: .4, metalness: .6 }); std('fosco', { roughness: .95 });
std('fachada', { map: tex('fachada_d.png', true, false), roughnessMap: tex('fachada_r.jpg', false, false), roughness: 1, emissiveMap: tex('fachada_e.jpg', true, false), emissive: 0xffffff, emissiveIntensity: 0, alphaTest: .5, side: T.DoubleSide, envMapIntensity: 1.3 });
std('vidro', { color: 0x9fb4bd, roughness: .05, metalness: .1, transparent: true, opacity: .28, side: T.DoubleSide, depthWrite: false });
// revestimentos de dentro das lojas, desenhados aqui
const azul = (n, f) => { const c = document.createElement('canvas'); c.width = c.height = 512; f(c.getContext('2d')); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }, sorte = (() => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647; })();
std('ceram', { roughness: .3, map: azul('ceram', g => { for (let i = 0; i < 4; i++) { const X = i % 2 * 256, Y = (i >> 1) * 256, l = 226 + sorte() * 10; g.fillStyle = `rgb(${l},${l - 3},${l - 10})`; g.fillRect(X, Y, 256, 256); for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${sorte() < .5 ? '120,110,95' : '255,255,255'},${sorte() * .12})`; g.fillRect(X + sorte() * 256, Y + sorte() * 256, 1 + sorte() * 5, 1 + sorte() * 3); } g.strokeStyle = '#a39d92'; g.lineWidth = 3; g.strokeRect(X, Y, 256, 256); } }) });
std('azulejo', { roughness: .18, map: azul('azulejo', g => { for (let i = 0; i < 64; i++) { const X = i % 8 * 64, Y = (i >> 3) * 64, l = 240 + sorte() * 12; g.fillStyle = `rgb(${l},${l},${l - 3})`; g.fillRect(X, Y, 64, 64); g.strokeStyle = '#b9b9b4'; g.lineWidth = 2; g.strokeRect(X, Y, 64, 64); } }) });
std('mdf', { roughness: .5, map: azul('mdf', g => { g.fillStyle = '#efe4d2'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(110,75,40,${.04 + sorte() * .12})`; g.lineWidth = .5 + sorte() * 2; const y = sorte() * 512, a = sorte() * 14; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(170, y + a, 340, y - a, 512, y); g.stroke(); } }) });
std('lampada', { emissive: 0xfff4e0, emissiveIntensity: 1.6, roughness: .5 });
std('luz', { emissive: 0xffd9a0, emissiveIntensity: 0, roughness: .5 });
std('tinta', { roughness: .7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
std('agua', { color: 0x4c7a80, roughness: .04, metalness: .2 });
std('folha', { map: tex('folha.png', true, false), alphaTest: .45, side: T.DoubleSide, roughness: .85 });
std('ipe', { map: tex('ipe.png', true, false), alphaTest: .45, side: T.DoubleSide, roughness: .85 });
std('palma', { map: tex('palma.png', true, false), alphaTest: .45, side: T.DoubleSide, roughness: .8 });
std('capim', { map: tex('capim.png', true, false), alphaTest: .4, side: T.DoubleSide, roughness: .95 });
export const ESC = { reboco: .9, tijolo: 1 / 1.212, telha: 1 / 1.2, concreto: .4, asfalto: .3, calcada: .4, terra: .22, grama: .16, madeira: .7, pedra: .5, piso: .5, areia: .5, massa: 1, ceram: .833, azulejo: .833, mdf: .8 };
// textura presa ao mundo: para peças da obra com tamanhos variados
export function mundoUV(m, esc) {
  const c = m.clone(); c.vertexColors = false; c.color.set(0xffffff);
  c.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
#if defined(USE_MAP)
 vec4 wq=vec4(position,1.); vec3 wn=normal;
 #ifdef USE_INSTANCING
  wq=instanceMatrix*wq; wn=mat3(instanceMatrix)*wn;
 #endif
 wq=modelMatrix*wq; wn=abs(mat3(modelMatrix)*wn);
 vec2 wuv=wn.y>max(wn.x,wn.z)?wq.xz:(wn.x>wn.z?wq.zy:wq.xy);
 vMapUv=wuv*${esc.toFixed(4)};
 #ifdef USE_NORMALMAP
  vNormalMapUv=vMapUv;
 #endif
#endif`); };
  c.customProgramCacheKey = () => 'mundo' + esc; return c;
}
// letreiros
export const PLACAS = [
  ['Lanchonete do Baiano', '#c22a1e', '#fff4d8', 'lanche'], ['Pastelaria Oriente', '#f0b51f', '#6b1410', 'lanche'], ['X-Tudo da Praça', '#1f7a3d', '#ffe9a0', 'lanche'], ['Padaria Pão Nosso', '#7a3d18', '#ffe6bd', 'padaria'],
  ['Pizzaria Bella Massa', '#1e6b37', '#ffffff', 'lanche'], ['Bar do Tonho', '#e2a511', '#28160a', 'lanche'], ['Açaí Tropical', '#5a2073', '#e8f58a', 'lanche'], ['Churrascaria Boi na Brasa', '#7c1712', '#ffd27a', 'lanche'],
  ['Farmácia Saúde Já', '#d5202a', '#ffffff', 'farmacia'], ['Mercadinho Economia', '#1d58a8', '#fff06a', 'mercado'], ['Barbearia Navalha', '#17181b', '#e8e2d0', 'loja'], ['Salão Beleza Pura', '#cf4f86', '#ffffff', 'loja'],
  ['Lotérica Sorte Grande', '#1a63b5', '#ffd63a', 'loja'], ['Banco Nacional do Povo', '#0f5a4a', '#ffffff', 'banco'], ['Oficina do Alemão', '#24303a', '#ffb020', 'oficina'], ['Auto Peças Pistão', '#b5301c', '#ffffff', 'loja'],
  ['Papelaria Escolar', '#2f86c5', '#ffffff', 'loja'], ['Pet Shop Au Au', '#3aa06b', '#fff8dc', 'loja'], ['Modas Karina', '#7b2f63', '#ffffff', 'loja'], ['Açougue Bom Corte', '#a31515', '#ffffff', 'loja'],
  ['Ótica Visão', '#20456e', '#ffffff', 'loja'], ['Academia Força Total', '#101214', '#f2c51c', 'loja'], ['Igreja Nova Esperança', '#e9e5da', '#28465f', 'igreja'], ['Celulares e Cia', '#14508a', '#ffffff', 'loja'],
  ['Depósito São Jorge', '#e07a12', '#1c1408', 'deposito'], ['Trevo Veículos', '#0e4d8f', '#ffffff', 'concessionaria'], ['Posto Estrela', '#0b7a44', '#ffe14a', 'posto'], ['Supermercado Bom Preço', '#d12a24', '#ffffff', 'mercado'],
  ['UPA 24 Horas', '#f4f6f6', '#1d6fb0', 'upa'], ['Escola Municipal', '#e8e2c8', '#1f4f3a', 'escola'], ['Hotel Central', '#27303b', '#f1dfae', 'loja'], ['Vende-se', '#ffffff', '#c01f1f', 'vende'],
];
export function letreiros() {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const g = c.getContext('2d');
  PLACAS.forEach(([n, bg, fg], i) => { const x = (i % 2) * 1024, y = (i >> 1) * 128; g.fillStyle = bg; g.fillRect(x, y, 1024, 128); g.fillStyle = fg; g.globalAlpha = .9; g.fillRect(x, y + 118, 1024, 6); g.globalAlpha = 1; let s = 86; const f = i % 3 == 0 ? 'Georgia, serif' : i % 3 == 1 ? 'Impact, "Arial Narrow Bold", sans-serif' : 'Verdana, sans-serif'; do { g.font = `bold ${s}px ${f}`; s -= 3; } while (g.measureText(n).width > 960); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, x + 512, y + 62); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; std('placa', { map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0, roughness: .6 });
}
