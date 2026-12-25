// Atletas: malha com 3 níveis de detalhe, material único (pele, uniforme, chuteira, olhos) e sistema de animação.
import * as THREE from 'three';
import { medirCabeca, couro, areaBarba, geometriaCabelo, materialFios, FisicaCabelo, NG, NN } from './cabelo.js';
import { Tecido } from './tecido.js';
const NB = 26, Q4 = NB * 4;
export const PELES = ['negra', 'parda', 'morena', 'clara', 'clara2', 'asiatica'];
let D = null; // dados carregados
export const dados = () => D;

export function prepararDados(meta, bin, anim, tex) {
  D = { meta, tex, J: Object.fromEntries(meta.bones.map((b, i) => [b, i])), clips: {}, vars: [] };
  for (const [n, c] of Object.entries(meta.clips)) {
    const q = new Float32Array(new Int16Array(anim, c.o, c.f * Q4)); for (let i = 0; i < q.length; i++) q[i] /= 32767;
    D.clips[n] = { ...c, nome: n, q, r: new Float32Array(anim.slice(c.o + c.f * Q4 * 2, c.o + c.f * Q4 * 2 + c.f * 24)), dur: (c.f - 1) / meta.fps };
  }
  { // "alerta": joelhos soltos e braços abertos, entre o parado e a base de quem marca
    const g = D.clips.goleiro, p = D.clips.idle, q = new Float32Array(g.q.length), r = new Float32Array(g.r.length), A = p.q.subarray(0, Q4), W = .5; for (let i = 0; i < g.f; i++) { mistura(A, g.q.subarray(i * Q4, i * Q4 + Q4), W, q.subarray(i * Q4, i * Q4 + Q4)); for (let k = 0; k < 6; k++) r[i * 6 + k] = p.r[k] + (g.r[i * 6 + k] - p.r[k]) * W; } D.clips.alerta = { ...g, nome: 'alerta', q, r };
  }
  for (const c of Object.values(D.clips)) if (c.loop) c.fase = faseDoCiclo(c);
  for (const v of meta.variants) {
    let o = v.o; const S = v.sim, al = () => { o = (o + 3) & ~3; }, f4 = c => { const a = new Float32Array(bin, o, c); o += c * 4; return a; }, u2 = c => { const a = new Uint16Array(bin, o, c); o += c * 2; return a; };
    const pano = { n: S.n, p: f4(S.n * 3), folga: f4(S.n), w: f4(S.n * 4), e: u2(S.e * 2), b: u2(S.b * 2), f: u2(S.f * 3), j: new Uint8Array(bin, o, S.n * 4) }; o += S.n * 4; al(); const mi = u2(v.morf.n), md = new Int8Array(bin, o, v.morf.n * 12); o += v.morf.n * 12; al(); const sobr = f4(v.sobr * 6); o = v.o + v.nx;
    const n = v.n, mf = new Int8Array(n * 16); for (let i = 0; i < mi.length; i++) for (let m = 0; m < 4; m++) for (let k = 0; k < 3; k++) mf[mi[i] * 16 + m * 4 + k] = md[i * 12 + m * 3 + k];
    const p16 = new Uint16Array(bin, o, n * 4); o += n * 8; const nr = new Int8Array(bin, o, n * 4); o += n * 4; const uv = new Uint16Array(bin, o, n * 4); o += n * 8; const ji = new Uint8Array(bin, o, n * 4); o += n * 4; const jw = new Uint8Array(bin, o, n * 4); o += n * 4; const sb = new Uint16Array(bin, o, n * 2); o += n * 4;
    const pos = new Float32Array(n * 3), part = new Float32Array(n), luva = new Float32Array(n * 4).fill(0);
    const mao = new Set(['handL', 'handR', 'fingAL', 'fingAR', 'fingBL', 'fingBR'].map(b => D.J[b])), bra = new Set(['armL', 'armR', 'foreL', 'foreR'].map(b => D.J[b]));
    for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = v.lo[k] + p16[i * 4 + k] / 65535 * (v.hi[k] - v.lo[k]); part[i] = p16[i * 4 + 3]; for (let k = 0; k < 4; k++) { const w = jw[i * 4 + k] / 255; if (mao.has(ji[i * 4 + k])) luva[i * 4] += w; if (bra.has(ji[i * 4 + k])) luva[i * 4 + 1] += w; } }
    const cb = medirCabeca(v, pos, part), h = cb.h; for (let i = 0; i < n; i++) { luva[i * 4 + 2] = luva[i * 4 + 3] = -1; const y = pos[i * 3 + 1] - h[1]; if (part[i] === 0 && y > cb.qx - .06) { const x = pos[i * 3] - h[0], z = pos[i * 3 + 2] - h[2]; luva[i * 4 + 2] = Math.max(-1, Math.min(1, couro(cb, x, y, z, (v.o % 7) * .008))); luva[i * 4 + 3] = Math.max(-1, Math.min(1, areaBarba(cb, x, y, z))); } }
    const im = new THREE.InterleavedBuffer(mf, 16);
    const ib = new THREE.InterleavedBuffer(nr, 4), at = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.InterleavedBufferAttribute(ib, 3, 0, true), aAO: new THREE.InterleavedBufferAttribute(ib, 1, 3, true), aUv: new THREE.BufferAttribute(uv, 4, true), skinIndex: new THREE.BufferAttribute(ji, 4), skinWeight: new THREE.BufferAttribute(jw, 4, true), aParte: new THREE.BufferAttribute(part, 1), aBraco: new THREE.BufferAttribute(luva, 4), aSim: new THREE.BufferAttribute(sb, 2) }; for (let m = 0; m < 4; m++) at['aM' + m] = new THREE.InterleavedBufferAttribute(im, 3, m * 4, true);
    const geos = v.counts.map(c => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(new THREE.BufferAttribute(new Uint16Array(bin.slice(o, o + c * 2)), 1)); o += c * 2; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .95, 0), 1.6); return g; });
    const V = Object.assign(v, { corpo: geos.slice(0, 3), cilios: geos.slice(3), pano, sobr, posAbs: pos, normAbs: nr, part, idx0: geos[0].index.array, morfFull: mf }); const face = []; for (let i = 0; i < n; i++) if (part[i] === 0 && pos[i * 3 + 2] - h[2] > .03 && pos[i * 3 + 1] - h[1] > cb.ey - .01 && pos[i * 3 + 1] - h[1] < cb.ey + .05) face.push(i);
    V.maisPerto = q => { let b = 0, bd = 9; for (const i of face) { const d = (pos[i * 3] - h[0] - q.x) ** 2 + (pos[i * 3 + 1] - h[1] - q.y) ** 2 + (pos[i * 3 + 2] - h[2] - q.z) ** 2; if (d < bd) { bd = d; b = i; } } return b; }; D.vars.push(V);
  }
  return D;
}
const _q = new THREE.Quaternion(), _p = new THREE.Vector3();
function fkOsso(q, base, alvo) { // posição do osso no esqueleto de referência (relativa ao quadril)
  const par = D.meta.parents, jj = D.meta.variants[0].joints, cad = []; for (let i = alvo; i >= 0; i = par[i]) cad.unshift(i);
  const G = new THREE.Quaternion(), P = new THREE.Vector3(); cad.forEach((b, k) => { if (k) { const a = jj[par[b]], c = jj[b]; P.add(_p.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]).applyQuaternion(G)); } _q.set(q[base + b * 4], q[base + b * 4 + 1], q[base + b * 4 + 2], q[base + b * 4 + 3]); G.multiply(_q); }); return P;
}
function faseDoCiclo(c) { let m = -9, f = 0; const lat = c.dir[0] !== 0; for (let i = 0; i < c.f - 1; i++) { const p = fkOsso(c.q, i * Q4, D.J.footL), v = lat ? p.x : p.z; if (v > m) { m = v; f = i; } } return f / (c.f - 1); }

// ---------- uniforme desenhado em canvas
export function criarKit(k) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); const Y = v => (1 - v) * S; // v da UV
  const camisa = (x0, costas) => {
    x.save(); x.beginPath(); x.rect(x0, 0, 512, Y(.42)); x.clip(); x.fillStyle = k.camisa; x.fillRect(x0, 0, 512, Y(.42)); const h = Y(.42), cx = x0 + 256;
    if (k.estilo === 'listras') { x.fillStyle = k.det; for (let i = -6; i <= 6; i++) if (i & 1) x.fillRect(cx + i * 30 - 15, 0, 30, h); }
    if (k.estilo === 'faixa' && !costas) { x.fillStyle = k.det; x.beginPath(); x.moveTo(cx + 150, 60); x.lineTo(cx + 215, 110); x.lineTo(cx - 95, h); x.lineTo(cx - 190, h - 40); x.fill(); }
    if (k.estilo === 'degrade') { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, k.camisa); g.addColorStop(1, k.det); x.fillStyle = g; x.fillRect(x0, 0, 512, h); x.globalAlpha = .16; x.strokeStyle = '#000'; x.lineWidth = 3; for (let i = -10; i < 26; i++) { x.beginPath(); x.moveTo(x0 + i * 30, 0); x.lineTo(x0 + i * 30 + 260, h); x.stroke(); } x.globalAlpha = 1; }
    x.fillStyle = k.gola; x.beginPath(); x.ellipse(cx, 0, 58, costas ? 26 : 62, 0, 0, 7); x.fill(); x.fillRect(x0, 215, 78, 14); x.fillRect(x0 + 434, 215, 78, 14); // gola e punhos aproximados
    if (!costas) { x.fillStyle = k.num; x.textAlign = 'center'; x.font = '800 34px "Barlow Condensed",Arial'; x.fillText(k.patro, cx, 262, 132); x.save(); x.translate(cx + 46, 178); x.scale(.8, .8); x.fillStyle = k.num; x.beginPath(); x.moveTo(-20, -24); x.lineTo(20, -24); x.lineTo(20, 4); x.quadraticCurveTo(16, 22, 0, 30); x.quadraticCurveTo(-16, 22, -20, 4); x.fill(); x.fillStyle = k.camisa; x.beginPath(); x.arc(0, -1, 11, 0, 7); x.fill(); x.fillStyle = k.det; x.font = '800 15px Arial'; x.fillText('★', 0, 5); x.restore(); }
    x.restore();
  };
  camisa(0, false); camisa(512, true);
  x.fillStyle = k.calcao; x.fillRect(0, Y(.415), 1024, Y(.155) - Y(.415)); x.fillStyle = k.calcaoDet; for (const u of [0, 498, 512, 1010]) x.fillRect(u, Y(.415), 16, 300); for (const u of [230, 742]) { x.fillRect(u - 230, Y(.18), 512, 9); }
  x.fillStyle = k.meiao; x.fillRect(0, Y(.152), 1024, 200); x.fillStyle = k.meiaoDet; x.fillRect(0, Y(.143), 1024, 11); x.fillRect(0, Y(.126), 1024, 6);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function criarNumero(n, nome, cor) { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = cor; x.textAlign = 'center'; x.font = '700 40px "Barlow Condensed",Arial'; x.fillText(nome, 128, 44, 240); x.font = '800 200px "Barlow Condensed",Arial'; x.fillText(n, 128, 214); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

const GLSL_V = /* glsl */`
attribute vec4 aUv,aBraco; attribute float aParte,aAO; attribute vec2 aSim; attribute vec3 aM0,aM1,aM2,aM3; varying vec4 vKUv,vBraco; varying float vParte,vAO,vRuga; varying vec3 vRep; uniform vec3 uCab,uBal; uniform float uT,uMov,uGK,uSim; uniform vec4 uExpr,uMx; uniform sampler2D tSim;
vec3 expressao(vec3 p){ return p+aM0*uMx.x*uExpr.x+aM1*uMx.y*uExpr.y+aM2*uMx.z*uExpr.z+aM3*uMx.w*uExpr.w; }
vec4 pano(int l){ return .5*(texelFetch(tSim,ivec2(int(aSim.x+.5),l),0)+texelFetch(tSim,ivec2(int(aSim.y+.5),l),0)); }
bool ehPano(){ return aParte>.5&&aParte<2.5; }`;
const GLSL_POS = /* glsl */`#include <begin_vertex>
      vKUv=aUv; vParte=aParte; vAO=aAO; vBraco=aBraco; vRep=position-uCab; vRuga=0.; transformed=expressao(transformed);
      float solto=ehPano()?(aParte<1.5?smoothstep(.62,.42,aUv.y):smoothstep(.30,.16,aUv.y)):0.;
      if(ehPano()&&uSim<.5){ float o=sin(position.x*17.+uT*11.)*.6+sin(position.y*23.-uT*14.+position.z*19.)*.4; transformed+=normal*o*solto*(.003+.010*uMov); }
      if(aParte<.5&&uGK>.5) transformed+=normal*(.007*smoothstep(.35,.6,aBraco.x)+.003*step(.3,aBraco.y));`;
const GLSL_SKIN = /* glsl */`#include <skinning_vertex>
      if(ehPano()){ if(uSim>.5){ vec4 d=pano(0); transformed+=d.xyz; vRuga=d.w; } else transformed+=uBal*solto; }`;
function materialCorpo(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: .6, metalness: 0, envMapIntensity: 1 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + GLSL_V).replace('#include <begin_vertex>', GLSL_POS).replace('#include <skinning_vertex>', GLSL_SKIN)
      .replace('#include <skinnormal_vertex>', '#include <skinnormal_vertex>\nif(ehPano()&&uSim>.5) objectNormal=normalize(objectNormal+pano(1).xyz);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', /* glsl */`#include <common>
      varying vec4 vKUv,vBraco; varying float vParte,vAO,vRuga; varying vec3 vRep; uniform sampler2D tPele,tKit,tBota,tOlho,tTec,tNum,tDente; uniform vec3 uBota,uLuva,uCabCor,uFace,uTom; uniform vec4 uExpr; uniform vec2 uOlhar; uniform float uRaspado,uBarba,uGK,uOlho,uSuor; int gP; float gAO,gCo=0.,gPoro=0.,gOleo=0.;
      float hh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1.,0.)),f.x),mix(hh(i+vec2(0.,1.)),hh(i+1.),f.x),f.y); }
      float dobra(vec2 p){ p+=.35*vec2(vn(p*1.7),vn(p*1.7+9.)); float a=vn(vec2(p.x*.9+p.y*.55,p.y*2.6-p.x*.7)),b=vn(vec2(p.x*1.9-p.y*.8,p.y*4.1+p.x*1.1)+17.); return a*.65+b*.35; }
      vec3 inclina(vec3 n,vec2 uvq,vec2 g,float fd){ vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 s0=dFdx(uvq),s1=dFdy(uvq); vec3 q1p=cross(q1,n),q0p=cross(n,q0); vec3 T=q1p*s0.x+q0p*s1.x,B=q1p*s0.y+q0p*s1.y; float de=max(dot(T,T),dot(B,B)); float sc=de==0.?0.:fd*inversesqrt(de); return normalize(n+(T*g.x+B*g.y)*sc); }`)
      .replace('#include <map_fragment>', /* glsl */`
        gP=int(vParte+.5); gAO=vAO; vec2 uo=vKUv.xy; if(gP==5) uo+=uOlhar*step(vRep.z,9.); vec3 pele=texture2D(tPele,vKUv.xy).rgb, kit=texture2D(tKit,vKUv.xy).rgb, bota=texture2D(tBota,vKUv.xy).rgb, olho=texture2D(tOlho,vec2((clamp(uo.x,.0,1.)+uOlho)*.25,uo.y)).rgb, dente=texture2D(tDente,vKUv.xy).rgb; vec2 nu=(vec2((vKUv.x-.5)*2.,(vKUv.y-.42)/.58)-vec2(.335,.30))/vec2(.33,.50); vec4 num=texture2D(tNum,clamp(nu,0.,1.));
        vec3 cor;
        if(gP==0){ // uFace = (altura dos olhos, altura da boca, z da frente do rosto)
          float cab=step(-.99,vBraco.z), r1=vn(vRep.xy*95.+vRep.z*60.), r2=vn(vRep.yx*31.+vRep.zy*23.); cor=pele*uTom; cor*=1.+(r1-.5)*.07+(r2-.5)*.10;
          float bx=abs(vRep.x), boch=smoothstep(.030,.0,length(vec2(bx-.040,(vRep.y-mix(uFace.x,uFace.y,.58))*1.1)))*step(uFace.z-.07,vRep.z), nar=smoothstep(.020,.0,length(vec2(bx,(vRep.y-mix(uFace.x,uFace.y,.60))*.9)))*step(uFace.z-.035,vRep.z), orl=smoothstep(.070,.085,bx)*step(uFace.y,vRep.y)*step(vRep.y,uFace.x+.02);
          float lum=dot(pele,vec3(.33)); cor=mix(cor,cor*vec3(1.13,.86,.82),(boch*.75+nar*.6+orl*.8)*mix(.35,1.,smoothstep(.1,.5,lum))); gOleo=cab*(nar+smoothstep(.045,.0,bx)*smoothstep(uFace.x+.01,uFace.x+.03,vRep.y)*(1.-smoothstep(uFace.x+.055,uFace.x+.075,vRep.y)));
          float sar=smoothstep(.80,.95,vn(vRep.xy*520.+vRep.z*410.)); cor*=1.-.10*sar*cab;
          vec2 fio=vec2(atan(vRep.x,vRep.z-.01)*.085,length(vRep)+vRep.y*.6)*1300.; float ru=vn(fio); float co=smoothstep(-.04,.22,vBraco.z+(vn(vRep.xz*260.)-.5)*.22); gCo=co*uRaspado; vec3 couroC=mix(pele*.42,uCabCor*1.2,.62)*(.55+.75*ru); cor=mix(cor,couroC,gCo);
          float ba=smoothstep(-.25,.75,vBraco.w+(vn(vRep.xy*230.)-.5)*.5)*uBarba; float pb=smoothstep(.40,.75,vn(fio*1.1)); cor=mix(cor,mix(cor*vec3(.70,.72,.78),uCabCor*1.2,.25+.45*pb),ba*(.42+.38*pb)); gCo=max(gCo,ba*.5);
          if(uGK>.5){ float lv=smoothstep(.45,.55,vBraco.x); cor=mix(cor,uLuva,lv); } gPoro=1.-gCo; }
        else if(gP<=3){ cor=kit; if(gP==1&&vKUv.x>.5&&nu.x>0.&&nu.x<1.&&nu.y>0.&&nu.y<1.) cor=mix(cor,num.rgb,num.a); }
        else if(gP==4) cor=mix(vec3(.02),uBota,smoothstep(.12,.5,bota.r))*(.35+bota.r*.95);
        else if(gP==8){ float verm=smoothstep(.10,.30,dente.r-dente.b); cor=mix(vec3(.80,.77,.70),dente*.8,verm); gAO=max(gAO,.55); }
        else { vec2 oc=vRep.xy-vec2(sign(vRep.x)*abs(vRep.x),uFace.x); float esc=smoothstep(.10,.32,max(olho.r,max(olho.g,olho.b))); cor=mix(vec3(dot(olho,vec3(.4,.45,.15)))*vec3(1.35,1.,.72),olho,esc>.5?1.:.45)*mix(1.8,1.10,esc); cor*=mix(1.,.50,smoothstep(.001,.0065,vRep.y-uFace.x))*mix(1.,.80,smoothstep(-.002,-.007,vRep.y-uFace.x)); gAO=max(gAO,.72); }
        diffuseColor.rgb=cor;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gP==0?mix(.60,.42,uSuor)-.10*gOleo+.10*(vn(vRep.xy*160.+vRep.z*90.)-.5):gP==4?.33:gP==5?.06:gP==8?.18:.82; if(gP==0&&uGK>.5&&vBraco.x>.5) roughnessFactor=.7; roughnessFactor=mix(roughnessFactor,.95,gCo);')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        if(gP>=1&&gP<=3){ vec3 mn=texture2D(tTec,vKUv.zw).xyz*2.-1.; float ka=gP==1?.95:gP==2?.55:0.; vec2 mm=vKUv.zw*(gP==3?520.:420.); float fd=1.-smoothstep(.15,.6,fwidth(mm.x)); vec2 g=mn.xy*ka+vec2(sin(mm.x*6.283),sin(mm.y*6.283))*.11*fd;
          if(gP<3){ vec2 pw=vKUv.zw*(gP==1?15.:13.); float e=.05,d0=dobra(pw); vec2 gd=vec2(dobra(pw+vec2(e,0.))-d0,dobra(pw+vec2(0.,e))-d0)/e; float ap=clamp(vRuga*9.,0.,1.); g-=gd*(.14+1.05*ap); gAO*=1.-ap*.35*smoothstep(.55,.25,d0); }
          normal=inclina(normal,vKUv.zw,g,faceDirection); }
        else if(gP==0){ vec2 pu=vKUv.xy*1500.; float fd=1.-smoothstep(.25,.9,fwidth(pu.x)+fwidth(pu.y)); if(fd>.01){ float e=.35,h0=vn(pu)+.6*vn(pu*.43+5.); vec2 g=vec2(vn(pu+vec2(e,0.))+.6*vn((pu+vec2(e,0.))*.43+5.)-h0,vn(pu+vec2(0.,e))+.6*vn((pu+vec2(0.,e))*.43+5.)-h0)/e; normal=inclina(normal,vKUv.xy,-g*.16*fd,faceDirection); } }`)
      .replace('#include <lights_physical_pars_fragment>', /* glsl */`#include <lights_physical_pars_fragment>
        void RE_Atleta(const in IncidentLight dl,const in vec3 gp,const in vec3 gn,const in vec3 gv,const in vec3 cn,const in PhysicalMaterial mt,inout ReflectedLight rl){
          if(gP==0&&!(uGK>.5&&vBraco.x>.5)){ float nl=dot(gn,dl.direction); vec3 w=vec3(.34,.13,.07); vec3 d=clamp((vec3(nl)+w)/(1.+w),0.,1.); d*=mix(d,vec3(1.),.72); rl.directDiffuse+=dl.color*d*BRDF_Lambert(mt.diffuseColor);
            PhysicalMaterial a=mt,b=mt; a.roughness=max(mt.roughness*.72,.2); b.roughness=min(mt.roughness*1.45,1.); a.specularColor=b.specularColor=vec3(.034); vec3 ir=max(nl,0.)*dl.color; rl.directSpecular+=ir*(BRDF_GGX(dl.direction,gv,gn,a)*.45+BRDF_GGX(dl.direction,gv,gn,b)*.75); }
          else { RE_Direct_Physical(dl,gp,gn,gv,cn,mt,rl); if(gP>=1&&gP<=3){ float nl=dot(gn,dl.direction); rl.directDiffuse+=dl.color*mt.diffuseColor*(max(-nl,0.)*.05+max(nl,0.)*pow(1.-max(dot(gn,gv),0.),3.)*.12); } } }
        #undef RE_Direct
        #define RE_Direct RE_Atleta`)
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        { reflectedLight.indirectDiffuse*=gP==0?mix(vec3(gAO),pow(vec3(gAO),vec3(.55,.9,1.)),.8):vec3(gAO); reflectedLight.indirectSpecular*=gAO*gAO; reflectedLight.directDiffuse*=mix(1.,gAO,.45); reflectedLight.directSpecular*=gAO*(1.-gCo*.8); reflectedLight.indirectSpecular*=1.-gCo*.7;
          float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.); if(gP>=1&&gP<=3) reflectedLight.indirectDiffuse*=1.+fr*.9; }`);
  };
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); d.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + GLSL_V).replace('#include <begin_vertex>', GLSL_POS).replace('#include <skinning_vertex>', GLSL_SKIN); };
  return { m, d };
}
function materialCilios(u) {
  const m = new THREE.MeshStandardMaterial({ roughness: .7, side: THREE.DoubleSide, envMapIntensity: .3 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + GLSL_V).replace('#include <begin_vertex>', '#include <begin_vertex>\nvKUv=aUv; transformed=expressao(transformed);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vKUv; uniform sampler2D tCilio; uniform vec3 uCabCor;').replace('#include <map_fragment>', 'if(texture2D(tCilio,vKUv.xy).a<.32) discard; diffuseColor.rgb=uCabCor*.35;');
  }; return m;
}
/** tamanho de um pixel a 1 m (ajustado pela câmera) e densidade dos fios (menor no celular) */
export const PIXEL = { value: .0007 }, DENS = { v: 1 }; const vazio = new THREE.DataTexture(new Float32Array(8), 1, 2, THREE.RGBAFormat, THREE.FloatType); vazio.needsUpdate = true;
const branco = new THREE.DataTexture(new Uint8Array(4), 1, 1); branco.needsUpdate = true;

const compartilhar = g => { const n = new THREE.BufferGeometry(); for (const k in g.attributes) n.setAttribute(k, g.attributes[k]); n.setIndex(g.index); n.boundingSphere = g.boundingSphere; return n; };
const rs = () => (Math.random() + Math.random() - 1); const MOLAS = [['spine3', 34, .8], ['head', 24, .85], ['armL', 34, .75], ['armR', 34, .75], ['foreL', 28, .68], ['foreR', 28, .68], ['handL', 22, .6], ['handR', 22, .6]];
const Q = () => new THREE.Quaternion(), W3 = () => new THREE.Vector3(), _q2 = Q(), _qa = Q(), _qb = Q(), _qc = Q(), _qk = Q(), _qh = Q(), _id = Q(), _e = new THREE.Euler(), _a = W3(), _b = W3(), _c = W3(), _d = W3(), _o = W3(), _t = W3(), _n = W3(), _u = W3(), _v = W3(), _w = W3(), _t3 = new Float32Array(3);
/** vetor de rotação de a·b⁻¹ */
function logq(a, i, b, j, o, k) { const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = -b[j], by = -b[j + 1], bz = -b[j + 2], bw = b[j + 3]; let x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx, z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz; if (w < 0) { x = -x; y = -y; z = -z; w = -w; } const l = Math.hypot(x, y, z), f = l > 1e-6 ? 2 * Math.atan2(l, w) / l : 2; o[k] = x * f; o[k + 1] = y * f; o[k + 2] = z * f; }
/** q = exp(v)·q */
function expq(v, k, q, i) { const x = v[k], y = v[k + 1], z = v[k + 2], l = Math.hypot(x, y, z); if (l < 1e-5) return; const s = Math.sin(l / 2) / l, ax = x * s, ay = y * s, az = z * s, aw = Math.cos(l / 2), bx = q[i], by = q[i + 1], bz = q[i + 2], bw = q[i + 3]; q[i] = aw * bx + ax * bw + ay * bz - az * by; q[i + 1] = aw * by - ax * bz + ay * bw + az * bx; q[i + 2] = aw * bz + ax * by - ay * bx + az * bw; q[i + 3] = aw * bw - ax * bx - ay * by - az * bz; }
export class Atleta {
  constructor(o) {
    this.o = o; const v = this.v = D.vars[o.var], t = D.tex; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.lean = 0; this.leanF = 0; this.fase = Math.random(); this.vLoc = 0; this.olhar = null; this.giroCab = 0; this.base = o.base || null; this.cansaco = 0; this.esc = v.joints[0][1] / D.meta.leg;
    this.u = { tPele: { value: t.peles[o.pele] }, tKit: { value: o.kit }, tBota: { value: t.bota }, tOlho: { value: t.olho }, tTec: { value: t.tecido }, tCilio: { value: t.cilio }, tDente: { value: t.dente }, tNum: { value: o.num ? criarNumero(o.num, o.nome || '', o.corNum) : branco }, uBota: { value: new THREE.Color(o.bota || 0xffffff) }, uLuva: { value: new THREE.Color(o.luva || 0xffffff) }, uCabCor: { value: new THREE.Color(o.cabelo || 0x120c08) }, uRaspado: { value: o.estilo === 'raspado' ? .80 : .86 }, uBarba: { value: [0, .5, .8, .95][o.barba || 0] }, uSim: { value: 0 }, tSim: { value: vazio }, uBal: { value: new THREE.Vector3() }, uExpr: { value: new THREE.Vector4(0, 0, 0, 0) }, uMx: { value: new THREE.Vector4(...v.morf.mx) }, uOlhar: { value: new THREE.Vector2() }, uFace: { value: new THREE.Vector3(v.cab.ey, v.cab.ym, v.marcos.nariz - v.cab.h[2] - .015) }, uTom: { value: new THREE.Color(...(o.tom || [1.04, 1.02, 1])) }, uMecha: { value: new THREE.Color(o.mecha || 0x000000) }, uMechaQ: { value: o.mecha ? 1 : 0 }, uCen: { value: v.cab.C }, uGuia: { value: Array.from({ length: NG * NN }, () => new THREE.Vector3()) }, uLarg: { value: .0014 }, uPix: PIXEL, uGK: { value: o.gk ? 1 : 0 }, uOlho: { value: o.olho ?? 0 }, uCab: { value: new THREE.Vector3(...v.joints[D.J.head]) }, uT: { value: 0 }, uMov: { value: 0 }, uSuor: { value: .5 } };
    this.ossos = D.meta.bones.map(n => { const b = new THREE.Bone(); b.name = n; return b; }); D.meta.parents.forEach((p, i) => { const a = v.joints[i]; if (p >= 0) { const q = v.joints[p]; this.ossos[p].add(this.ossos[i]); this.ossos[i].position.set(a[0] - q[0], a[1] - q[1], a[2] - q[2]); } else this.ossos[i].position.set(...a); });
    this.grupo = new THREE.Group(); const inv = v.joints.map(j => new THREE.Matrix4().makeTranslation(-j[0], -j[1], -j[2])), sk = new THREE.Skeleton(this.ossos, inv);
    const mc = materialCorpo(this.u), mf = materialFios(this.u); this.malha = new THREE.SkinnedMesh(v.corpo[1], mc.m); this.malha.customDepthMaterial = mc.d; this.pelo = new THREE.SkinnedMesh(v.cilios[1], materialCilios(this.u)); this.g = geometriaCabelo(v, o.estilo || 'degrade', o.barba || 0, DENS.v); this.fios = new THREE.Mesh(compartilhar(this.g.geo), mf.m); this.fios.customDepthMaterial = mf.d; this.fios.frustumCulled = false; this.fios.castShadow = this.fios.receiveShadow = true; this.ossos[5].add(this.fios);
    for (const m of [this.malha, this.pelo]) { m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = m === this.malha; }
    this.grupo.add(this.ossos[0], this.malha, this.pelo);
    this.A = new Float32Array(Q4); this.B = new Float32Array(Q4); this.S = new Float32Array(Q4); this.H = new Float32Array(3); this.Hs = new Float32Array(3); this.H2 = new Float32Array(6); this.X = new Float32Array(NB * 3 + 3); this.Vx = new Float32Array(NB * 3 + 3); this.ant1 = new Float32Array(Q4); this.ant2 = new Float32Array(Q4); this.Ha1 = new Float32Array(3); this.dtA = .016; this.w0 = 12; this.pend = false; this.mola = MOLAS.map(() => ({ q: new THREE.Quaternion(), v: new THREE.Vector3(), on: false })); this.alc = { i: 0, w: 0, p: new THREE.Vector3() }; this.pe = [0, 1].map(() => ({ o: new THREE.Vector3(), trava: null, ant: new THREE.Vector3(), nv: true })); this.rit = { a: rs(), b: rs(), c: rs(), d: rs() }; this.pisca = 1 + Math.random() * 3; this.tv = Math.random() * 60; this.folego = 0; this.emo = null; this.expr = [0, 0, 0, 0]; this.og = [0, 0, 0]; this.acao = null; this.lod = 1; this.passo = 0;
    this.lod = -1; this.setLOD(1); this._loco(0, 0, 0); this._aplicar();
  }
  setLOD(n) {
    if (n === this.lod) return; this.lod = n; this.malha.geometry = this.v.corpo[n]; this.pelo.geometry = this.v.cilios[n]; this.pelo.visible = n < 2; this.fios.castShadow = n < 2; const g = this.g, f = [1, .36, .10][n], K6 = g.K * 6, q = Math.floor(g.nCab * f / K6) * K6; this.fios.geometry.setDrawRange(n < 2 ? 0 : g.nRosto, q + (n < 2 ? g.nRosto : 0)); this.u.uLarg.value = g.E.larg * [1, 1.75, 3.6][n] / Math.sqrt(DENS.v); if (n) this.fisica(false);
  }
  /** liga/desliga a simulação de roupa e cabelo (só para quem está perto da câmera) */
  fisica(on) { if (on === !!this.sim) return; this.sim = on; if (on) { this.pano ||= new Tecido(this); this.mechas ||= new FisicaCabelo(this.g, this.v.cab, this.u.uGuia.value); this.pano.novo = this.mechas.novo = true; this.u.tSim.value = this.pano.tex; } this.u.uSim.value = on ? 1 : 0; if (!on) this.u.uGuia.value.forEach(v => v.set(0, 0, 0)); }
  simularPanos(dt, vento, q = 2) { // depois de posicionar os ossos
    if (this.sim) { this.pano.passo(dt, q); this.mechas.passo(dt, this.ossos[5], vento); return; }
    // de longe: só um balanço com inércia
    const b = this.bal ||= { p: new THREE.Vector3(), v: new THREE.Vector3(), va: this.vel.clone() }; if (dt < 1e-4) return; const h = Math.min(dt, .033), ax = (this.vel.x - b.va.x) / dt, az = (this.vel.z - b.va.z) / dt; b.va.copy(this.vel); b.v.x += (-ax * .5 - this.vel.x * .55 - b.p.x * 90 - b.v.x * 7) * h; b.v.z += (-az * .5 - this.vel.z * .55 - b.p.z * 90 - b.v.z * 7) * h; b.p.addScaledVector(b.v, h); if (b.p.length() > .06) b.p.setLength(.06); const s = Math.sin(this.yaw), c = Math.cos(this.yaw); this.u.uBal.value.set(b.p.x * c - b.p.z * s, 0, b.p.x * s + b.p.z * c);
  }
  _amostra(c, t, Q, R) { // t em segundos
    const f = Math.min(Math.max(t * D.meta.fps, 0), c.f - 1.0001), i = Math.floor(f), k = f - i, a = i * Q4, b = a + Q4, q = c.q; for (let j = 0; j < Q4; j++) Q[j] = q[a + j] + (q[b + j] - q[a + j]) * k; const r = c.r; for (let j = 0; j < 6; j++) R[j] = r[i * 6 + j] + (r[i * 6 + 6 + j] - r[i * 6 + j]) * k;
  }
  // inercialização: a pose antiga (com a velocidade que tinha) decai suavemente para dentro do novo clipe
  _guardar(d) { this.pend = true; this.w0 = 4.6 / Math.max(.2, d * 1.7); }
  set mist(v) { if (v >= 1 && this.X) { this.X.fill(0); this.Vx.fill(0); this.pend = false; this.mola.forEach(m => { m.on = false; }); this.pe.forEach(p => { p.nv = true; p.trava = null; p.o.set(0, 0, 0); }); } }
  _inercia(dt) {
    const { A, X, Vx, ant1: P, ant2: O } = this;
    if (this.pend) { this.pend = false; for (let b = 0; b < NB; b++) { const j = b * 4, k = b * 3; logq(P, j, A, j, X, k); logq(P, j, O, j, _t3, 0); for (let i = 0; i < 3; i++) Vx[k + i] = THREE.MathUtils.clamp(_t3[i] / this.dtA * .55, -7, 7); } const k = NB * 3; for (let i = 0; i < 3; i++) { X[k + i] = this.Hs[i] - this.H[i]; Vx[k + i] = THREE.MathUtils.clamp((this.Hs[i] - this.Ha1[i]) / this.dtA * .4, -1.2, 1.2); } this.vivo = 1.2; }
    if (this.vivo > 0) { this.vivo -= dt; const w = this.w0, e = Math.exp(-w * dt); for (let i = 0; i < X.length; i++) { const j = Vx[i] + w * X[i]; X[i] = e * (X[i] + j * dt); Vx[i] = e * (Vx[i] - j * w * dt); } for (let b = 0; b < NB; b++) expq(X, b * 3, A, b * 4); const k = NB * 3; for (let i = 0; i < 3; i++) this.H[i] += X[k + i]; }
    O.set(P); P.set(A); this.Ha1.set(this.Hs); this.Hs.set(this.H); if (dt > 1e-4) this.dtA = dt;
  }
  tocar(nome, { inicio = 0, fade = .14, vel = 1, aoEvento = null, aoFim = null, escLat = 1, escFr = 1, prende = false, ajuste = null, bola = null, corta = 0, segue = null } = {}) {
    const c = D.clips[nome]; this._guardar(fade); this.acao = { c, t: inicio, vel, aoEvento, aoFim, ev: false, y0: this.yaw, escLat, escFr, prende, ajuste, bola, corta, segue, sg: 0 }; this._amostra(c, inicio, this.B, this.H2); this.acao.r = [this.H2[3], this.H2[4], this.H2[5]]; this.acao.yr = this.H2[5]; return this;
  }
  parar(fade = .2) { if (this.acao) { this._guardar(fade); this.acao = null; } }
  livre() { return !this.acao; }
  /** locomoção: vF/vL = velocidade local para frente / para a esquerda */
  _loco(vF, vL, dt) {
    const C = D.clips, v = Math.hypot(vF, vL); let a, b, w = 0; const an = Math.atan2(Math.abs(vL), vF); const parado = this.base || (this.o.gk ? 'goleiro' : 'idle');
    let modo = v < .12 ? this.modo || 'f' : an < .95 ? 'f' : an > 2.3 ? 't' : vL > 0 ? 'e' : 'd';
    if (modo !== this.modo) { if (this.modo) this._guardar(.22); this.modo = modo; }
    let L; if (this.correr && modo === 'f') L = [parado, this.correr]; else if (modo === 'f') L = this.comBola ? [parado, 'conduz', 'trote', 'corrida', 'sprint'] : [parado, 'andar', 'trote', 'corrida', 'sprint']; else if (modo === 't') L = [parado, 'recuo']; else { const s = modo === 'e' ? 'E' : 'D'; L = this.o.gk ? [parado, 'goleiro' + s, 'lateral' + (s) + '_'] : [parado, (this.marcando ? 'cerca' : 'lateral') + s]; }
    L = L.map(n => C[n] || C[n.replace('_', '')]).map((c, i) => n2(c, L[i]));
    let i = 0; const sp = c => c.speed < .08 ? 0 : c.speed * this.esc; while (i < L.length - 2 && v > sp(L[i + 1])) i++; a = L[i]; b = L[i + 1]; w = Math.min(1, Math.max(0, (v - sp(a)) / (sp(b) - sp(a) || 1)));
    const ia = sp(a) === 0, fr = ia ? 1 / b.dur : (1 - w) / a.dur + w / b.dur, rate = v > sp(b) ? Math.min(v / sp(b), 1.5) : (ia ? .55 + .45 * w : 1); if (v > .05) this.fase = (this.fase + dt * fr * rate) % 1;
    this.passo = this.fase; this.tId = (this.tId || Math.random() * 9) + dt;
    const ta = ia ? this.tId % a.dur : ((this.fase + a.fase) % 1) * a.dur, tb = ((this.fase + b.fase) % 1) * b.dur; const A = this.A, B = this.B;
    this._amostra(a, ta, A, this.H2); const h = [this.H2[0], this.H2[1], this.H2[2]]; if (w > .001) { this._amostra(b, tb, B, this.H2); mistura(A, B, w, A); for (let k = 0; k < 3; k++) h[k] += (this.H2[k] - h[k]) * w; } this.H.set(h);
    function n2(c) { return c; }
  }
  atualizar(dt) {
    this.u.uT.value += dt; const s = Math.sin(this.yaw), c = Math.cos(this.yaw); let vF = this.vel.x * s + this.vel.z * c, vL = this.vel.x * c - this.vel.z * s;
    if (this.acao) {
      const a = this.acao; a.t += dt * a.vel; const fim = a.t >= a.c.dur || (a.corta && a.t > (a.c.ev || 0) + a.corta); this._amostra(a.c, Math.min(a.t, a.c.dur - 1e-3), this.A, this.H2); this.H.set(this.H2.subarray(0, 3));
      const dx = (this.H2[3] - a.r[0]) * a.escLat, dz = (this.H2[4] - a.r[1]) * a.escFr, cy = Math.cos(a.y0), sy = Math.sin(a.y0); this.pos.x += dx * cy + dz * sy; this.pos.z += -dx * sy + dz * cy; this.yaw += this.H2[5] - a.r[2]; a.r = [this.H2[3], this.H2[4], this.H2[5]]; let wx = 0, wz = 0; const w = a.ajuste; if (w && w.u < 1) { const u = Math.min(1, w.u + dt / w.T), k = u - w.u; w.u = u; wx = w.x * k; wz = w.z * k; this.pos.x += wx; this.pos.z += wz; this.yaw += (w.yaw || 0) * k; } if (a.segue && a.ev) { a.sg += dt; const k = Math.exp(-a.sg * 1.6) * dt; wx += a.segue.x * k; wz += a.segue.z * k; this.pos.x += a.segue.x * k; this.pos.z += a.segue.z * k; } if (dt > 0) this.vel.set((dx * cy + dz * sy + wx) / dt, 0, (-dx * sy + dz * cy + wz) / dt);
      if (a.bola && (a.c.foot === 'L' || a.c.foot === 'R')) { const f = (a.t - a.c.ev) / a.vel, A = this.alc; if (f < .12) { A.i = a.c.foot === 'L' ? 0 : 1; if (f <= 0) A.p.copy(a.bola.pos); A.w = f < 0 ? Math.exp(-(f * f) / .012) : 1 - f / .12; } }
      if (!a.ev && a.c.ev !== undefined && a.t >= a.c.ev) { a.ev = true; a.aoEvento && a.aoEvento(this); }
      if (fim && !a.prende && this.acao === a) { this._guardar(.24); this.acao = null; if (a.c.root) this.yaw = this.yaw; a.aoFim && a.aoFim(this); }
      vF = vL = 0; this.u.uMov.value += (.8 - this.u.uMov.value) * Math.min(1, dt * 6);
    } else if (this.fixo) { // galeria: um ciclo só, na velocidade natural do clipe
      const f = D.clips[this.fixo], v = f.speed < .08 ? 0 : f.speed * this.esc; this.fase = (this.fase + dt / f.dur) % 1; this.passo = (this.fase - f.fase + 1) % 1; this._amostra(f, this.fase * f.dur, this.A, this.H2); this.H.set(this.H2.subarray(0, 3)); this.yaw += dt * v / 15 * (f.dir[1] < 0 ? -1 : 1);
      this.vel.set((f.dir[1] * s + f.dir[0] * c) * v, 0, (f.dir[1] * c - f.dir[0] * s) * v); this.pos.addScaledVector(this.vel, dt); this.u.uMov.value += (Math.min(1, v / 6) - this.u.uMov.value) * Math.min(1, dt * 6);
    } else { this.pos.addScaledVector(this.vel, dt); this._loco(vF, vL, dt); this.u.uMov.value += (Math.min(1, Math.hypot(vF, vL) / 6) - this.u.uMov.value) * Math.min(1, dt * 6); }
    this._inercia(dt); this._rosto(dt); if (!this.acao || !this.acao.bola) this.alc.w = Math.max(0, this.alc.w - dt * 9);
    // inclinação nas curvas e na aceleração
    const aL = this.acao ? 0 : (this.yaw - (this.yawAnt ?? this.yaw)) / Math.max(dt, 1e-3), vv = Math.max(vF, 0); this.yawAnt = this.yaw; const lz = THREE.MathUtils.clamp(-aL * vv * .022, -.32, .32), ac = this.acao ? 0 : THREE.MathUtils.clamp((vF - (this.vFa ?? vF)) / Math.max(dt, 1e-3) * .018, -.18, .22); this.vFa = vF; this.lean += (lz - this.lean) * Math.min(1, dt * 5); this.leanF += (ac - this.leanF) * Math.min(1, dt * 4);
    this._aplicar(dt);
  }
  _aplicar(dt = 0) {
    const A = this.A, O = this.ossos; for (let i = 0, j = 0; i < NB; i++, j += 4) { const x = A[j], y = A[j + 1], z = A[j + 2], w = A[j + 3], l = 1 / Math.sqrt(x * x + y * y + z * z + w * w); O[i].quaternion.set(x * l, y * l, z * l, w * l); }
    this._vida(dt);
    O[0].position.set(this.H[0] * this.esc, this.H[1] * this.esc, this.H[2] * this.esc);
    let alvo = 0; if (this.olhar && !(this.acao && (this.acao.c.nome.startsWith('voo') || this.acao.c.nome.startsWith('queda') || this.acao.c.nome === 'levantar' || this.acao.c.nome.startsWith('cabec')))) { alvo = Math.atan2(this.olhar.x - this.pos.x, this.olhar.z - this.pos.z) - this.yaw; alvo = Math.atan2(Math.sin(alvo), Math.cos(alvo)); alvo = Math.abs(alvo) > 2.3 ? 0 : THREE.MathUtils.clamp(alvo, -1.15, 1.15); }
    this.giroCab += (alvo - this.giroCab) * Math.min(1, dt * 5); if (Math.abs(this.giroCab) > .01) { for (const [b, k] of [[5, .5], [4, .3], [3, .2]]) { _q.setFromAxisAngle(_p.set(0, 1, 0), this.giroCab * k); O[b].quaternion.premultiply(_q); } }
    this.grupo.position.copy(this.pos); this.grupo.rotation.set(this.leanF, this.yaw, this.lean, 'YXZ'); if ((this.lod < 2 || this.pesOn) && dt > 0) this._pes(dt);
  }
  // postura própria de cada atleta, respiração, tremor natural e atraso das extremidades (braços, mãos, cabeça)
  _vida(dt) {
    const O = this.ossos, r = this.rit, T = this.tv += dt, f = this.folego, J = D.J, n = (a, b) => Math.sin(T * a + b * 5) * .6 + Math.sin(T * a * 1.73 + b * 11) * .4, gx = (b, x, y, z) => { _e.set(x, y, z); O[b].quaternion.multiply(_q.setFromEuler(_e)); }; const res = Math.sin(T * (1.7 + f * 2.6)) * (.012 + .030 * f), gir = this.acao ? .4 : 1;
    gx(J.spine1, r.a * .035 * gir + n(.7, r.b) * .010, n(.5, r.c) * .014, r.b * .018 * gir + n(.6, r.a) * .010); gx(J.spine3, -res + n(.9, r.d) * .008, n(.62, r.a) * .012, 0); gx(J.neck, res * .5 + n(.8, r.c) * .014, n(.43, r.d) * .03, n(.37, r.b) * .02);
    if (!this.acao) { const ab = r.c * .07, co = r.d * .16; gx(J.armL, n(.8, 1) * .02, 0, ab); gx(J.armR, n(.8, 2) * .02, 0, -ab); O[J.foreL].quaternion.slerp(_id, co * .5 + n(1.1, 3) * .03); O[J.foreR].quaternion.slerp(_id, co * .5 - r.a * .06 + n(1.1, 4) * .03); }
    gx(J.fingAL, 0, 0, n(.9, 5) * .10); gx(J.fingAR, 0, 0, n(.9, 6) * .10);
    if (dt > 0) MOLAS.forEach(([nome, w, z], i) => { const b = O[J[nome]], m = this.mola[i]; if (!m.on || dt > .06) { m.q.copy(b.quaternion); m.v.set(0, 0, 0); m.on = true; return; } const ns = dt > .017 ? 2 : 1, h = dt / ns; for (let s = 0; s < ns; s++) { _q.copy(b.quaternion).multiply(_q2.copy(m.q).invert()); if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w); const l = Math.hypot(_q.x, _q.y, _q.z), a = l > 1e-6 ? 2 * Math.atan2(l, _q.w) / l : 2; m.v.x += (_q.x * a * w * w - 2 * z * w * m.v.x) * h; m.v.y += (_q.y * a * w * w - 2 * z * w * m.v.y) * h; m.v.z += (_q.z * a * w * w - 2 * z * w * m.v.z) * h; const v = m.v.length() * h; if (v > 1e-7) m.q.premultiply(_q.setFromAxisAngle(_p.copy(m.v).normalize(), v)).normalize(); } b.quaternion.copy(m.q); });
  }
  // pé de apoio travado no gramado com cinemática inversa (sem patinar)
  _pes(dt) {
    const O = this.ossos, J = D.J; this.grupo.updateMatrixWorld(true); const alto = this.v.joints[J.footL][1];
    ['L', 'R'].forEach((s, i) => {
      const P = this.pe[i], T = O[J['thigh' + s]], S = O[J['shin' + s]], F = O[J['foot' + s]], B = O[J['toe' + s]], c = _c.setFromMatrixPosition(F.matrixWorld), dedo = _d.setFromMatrixPosition(B.matrixWorld).y; const vx = (c.x - P.ant.x) / dt, vz = (c.z - P.ant.z) / dt, v = P.nv ? 9 : Math.hypot(vx, vz); P.ant.copy(c); P.nv = false; const baixo = c.y < alto + .030 && dedo < .055, vc = Math.hypot(this.vel.x, this.vel.z);
      if (P.trava) { _o.copy(P.trava).sub(c); _o.y = 0; if (!baixo || _o.length() > .15 || v > 1.5 + vc * .45) P.trava = null; else { P.o.x = _o.x; P.o.z = _o.z; } } else if (baixo && v < .55 + vc * .28 && P.o.length() < .1) { P.trava = P.lk || (P.lk = new THREE.Vector3()); P.trava.copy(c).add(P.o); }
      if (!P.trava) { const e = Math.exp(-dt * 11); P.o.x *= e; P.o.z *= e; } if (this.alc.w > .02 && this.alc.i === i && this.alc.p.y < .9) { const A = this.alc, s0 = Math.sin(this.yaw), c0 = Math.cos(this.yaw); P.trava = null; _o.set(A.p.x - s0 * .2 - c.x, Math.max(alto, A.p.y + .02) - c.y, A.p.z - c0 * .2 - c.z); const l = _o.length(); if (l < .95) { if (l > .5) _o.multiplyScalar(.5 / l); const k = Math.min(1, dt * 40) * A.w; P.o.x += (_o.x - P.o.x) * k; P.o.z += (_o.z - P.o.z) * k; P.o.y += (_o.y - P.o.y) * k; } }
      const chao = Math.max(alto - .012 - c.y, .012 - dedo, 0); P.o.y += (Math.min(chao, .14) - P.o.y) * Math.min(1, dt * 26) * (this.alc.i === i ? 1 - this.alc.w : 1); if (P.o.lengthSq() < 4e-6) return;
      const a = _a.setFromMatrixPosition(T.matrixWorld), b = _b.setFromMatrixPosition(S.matrixWorld), t = _t.copy(c).add(P.o), l1 = a.distanceTo(b), l2 = b.distanceTo(c), L = Math.min(a.distanceTo(t), (l1 + l2) * .9985), at = a.distanceTo(c); T.getWorldQuaternion(_qa); S.getWorldQuaternion(_qb); F.getWorldQuaternion(_qc);
      const ang = d => Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1)), eixo = _n.copy(b).sub(a).cross(_u.copy(c).sub(b)); if (eixo.lengthSq() < 1e-9) return; eixo.normalize(); const dif = ang(at) - ang(L); _qk.setFromAxisAngle(eixo, dif); const c2 = _u.copy(c).sub(b).applyQuaternion(_qk).add(b); _qh.setFromUnitVectors(_v.copy(c2).sub(a).normalize(), _w.copy(t).sub(a).normalize());
      const Tn = _qa.premultiply(_qh), Sn = _qb.premultiply(_qk).premultiply(_qh); T.parent.getWorldQuaternion(_q); T.quaternion.copy(_q.invert()).multiply(Tn); S.quaternion.copy(_q.copy(Tn).invert()).multiply(Sn); F.quaternion.copy(_q.copy(Sn).invert()).multiply(_qc);
    });
  }
  // piscar, abrir a boca com o cansaço, esforço nas ações e sorriso na festa
  _rosto(dt) {
    const v = Math.hypot(this.vel.x, this.vel.z), n = this.acao ? this.acao.c.nome : '', E = this.expr; this.folego += ((v > 5.5 ? 1 : v > 3 ? .55 : .12) - this.folego) * Math.min(1, dt * (v > 3 ? .16 : .05)); this.pisca -= dt; if (this.pisca < -.16) this.pisca = 1.4 + Math.random() * 3.6; const pk = this.pisca < 0 ? Math.sin(-this.pisca / .16 * Math.PI) : 0;
    const feliz = this.emo === 'feliz' || /^(festa|soco|joelhos|palmas|giro|aceno)/.test(n) || this.correr || /aviao|bracoalto|batepeito/.test(this.fixo || ''), triste = /^(reclamar)/.test(n), forca = /^(chute|voo|defesa|carrinho|cabec|cruza|voleio|queda|salto|lancam)/.test(n), res = .5 + .5 * Math.sin(this.tv * (1.7 + this.folego * 2.6));
    const al = [pk, feliz ? .38 + .25 * Math.sin(this.tv * 3) : forca ? .45 : triste ? .5 : this.folego * (.12 + .30 * res), feliz ? .8 : 0, forca ? .95 : triste ? .7 : v > 6 ? .45 : 0]; E[0] = pk; for (let i = 1; i < 4; i++) E[i] += (al[i] - E[i]) * Math.min(1, dt * 9); this.u.uExpr.value.set(E[0], E[1], E[2], E[3]);
    this.og[2] -= dt; if (this.og[2] < 0) { this.og[2] = .5 + Math.random() * 1.6; this.og[0] = (Math.random() - .5) * .016; this.og[1] = (Math.random() - .5) * .008; } const o = this.u.uOlhar.value; o.x += (this.og[0] - o.x) * Math.min(1, dt * 22); o.y += (this.og[1] - o.y) * Math.min(1, dt * 22);
  }
  osso(n, v = new THREE.Vector3()) { this.grupo.updateMatrixWorld(true); return v.setFromMatrixPosition(this.ossos[D.J[n]].matrixWorld); }
  frente(d = 1, v = new THREE.Vector3()) { return v.set(this.pos.x + Math.sin(this.yaw) * d, 0, this.pos.z + Math.cos(this.yaw) * d); }
  local(p, v = new THREE.Vector3()) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); return v.set(this.pos.x + p[0] * c + p[2] * s, p[1], this.pos.z - p[0] * s + p[2] * c); }
}
function mistura(a, b, w, o) { for (let j = 0; j < Q4; j += 4) { const d = a[j] * b[j] + a[j + 1] * b[j + 1] + a[j + 2] * b[j + 2] + a[j + 3] * b[j + 3], s = d < 0 ? -w : w, r = 1 - w; const x = a[j] * r + b[j] * s, y = a[j + 1] * r + b[j + 1] * s, z = a[j + 2] * r + b[j + 2] * s, q = a[j + 3] * r + b[j + 3] * s, l = 1 / Math.sqrt(x * x + y * y + z * z + q * q); o[j] = x * l; o[j + 1] = y * l; o[j + 2] = z * l; o[j + 3] = q * l; } }
