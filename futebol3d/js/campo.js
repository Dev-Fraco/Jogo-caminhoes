// Gramado, marcações oficiais (IFAB), traves, redes, bandeirinhas e bola.
import * as THREE from 'three';
export const CAMPO = { comp: 105, larg: 68, golL: 7.32, golA: 2.44, area: 16.5, areaL: 40.32, peq: 5.5, peqL: 18.32, pen: 11, raio: 9.15, linha: 0.12 };

// Função GLSL usada tanto pelo chão quanto pelas lâminas 3D: as cores sempre batem.
export const GLSL_RELVA = /* glsl */`
uniform sampler2D tGrama; uniform float uNoite;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float traco(float d,float fw){ return clamp((.06-abs(d))/fw+.5,0.,1.)*min(1.,.12/fw+.25); }
float linhas(vec2 p,float fw){
  vec2 q=abs(p); float l=0.; fw=max(fw,.004);
  float b=max(q.x-52.5,q.y-34.); l=max(l,traco(b+.06,fw));
  if(b<fw){
    l=max(l,traco(p.x,fw));
    float r=length(p); l=max(l,traco(r-9.09,fw)); l=max(l,clamp((.12-r)/fw+.5,0.,1.));
    l=max(l,traco(max(36.-q.x,q.y-20.16)+.06,fw));
    l=max(l,traco(max(47.-q.x,q.y-9.16)+.06,fw));
    float c=length(q-vec2(41.5,0.)); l=max(l,clamp((.12-c)/fw+.5,0.,1.));
    if(q.x<36.) l=max(l,traco(c-9.09,fw));
    l=max(l,traco(length(q-vec2(52.5,34.))-.94,fw));
  }
  return l;
}
// p: posição no campo; vdir: direção horizontal até a câmera; det: detalhe próximo (0..1)
vec3 relva(vec2 p,vec2 vdir,float det,float fw,out float lin){
  float faixa=smoothstep(-.12,.12,sin(p.x/5.25*3.14159265))*2.-1.;
  float fora=step(52.5,abs(p.x))+step(34.,abs(p.y)); faixa*=1.-min(fora,1.)*.7;
  float inclin=faixa*vdir.y;                         // a lâmina deitada reflete conforme de onde se olha
  float m=vn(p*.16)*.5+vn(p*.53+7.)*.3+vn(p*2.3)*.2;
  float fino=vn(p*9.)*.6+vn(p*23.)*.4;
  vec3 a=mix(vec3(.050,.135,.022),vec3(.088,.205,.036),m);
  a*=1.+.17*inclin+.045*faixa; a=mix(a,a*vec3(1.12,1.0,.8),smoothstep(.55,.9,vn(p*.31+31.))*.5);
  // desgaste: boca do gol, marca do pênalti e meio-campo
  vec2 q=abs(p); float des=exp(-dot((q-vec2(51.3,0.))*vec2(.55,.32),(q-vec2(51.3,0.))*vec2(.55,.32)))*.75+exp(-dot(q-vec2(41.5,0.),q-vec2(41.5,0.))*2.2)*.6+exp(-dot(p,p)*.5)*.25;
  des*=smoothstep(.25,.75,vn(p*1.7)*.6+vn(p*6.)*.4); a=mix(a,vec3(.15,.125,.06),des*.6);
  a*=.86+.28*fino;
  lin=linhas(p+(vec2(vn(p*60.),vn(p*60.+9.))-.5)*.014*det,fw);
  return a;
}`;

export function criarCampo(tex, alta) {
  const g = new THREE.Group();
  const uni = { tGrama: { value: tex.grama }, uNoite: { value: 0 } };
  for (const t of [tex.grama, tex.gramaN]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = alta ? 16 : 6; }
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, envMapIntensity: 0.75 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uni, { tGN: { value: tex.gramaN } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D tGN; float gLin,gLum;\n' + GLSL_RELVA)
      .replace('#include <map_fragment>', /* glsl */`
        vec3 vv=cameraPosition-vW; float dist=length(vv); vec2 vh=vv.xz/max(length(vv.xz),1e-3);
        float fw=max(length(dFdx(vW.xz)),length(dFdy(vW.xz)))*.75; float det=1.-smoothstep(14.,55.,dist);
        vec3 t1=texture2D(tGrama,vW.xz*.93).rgb, t2=texture2D(tGrama,vec2(vW.z,-vW.x)*.31+.37).rgb;
        float lum=dot(t1,vec3(.35,.5,.15))*mix(1.,dot(t2,vec3(.35,.5,.15))*13.,.45); gLum=mix(1.,clamp(lum*14.,.18,2.4),mix(.35,1.,det));
        vec3 cor=relva(vW.xz,vh,det,fw,gLin); cor*=gLum;
        cor=mix(cor,t1*1.35,det*.25);
        vec3 cal=vec3(.80,.82,.78)*mix(1.,clamp(gLum*.55+.5,.55,1.1),det);
        diffuseColor.rgb=mix(cor,cal,gLin*mix(.94,clamp(.55+gLum*.4,.5,.96),det));`)
      .replace('#include <normal_fragment_maps>', /* glsl */`
        { vec3 n1=texture2D(tGN,vW.xz*.93).xyz*2.-1.; float k=(1.-smoothstep(4.,42.,dist))*.75; vec3 nw=normalize(vec3(n1.x*k,1.,-n1.y*k)); normal=normalize((viewMatrix*vec4(nw,0.)).xyz); }`)
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        { float gr=pow(1.-clamp(dot(normalize(vv),vec3(0.,1.,0.)),0.,1.),3.); reflectedLight.indirectDiffuse*=1.+gr*.35; reflectedLight.directDiffuse*=1.+gr*.22*(1.-gLin); reflectedLight.directSpecular*=.5; }`);
  };
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(121, 84).rotateX(-Math.PI / 2), mat); chao.receiveShadow = true; g.add(chao);
  const laminas = criarLaminas(uni, alta); g.add(laminas);
  g.add(criarGols(), criarBandeiras());
  return { grupo: g, uni, laminas };
}

function criarLaminas(uni, alta) {
  // Tufos de lâminas 3D que acompanham a câmera quando ela chega perto do chão
  const LAM = alta ? 9 : 7, N = alta ? 46000 : 13000, R = alta ? 7 : 4.6, pos = [], alt = [], nor = [];
  let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < LAM; i++) {
    const x = (rnd() - .5) * .085, z = (rnd() - .5) * .085, a = rnd() * 6.283, h = .022 + rnd() * .020, w = .0026 + rnd() * .0016, lx = Math.cos(a + 1.3) * h * .45 * rnd(), lz = Math.sin(a + 1.3) * h * .45 * rnd(), c = Math.cos(a) * w, s = Math.sin(a) * w;
    pos.push(x - c, 0, z - s, x + c, 0, z + s, x + lx, h, z + lz); alt.push(0, 0, 1); for (let k = 0; k < 3; k++) nor.push(lx * 9, 1, lz * 9);
  }
  const geo = new THREE.InstancedBufferGeometry(); geo.instanceCount = N;
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('aAlt', new THREE.Float32BufferAttribute(alt, 1));
  const off = new Float32Array(N * 4); for (let i = 0; i < N; i++) { off[i * 4] = rnd() * 2 * R; off[i * 4 + 1] = rnd() * 2 * R; off[i * 4 + 2] = rnd() * 6.283; off[i * 4 + 3] = .75 + rnd() * .55; }
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
  const u = { uCentro: { value: new THREE.Vector2() }, uR: { value: R }, uT: { value: 0 }, uAmp: { value: 1 } };
  const mat = new THREE.MeshStandardMaterial({ roughness: .8, side: THREE.DoubleSide, envMapIntensity: .75 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uni, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAlt; attribute vec4 aOff; uniform vec2 uCentro; uniform float uR,uT,uAmp; varying vec3 vP; varying float vAlt;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(vec3(normal.x,1.,normal.z));')
      .replace('#include <begin_vertex>', /* glsl */`
        vec2 b=mod(aOff.xy-uCentro+uR,2.*uR)-uR; float dd=length(b)/uR; b+=uCentro;
        float c=cos(aOff.z),sn=sin(aOff.z); vec3 t=position; t.xz=mat2(c,-sn,sn,c)*t.xz; float k=aOff.w*(1.-smoothstep(.72,1.,dd))*uAmp; t*=vec3(mix(.6,1.,k),k,mix(.6,1.,k));
        float faixa=smoothstep(-.12,.12,sin(b.x/5.25*3.14159265))*2.-1.; t.z-=faixa*aAlt*.009; t.x+=sin(uT*1.7+b.x*2.+b.y*3.)*aAlt*.0025;
        vec3 transformed=vec3(b.x+t.x,t.y-.004,b.y+t.z); vP=vec3(b.x,dd,b.y); vAlt=aAlt;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; varying float vAlt;\n' + GLSL_RELVA)
      .replace('#include <map_fragment>', /* glsl */`float lin; vec2 vh=normalize(cameraPosition.xz-vP.xz+1e-4); vec3 cor=relva(vP.xz,vh,1.,.004,lin); cor*=mix(.42,1.75,vAlt); diffuseColor.rgb=mix(cor,vec3(.84,.86,.82)*mix(.6,1.,vAlt),lin*.93);`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
  };
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.receiveShadow = true; m.userData.u = u; return m;
}

function texRede() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.clearRect(0, 0, 64, 64); x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
export const REDE = { uImp: { value: new THREE.Vector4(0, 0, 0, 0) } };
function criarGols() {
  const g = new THREE.Group(), pm = new THREE.MeshStandardMaterial({ color: 0xf4f6f6, roughness: .28 }), { golL: L, golA: H } = CAMPO, r = .06;
  const rede = new THREE.MeshStandardMaterial({ map: texRede(), transparent: true, side: THREE.DoubleSide, roughness: .9, color: 0xf0f2f2, depthWrite: false, alphaTest: .04 });
  rede.onBeforeCompile = s => { s.uniforms.uImp = REDE.uImp; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uImp;').replace('#include <project_vertex>', 'vec3 wp=(modelMatrix*vec4(transformed,1.)).xyz; float e=exp(-dot(wp-uImp.xyz,wp-uImp.xyz)*.9)*uImp.w; transformed.x+=e; transformed.y+=e*.15;\n#include <project_vertex>'); };
  for (const lado of [-1, 1]) {
    const t = new THREE.Group(); t.position.x = lado * (CAMPO.comp / 2); t.scale.x = lado; // profundidade para +x local
    const poste = (a, b, raio = r, m = pm) => { const d = b.clone().sub(a), c = new THREE.Mesh(new THREE.CylinderGeometry(raio, raio, d.length(), 16), m); c.position.copy(a).addScaledVector(d, .5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); c.castShadow = true; t.add(c); };
    const V = (x, y, z) => new THREE.Vector3(x, y, z), w = L / 2 + r;
    poste(V(0, 0, -w), V(0, H + r, -w)); poste(V(0, 0, w), V(0, H + r, w)); poste(V(0, H + r, -w - r), V(0, H + r, w + r));
    const cz = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: .5, metalness: .6 });
    for (const s of [-1, 1]) { poste(V(2.4, 0, s * (w + .3)), V(2.4, 2.35, s * (w + .3)), .035, cz); poste(V(1.9, 0, s * w), V(0, .04, s * w), .025, pm); }
    poste(V(1.9, .03, -w), V(1.9, .03, w), .025, pm);
    const malha = (fn, u, v, ru, rv) => { const ge = new THREE.PlaneGeometry(1, 1, u, v), p = ge.attributes.position, uv = ge.attributes.uv; for (let i = 0; i < p.count; i++) { const a = p.getX(i) + .5, b = p.getY(i) + .5, q = fn(a, b); p.setXYZ(i, q[0], q[1], q[2]); uv.setXY(i, a * ru, b * rv); } ge.computeVertexNormals(); const m = new THREE.Mesh(ge, rede); m.renderOrder = 3; t.add(m); };
    const pende = (a, b) => Math.sin(a * Math.PI) * Math.sin(b * Math.PI) * .12;
    malha((a, b) => [1.95 - .25 * b * b + pende(a, b) * .8, b * (H - .02), (a - .5) * 2 * w], 30, 14, 61, 20);
    malha((a, b) => [b * 1.7, H + r - pende(a, b), (a - .5) * 2 * w], 30, 8, 61, 14);
    for (const s of [-1, 1]) malha((a, b) => [a * (1.95 - .25 * b * b), b * H, s * (w + pende(a, b) * .5)], 8, 14, 16, 20);
    g.add(t);
  }
  return g;
}
export const VENTO = { value: 0 };
function criarBandeiras() {
  const g = new THREE.Group(), pm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .4 }), fm = new THREE.MeshStandardMaterial({ color: 0xe0362c, side: THREE.DoubleSide, roughness: .8 });
  fm.onBeforeCompile = s => { s.uniforms.uT = VENTO; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', 'vec3 transformed=position; transformed.z+=sin(position.x*13.-uT*6.)*.05*position.x/.45; transformed.y-=position.x*.12;'); };
  for (const x of [-1, 1]) for (const z of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.0125, .0125, 1.5, 8), pm); p.position.set(x * 52.5, .75, z * 34); p.castShadow = true; const f = new THREE.Mesh(new THREE.PlaneGeometry(.45, .32, 12, 4).translate(.225, 0, 0), fm); f.position.set(x * 52.5, 1.33, z * 34); f.castShadow = true; g.add(p, f); }
  return g;
}
export function criarBola() {
  // Gomos calculados do icosaedro truncado (12 pentágonos + 20 hexágonos)
  const W = 512, H = 256, c = document.createElement('canvas'), b = document.createElement('canvas'); c.width = b.width = W; c.height = b.height = H; const x = c.getContext('2d'), y = b.getContext('2d'), A = x.createImageData(W, H), B = y.createImageData(W, H);
  const f = (1 + Math.sqrt(5)) / 2, P = []; for (const s of [-1, 1]) for (const t of [-1, 1]) P.push([0, s, t * f], [s, t * f, 0], [s * f, 0, t]);
  const n = Math.hypot(1, f), pe = P.map(v => v.map(k => k / n)), he = []; for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) { const d = (a, q) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2]; if (d(pe[i], pe[j]) > .4 && d(pe[j], pe[k]) > .4 && d(pe[i], pe[k]) > .4) { const s = [0, 1, 2].map(m => pe[i][m] + pe[j][m] + pe[k][m]), l = Math.hypot(...s); he.push(s.map(q => q / l)); } }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const th = (j + .5) / H * Math.PI, ph = (i + .5) / W * 2 * Math.PI, v = [-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th)]; let a = -9, b2 = -9, tp = 0;
    pe.forEach(q => { const d = (v[0] * q[0] + v[1] * q[1] + v[2] * q[2]) / .9393; if (d > a) { b2 = a; a = d; tp = 1; } else if (d > b2) b2 = d; }); he.forEach(q => { const d = (v[0] * q[0] + v[1] * q[1] + v[2] * q[2]) / .9150; if (d > a) { b2 = a; a = d; tp = 0; } else if (d > b2) b2 = d; });
    const e = Math.min(1, (a - b2) / .03), k = (j * W + i) * 4, cor = tp ? [20, 28, 60] : [242, 243, 240], m = .35 + .65 * Math.min(1, e * 1.6); for (let q = 0; q < 3; q++) { A.data[k + q] = cor[q] * m; B.data[k + q] = 255 * Math.pow(e, .5); } A.data[k + 3] = B.data[k + 3] = 255;
  }
  x.putImageData(A, 0, 0); y.putImageData(B, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.SphereGeometry(.11, 40, 24), new THREE.MeshStandardMaterial({ map: t, bumpMap: new THREE.CanvasTexture(b), bumpScale: 1.2, roughness: .38 })); m.castShadow = true; return m;
}
