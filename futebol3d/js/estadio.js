// Arquibancadas, cobertura, torcida, placas de LED, bancos e céu.
import * as THREE from 'three';
function caminho(d, passo = 2) { // retângulo arredondado a 'd' metros da linha
  const hx = 52.5 + 6 + d, hz = 34 + 6 + d, r = 13 + d, pts = []; let s = 0; const cx = hx - r, cz = hz - r;
  const add = (x, z, nx, nz) => { if (pts.length) { const p = pts[pts.length - 1]; s += Math.hypot(x - p.x, z - p.z); } pts.push({ x, z, nx, nz, s }); };
  const NL = 40, NC = 14, NW = 20;
  const reta = (x0, z0, x1, z1, nx, nz, n) => { for (let i = 0; i < n; i++) add(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, nx, nz); };
  const arco = (x, z, a0) => { for (let i = 0; i < NC; i++) { const a = a0 + i / NC * Math.PI / 2; add(x + Math.cos(a) * r, z + Math.sin(a) * r, Math.cos(a), Math.sin(a)); } };
  reta(-cx, -hz, cx, -hz, 0, -1, NL); arco(cx, -cz, -Math.PI / 2); reta(hx, -cz, hx, cz, 1, 0, NW); arco(cx, cz, 0); reta(cx, hz, -cx, hz, 0, 1, NL); arco(-cx, cz, Math.PI / 2); reta(-hx, cz, -hx, -cz, -1, 0, NW); arco(-cx, -cz, Math.PI); add(-cx, -hz, 0, -1); return pts;
}
const FILAS = []; // d, y
for (let i = 0; i < 20; i++) FILAS.push([i * .8, 1.1 + i * .40]);
for (let i = 0; i < 22; i++) FILAS.push([18.5 + i * .78, 13.2 + i * .56]);
export function criarEstadio(alta) {
  const g = new THREE.Group(), luzes = { uNoite: { value: 0 } };
  const P = [], C = [], U = [], I = []; const cor = (r, g2, b) => [r, g2, b];
  const tira = (a, ya, b, yb, c, tipo) => { const base = P.length / 3; a.forEach((p, i) => { const q = b[i]; P.push(p.x, ya, p.z, q.x, yb, q.z); C.push(...c, ...c); U.push(p.s, tipo, p.s, tipo + .999); }); for (let i = 0; i < a.length - 1; i++) { const k = base + i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } };
  const conc = cor(.30, .31, .33);
  const cache = new Map(), cam = d => { const k = d.toFixed(2); if (!cache.has(k)) cache.set(k, caminho(d)); return cache.get(k); };
  tira(cam(-.1), 0, cam(-.1), 1.1, cor(.12, .14, .18), 0); // mureta
  FILAS.forEach(([d, y], i) => { const prox = FILAS[i + 1], ld = i === 19 ? 1.2 : .8; tira(cam(d - .01), y, cam(d + ld), y, conc, 0); if (prox && i !== 19) tira(cam(d + ld), y, cam(d + ld), prox[1], i < 20 ? cor(.42, .05, .06) : cor(.07, .11, .26), 1); });
  tira(cam(17.2), 9, cam(17.2), 11.6, cor(.05, .06, .08), 2); tira(cam(17.25), 11.6, cam(18.4), 11.7, conc, 0); tira(cam(18.3), 11.5, cam(18.3), 13.2, cor(.10, .12, .17), 0); // camarotes
  tira(cam(35.6), 25, cam(35.6), 36, cor(.10, .11, .13), 0); tira(cam(37), 0, cam(37), 37, cor(.16, .17, .2), 0);
  tira(cam(36.5), 35.2, cam(9.5), 31.5, cor(.13, .14, .16), 3); tira(cam(9.5), 31.5, cam(9.5), 32.7, cor(.85, .87, .9), 4); tira(cam(9.5), 32.7, cam(37), 37, cor(.5, .52, .55), 0); // cobertura
  tira(cam(-6), -.06, cam(0), -.06, cor(.09, .16, .055), 5);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setIndex(I); geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, side: THREE.DoubleSide, envMapIntensity: .8 });
  mat.onBeforeCompile = s => {
    s.uniforms.uNoite = luzes.uNoite; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vS; varying vec3 vPw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS=uv; vPw=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vS; varying vec3 vPw; uniform float uNoite;')
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        float tp=floor(vS.y+.0005), v=fract(vS.y+.0005), u=vS.x; float fu=fwidth(u);
        if(tp==1.){ float a=abs(fract(u/.52)-.5)*.52; float cad=smoothstep(.03,.05,.26-a)*step(v,.9); cad=mix(cad,.8,smoothstep(.1,.5,fu)); float esc=step(.93,fract(u/14.)); diffuseColor.rgb=mix(vec3(.05),diffuseColor.rgb,cad*(1.-esc))+esc*.22; }
        if(tp==0.&&vPw.y>1.2&&vPw.y<26.){ float esc=step(.93,fract(u/14.)); diffuseColor.rgb*=1.+esc*.8; }
        if(tp==3.){ float viga=step(.94,fract(u/7.)); diffuseColor.rgb*=.8+viga*1.2; }`)
      .replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
        if(tp==2.){ float j=step(.06,fract(u/4.))*step(.12,v)*step(v,.9); totalEmissiveRadiance+=vec3(1.,.82,.58)*j*mix(.35,.75,uNoite)*(.5+.5*fract(sin(floor(u/4.)*12.9)*437.5)); }
        if(tp==4.){ float l=step(.25,fract(u/2.6))*step(.2,v)*step(v,.8); totalEmissiveRadiance+=vec3(1.,.97,.9)*l*mix(.6,9.,uNoite); }`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat teto=(tp==3.)?.35:mix(1.,.42,smoothstep(8.,30.,length(max(abs(vPw.xz)-vec2(58.,40.),0.)))); if(tp!=4.) { reflectedLight.directDiffuse*=mix(teto,1.,uNoite*.4)*(vPw.y>32.6?1.:mix(.45,1.,step(vPw.y,1.2))); reflectedLight.indirectDiffuse*=teto; }');
  };
  const est = new THREE.Mesh(geo, mat); g.add(est);
  // --- placas de LED
  const pc = document.createElement('canvas'); pc.width = 4096; pc.height = 64; const x = pc.getContext('2d'); const T = [['VIDA REAL FC', '#0b1d4d', '#fff'], ['JOGUE LIMPO', '#c8102e', '#fff'], ['ARENA AURORA', '#0a7a3f', '#fff'], ['PAIXÃO PELA BOLA', '#f2b705', '#111'], ['SÉRIE A · B · C · D', '#101010', '#6fe3ff'], ['TORCIDA NOTA 10', '#5a1fa8', '#fff'], ['CRAQUE DO JOGO', '#e85d04', '#fff'], ['RESPEITO', '#e9eef2', '#0b1d4d']];
  T.forEach(([t, b, f], i) => { x.fillStyle = b; x.fillRect(i * 512, 0, 512, 64); x.fillStyle = f; x.font = '800 40px "Barlow Condensed",Arial,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, i * 512 + 256, 34); });
  const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace; pt.wrapS = THREE.RepeatWrapping; pt.anisotropy = 8;
  const pm = new THREE.MeshBasicMaterial({ map: pt, toneMapped: true }), pr = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: .7 });
  const placa = (w, X, Z, ry) => { const ge = new THREE.PlaneGeometry(w, .95); const uv = ge.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / 61); const m = new THREE.Mesh(ge, pm); m.position.set(X, .5, Z); m.rotation.y = ry; const c = new THREE.Mesh(new THREE.BoxGeometry(w, .96, .14), pr); c.position.set(X - Math.sin(ry) * .13, .48, Z - Math.cos(ry) * .13); c.rotation.y = ry; c.castShadow = true; g.add(m, c); };
  placa(104, 0, -38.4, 0); placa(40, -32, 38.6, Math.PI); placa(40, 32, 38.6, Math.PI); for (const s of [-1, 1]) { placa(28, s * 56.8, -21, -s * Math.PI / 2); placa(28, s * 56.8, 21, -s * Math.PI / 2); placa(13, s * 57.2, 0, -s * Math.PI / 2); }
  // --- bancos de reservas
  const vid = new THREE.MeshPhysicalMaterial({ color: 0xaad4ea, transparent: true, opacity: .22, roughness: .08, side: THREE.DoubleSide }), ban = new THREE.MeshStandardMaterial({ color: 0x7c1016, roughness: .6 });
  for (const s of [-1, 1]) { const t = new THREE.Group(); const ge = new THREE.CylinderGeometry(1.7, 1.7, 9, 20, 1, true, 0, Math.PI * .62).rotateZ(Math.PI / 2); const m = new THREE.Mesh(ge, vid); m.rotation.x = -.35; m.position.y = .35; t.add(m); const b = new THREE.Mesh(new THREE.BoxGeometry(8.6, .45, .5), ban); b.position.set(0, .3, .6); t.add(b); const e = new THREE.Mesh(new THREE.BoxGeometry(8.6, .7, .1), ban); e.position.set(0, .85, .88); t.add(e); t.position.set(s * 13, 0, 38.4); g.add(t); }
  return { grupo: g, uni: luzes, placas: pt, placaMat: pm };
}
export function criarTorcida(atlas, alta, corA, corB) {
  const L = []; let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; const passo = alta ? .56 : .95;
  FILAS.forEach(([d, y], i) => { const c = caminho(d + .45), tot = c[c.length - 1].s; let k = 0; for (let s = 0; s < tot; s += passo) { while (k < c.length - 2 && c[k + 1].s < s) k++; if (rnd() < .09 || (s / 14) % 1 > .92) continue; const a = c[k], b = c[k + 1], t = (s - a.s) / Math.max(b.s - a.s, 1e-4), X = a.x + (b.x - a.x) * t, Z = a.z + (b.z - a.z) * t; L.push([X, y, Z, Math.atan2(-a.nx, -a.nz), i]); } });
  const geo = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0); geo.index = q.index; geo.setAttribute('position', q.attributes.position); geo.setAttribute('uv', q.attributes.uv); geo.instanceCount = L.length;
  const A = new Float32Array(L.length * 4), B = new Float32Array(L.length * 4), cc = new THREE.Color();
  L.forEach((p, i) => { A.set([p[0] + (rnd() - .5) * .12, p[1] - .02, p[2], p[3]], i * 4); const lado = p[0] < 0 ? corA : corB, r = rnd(); if (r < .54) cc.set(lado).multiplyScalar(.6 + rnd() * .5); else if (r < .74) cc.set(0xf2f2f2); else if (r < .84) cc.set(0x16181d); else cc.setHSL(rnd(), .55, .4); B.set([cc.r, cc.g, cc.b, Math.floor(rnd() * 8) + rnd() * .98], i * 4); });
  geo.setAttribute('aP', new THREE.InstancedBufferAttribute(A, 4)); geo.setAttribute('aC', new THREE.InstancedBufferAttribute(B, 4));
  const u = { tA: { value: atlas }, uT: { value: 0 }, uFesta: { value: 0 }, uLuz: { value: new THREE.Color(1, 1, 1) }, uNoite: { value: 0 }, uFlash: { value: 0 } };
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: /* glsl */`
    attribute vec4 aP,aC; uniform float uT,uFesta; varying vec2 vU; varying vec3 vC; varying float vS,vR; 
    void main(){ float tp=floor(aC.a), r=fract(aC.a)/.98; vR=r; float f=step(r,uFesta*.95+.06); vU=vec2((tp+uv.x)/8., (uv.y+(1.-f))/2.);
      float c=cos(aP.w),s=sin(aP.w); vec3 p=position*vec3(.92,1.22,1.); p.x+=sin(uT*(1.+r)+r*40.)*.02*uv.y*(1.+f*3.); p.y+=abs(sin(uT*(5.+r*2.)+r*20.))*.22*f*uFesta;
      p=vec3(p.x*c,p.y,-p.x*s)+aP.xyz; vC=aC.rgb; vS=mix(1.,.5,smoothstep(3.,26.,aP.y)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, fragmentShader: /* glsl */`
    uniform sampler2D tA; uniform vec3 uLuz; uniform float uT,uNoite; varying vec2 vU; varying vec3 vC; varying float vS,vR;
    void main(){ vec4 t=texture2D(tA,vU); if(t.a<.5) discard; float mx=max(t.r,max(t.g,t.b)),mn=min(t.r,min(t.g,t.b)); float br=smoothstep(.22,.1,(mx-mn)/max(mx,.01))*smoothstep(.12,.3,mx);
      vec3 c=mix(t.rgb,t.rgb*vC*1.25,br); c*=uLuz*vS*(.8+.4*vR); float fl=step(.99985,fract(sin(floor(uT*9.)*.731+vR*913.7)*4375.54)); c+=fl*uNoite*vec3(5.);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); m.frustumCulled = false; return { malha: m, uni: u, total: L.length };
}
export function criarCeu(tex) {
  tex.colorSpace = THREE.SRGBColorSpace; const u = { tC: { value: tex }, uNoite: { value: 0 } };
  const m = new THREE.Mesh(new THREE.SphereGeometry(600, 48, 24), new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: /* glsl */`
    uniform sampler2D tC; uniform float uNoite; varying vec3 vD;
    void main(){ vec3 d=normalize(vD); vec2 q=vec2(atan(d.z,d.x)/6.2831853+.5, acos(clamp(d.y,-1.,1.))/3.14159265); vec3 c=texture2D(tC,vec2(q.x,1.-min(q.y/.5339,.96))).rgb; c=c*1.25+pow(c,vec3(6.))*2.;
      vec3 n=mix(vec3(.018,.026,.055),vec3(.004,.007,.02),clamp(d.y*1.6,0.,1.))+dot(c,vec3(.33))*vec3(.012,.014,.02); float e=fract(sin(dot(floor(d*260.),vec3(12.9,78.2,37.7)))*43758.5); n+=step(.9985,e)*smoothstep(.2,.6,d.y)*.35;
      gl_FragColor=vec4(mix(c,n,uNoite),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); m.frustumCulled = false; m.renderOrder = -10; return { malha: m, uni: u };
}
