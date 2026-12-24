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
std('capim', { map: tex('capim.png', true, false), alphaTest: .4, side: T.DoubleSide, roughness: .95 });
// ---------- shaders: detalhe procedural em cima das texturas
export const vento = { value: 0 }, molhado = { value: 0 }, solVista = { value: new T.Vector3(0, 1, 0) }, solCor = { value: new T.Color() };
const RU = `float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fb(vec2 p){ return ns(p)*.5+ns(p*2.07+7.)*.27+ns(p*4.3+3.)*.15+ns(p*8.9)*.08; }
`;
const rico = (nomes, cod, cod2 = '') => { for (const n of nomes) { const m = M[n]; m.onBeforeCompile = s => { s.uniforms.uMol = molhado; s.vertexShader = 'varying vec3 vPw; varying vec3 vNw;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 { vec4 qw=vec4(position,1.); vec3 nw=normal;
 #ifdef USE_INSTANCING
  qw=instanceMatrix*qw; nw=mat3(instanceMatrix)*nw;
 #endif
 vPw=(modelMatrix*qw).xyz; vNw=mat3(modelMatrix)*nw; }`); s.fragmentShader = 'uniform float uMol; varying vec3 vPw; varying vec3 vNw;\n' + RU + s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n float rRug=0.;\n' + cod).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor+rRug,.04,1.);\n' + cod2); }; m.customProgramCacheKey = () => 'rico' + n; } };
// parede: manchas largas, escorrido de chuva e barro no pé
rico(['reboco', 'concreto'], ` { bool par=abs(vNw.y)<.5; vec2 w=vec2(dot(vPw.xz,normalize(vec2(-vNw.z,vNw.x)+1e-5)),vPw.y); if(!par) w=vPw.xz; float a=fb(w*.32+3.),b=fb(w*1.7),l=exp(-length(vViewPosition)*.02);
  diffuseColor.rgb*=.86+a*.3; diffuseColor.rgb*=1.-.13*l*smoothstep(.45,.75,b);
  if(par){ float e=ns(vec2(w.x*3.1,w.y*.16))*ns(vec2(w.x*9.,w.y*.35+5.)); diffuseColor.rgb*=1.-.17*smoothstep(.28,.7,e)*(.35+a);
   float y=vMapUv.y/.9,p=smoothstep(.75,.0,y+b*.55-.22)*step(-.6,y); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.52,.42,.33),p*.75); } rRug=(b-.5)*.2; }`);
rico(['tijolo', 'pedra', 'barro'], ` { vec2 w=abs(vNw.y)<.5?vec2(vPw.x+vPw.z,vPw.y):vPw.xz; float a=fb(w*.5); diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.33))),diffuseColor.rgb,.74)*(.9+a*.44); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.33)))*1.1,smoothstep(.55,.8,fb(w*1.1+9.))*.35); }`);
rico(['telha'], ` { float a=fb(vPw.xz*.45),b=ns(floor(vMapUv*vec2(5.,3.))+3.); diffuseColor.rgb*=.72+a*.42+b*.2; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.065,.05),smoothstep(.56,.8,fb(vPw.xz*1.3+4.))*.5); }`);
// asfalto: remendos, trincas, óleo no meio da faixa e poças quando chove
rico(['asfalto'], ` { vec2 w=vPw.xz; float a=fb(w*.11),b=fb(w*.7+11.); vec3 t2=texture2D(map,vMapUv*.31+.37).rgb; diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*t2/max(dot(t2,vec3(.333)),.02),.4); diffuseColor.rgb*=.95+a*.42; float rm=smoothstep(.015,.0,abs(ns(floor(w*.09)+2.)-.13)-.12)*step(.35,ns(w*.05+8.)); diffuseColor.rgb*=1.-.2*rm;
  float q=1e3,l=exp(-length(vViewPosition)*.045); vec2 c=w*.55+vec2(ns(w*2.1),ns(w*2.1+9.))*.55,i=floor(c),f=fract(c); float d1=9.,d2=9.; for(int x=-1;x<2;x++) for(int y=-1;y<2;y++){ vec2 g=vec2(x,y),o=vec2(h2(i+g),h2(i+g+31.)); float d=length(g+o-f); if(d<d1){ d2=d1; d1=d; } else if(d<d2) d2=d; } diffuseColor.rgb*=1.-.6*l*smoothstep(.035,.0,d2-d1)*smoothstep(.52,.66,a);
  float po=smoothstep(.62-uMol*.2,.72-uMol*.14,fb(w*.23+5.))*uMol; diffuseColor.rgb*=1.-.45*uMol*(.4+.6*po); rRug=(b-.5)*.16-po*.9; }`);
rico(['calcada', 'piso'], ` { vec2 w=vPw.xz; float a=fb(w*.3),b=fb(w*1.9+4.); diffuseColor.rgb*=.8+a*.36; diffuseColor.rgb*=1.-.2*smoothstep(.52,.78,b)*exp(-length(vViewPosition)*.03); float po=smoothstep(.6,.72,fb(w*.4+5.))*uMol; diffuseColor.rgb*=1.-.35*uMol; rRug=(b-.5)*.15-po*.6; }`);
rico(['terra', 'areia'], ` { vec2 w=vPw.xz; float a=fb(w*.13),b=fb(w*.9+2.); vec3 t2=texture2D(map,vMapUv*.37+.2).rgb; diffuseColor.rgb=mix(diffuseColor.rgb,t2*diffuseColor.rgb*3.4,.35); diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.3,.5,.2))),diffuseColor.rgb,.68); diffuseColor.rgb*=vec3(.88,.86,.84)+a*.42; diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.6,.55,.5),smoothstep(.5,.75,b)*.5); }`);
rico(['grama'], ` { vec2 w=vPw.xz; float a=fb(w*.09),b=fb(w*.6+2.); vec3 t2=texture2D(map,vMapUv*.29+.6).rgb; diffuseColor.rgb=mix(diffuseColor.rgb,t2,.42); diffuseColor.rgb*=.72+b*.62; diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.82,1.02,.62),diffuseColor.rgb*vec3(1.35,1.16,.66),smoothstep(.38,.72,a)); }`);
// vidros das fachadas refletem o céu e cada janela tem um tom
rico(['fachada'], ` diffuseColor.rgb*=.86+fb(vec2(vPw.x+vPw.z,vPw.y)*.8)*.26;`, ` { float g=smoothstep(.55,.2,roughnessFactor); roughnessFactor=mix(roughnessFactor,.07,g); fGl=g; }`);
{ const f = M.fachada.onBeforeCompile; M.fachada.onBeforeCompile = s => { f(s); s.fragmentShader = 'float fGl=0.;\n' + s.fragmentShader.replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n metalnessFactor=mix(metalnessFactor,.55,fGl); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.39,.44)*(.6+.7*h2(floor(vPw.xz*.7)+floor(vPw.y*.4))),fGl*.7);`); }; }
// folhas: balançam no vento e deixam passar a luz do sol
export function balanco(m, amp, extra, chave) { m.onBeforeCompile = s => { Object.assign(s.uniforms, { uVe: vento, uSV: solVista, uSC: solCor }); s.vertexShader = 'uniform float uVe;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
 #ifdef USE_INSTANCING
 { vec3 o=vec3(instanceMatrix[3]); float f=o.x*.35+o.z*.27,k=${amp < .06 ? 'position.y*4.' : 'smoothstep(1.5,5.5,position.y)'}; transformed.x+=(sin(uVe*1.7+f)+.5*sin(uVe*4.3+f*2.+position.y*2.+position.x*3.))*${amp.toFixed(3)}*k; transformed.z+=cos(uVe*1.3+f*1.4+position.z*2.)*${(amp * .7).toFixed(3)}*k; }
 #endif`); s.fragmentShader = 'uniform vec3 uSV,uSC;\n' + s.fragmentShader.replace('#include <opaque_fragment>', ` { float t=pow(clamp(dot(-normalize(vViewPosition),uSV)*.5+.5,0.,1.),5.); outgoingLight+=diffuseColor.rgb*vec3(1.1,1.25,.5)*uSC*(.05+t*.28); }\n#include <opaque_fragment>`); extra?.(s); }; m.customProgramCacheKey = () => 'balanco' + amp + (chave || ''); }
std('coqueiro', { color: '#5f8a35', roughness: .62, side: T.DoubleSide }); for (const n of ['folha', 'ipe', 'coqueiro']) balanco(M[n], .09); balanco(M.capim, .03);
for (const n of ['folha', 'ipe', 'capim', 'fachada']) M[n].alphaToCoverage = true;
M.reboco.normalScale.setScalar(.22); for (const t of todas) t.anisotropy = 16;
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
