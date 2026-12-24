import * as T from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { M, vento, molhado, solVista, solCor } from './materiais.js';
import { suave, lerp, clamp } from './util.js';
const V = `varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`;
const F = `precision highp float; varying vec3 d; uniform vec3 sol; uniform float t,nub,noite; uniform float env;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*n(p); p=p*2.03+vec2(17.,9.); a*=.5; } return s; }
void main(){ vec3 r=normalize(d); float y=max(r.y,0.),e=sol.y,dia=smoothstep(-.12,.22,e),tarde=smoothstep(-.18,.02,e)*(1.-smoothstep(.05,.42,e)); float m=max(dot(r,sol),0.);
 vec3 zen=mix(vec3(.006,.010,.026),vec3(.10,.25,.60),dia),hor=mix(vec3(.022,.028,.05),vec3(.52,.68,.86),dia); hor=mix(hor,vec3(.95,.46,.20),tarde*(.35+.65*pow(m,3.)));
 vec3 c=mix(hor,zen,pow(y,.48)); c+=vec3(1.,.72,.42)*pow(m,8.)*.22*(dia+tarde); 
 float g=mix(1.,.42,nub*smoothstep(.55,1.,nub)); c=mix(c,vec3(dot(c,vec3(.33))),smoothstep(.6,1.,nub)*.75)*g;
 if(r.y>.015){ vec2 p=r.xz/(r.y+.12)*1.15+t*.004; float q=fbm(p),k=smoothstep(.62-nub*.42,.86-nub*.28,q); float s=fbm(p+sol.xz*.12)-q; vec3 cl=mix(vec3(.03,.035,.05),vec3(1.05,1.03,1.),dia); cl=mix(cl,vec3(1.1,.62,.42),tarde*.75); cl*=clamp(.86-s*1.6-q*.25*nub,.3,1.2)*g; c=mix(c,cl,k*smoothstep(.015,.16,r.y)*.93); 
  float es=step(.9975,h(floor(r.xz/(r.y+.3)*190.)))*(1.-k)*noite; c+=es*vec3(.8); }
 if(env<.5) c+=vec3(1.,.9,.7)*smoothstep(.99955,.9998,dot(r,sol))*14.*(1.-smoothstep(.7,1.,nub));
 if(env>.5) c=mix(c,vec3(dot(c,vec3(.3,.5,.2)))*vec3(1.04,1.,.95),.62);
 if(r.y<0.) c=mix(c,vec3(.24,.21,.17)*(dia*.9+.03),smoothstep(0.,-.12,r.y)*env);
 gl_FragColor=vec4(c,1.); 
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export class Ceu {
  constructor(cena, r, q) {
    this.r = r; this.cena = cena; this.hora = 8; this.dia = 1; this.nub = .35; this.chuva = 0; this.alvo = .35; this.pr = new T.PMREMGenerator(r); this.proxEnv = 0;
    this.u = { sol: { value: new T.Vector3(0, 1, 0) }, t: { value: 0 }, nub: { value: .35 }, noite: { value: 0 }, env: { value: 0 } };
    const mat = new T.ShaderMaterial({ vertexShader: V, fragmentShader: F, uniforms: this.u, side: T.BackSide, depthWrite: false }); this.dome = new T.Mesh(new T.SphereGeometry(10, 48, 24), mat); this.dome.frustumCulled = false; this.dome.renderOrder = -10; cena.add(this.dome);
    this.ce = new T.Scene(); const u2 = { ...this.u, env: { value: 1 } }; this.ce.add(new T.Mesh(this.dome.geometry, new T.ShaderMaterial({ vertexShader: V, fragmentShader: F, uniforms: u2, side: T.BackSide, toneMapped: false })));
    this.sol = new SunLight(0xffffff, 3); this.cNevoa = new T.Color(); this.cSol = new T.Color(); this.dens = .001; this.expo = 1; const s = this.sol.shadow; this.sol.castShadow = q.sombra > 0; s.mapSize.setScalar(q.sombra || 512); this.spula = q.sp; s.needsUpdate = true; s.camera.near = 1; s.camera.far = q.raio; s.bias = -.0002; s.normalBias = .03; s.radius = 1.6; cena.add(this.sol);
    this.amb = new T.HemisphereLight(0xffffff, 0x776655, .0); cena.add(this.amb);
    this.postes = [0, 1, 2, 3].map(() => { const l = new T.PointLight(0xffd29a, 0, 24, 1.6); cena.add(l); return l; });
    const n = 1400, a = new Float32Array(n * 6); for (let i = 0; i < n; i++) { const x = (Math.random() - .5) * 34, y = Math.random() * 16, z = (Math.random() - .5) * 34; a.set([x, y, z, x + .03, y + .55, z], i * 6); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(a, 3)); this.gotas = new T.LineSegments(g, new T.LineBasicMaterial({ color: 0xb8c8d4, transparent: true, opacity: .32, fog: false })); this.gotas.frustumCulled = false; this.gotas.visible = false; cena.add(this.gotas);
  }
  passo(dt, pos, lampadas, vel = 1) {
    this.hora += dt * vel / 60; if (this.hora >= 24) { this.hora -= 24; this.dia++; this.novoDia?.(); }
    if (!this.trocaEm || (this.trocaEm -= dt) < 0) { this.trocaEm = 90 + Math.random() * 160; const q = Math.random(); this.alvo = q < .1 ? 1 : q < .4 ? .6 : .28; }
    this.nub += clamp(this.alvo - this.nub, -dt * .02, dt * .02); this.chuva = suave(.86, .98, this.nub); this.u.nub.value = this.nub; this.u.t.value += dt;
    const a = (this.hora - 6) / 12 * Math.PI, s = this.u.sol.value.set(Math.cos(a) * .95, Math.sin(a) * .86, .5 - .1 * Math.sin(a)).normalize(), e = s.y, dia = suave(-.08, .2, e), noite = this.noite = 1 - suave(-.1, .1, e); this.u.noite.value = noite;
    const tarde = 1 - suave(.05, .45, e), nv = 1 - .82 * suave(.6, 1, this.nub);
    const L = this.sol; if (e > -.03) { L.intensity = 4.9 * suave(-.03, .16, e) * nv; L.color.setRGB(1, lerp(.95, .56, tarde), lerp(.86, .28, tarde)); } else { L.intensity = .1 * noite; L.color.setRGB(.55, .68, 1); }
    const dir = e > -.03 ? s : V0.set(-.4, .8, .3).normalize(); L.position.copy(dir); if (this.spula) { L.shadow.autoUpdate = false; if ((this.nq = (this.nq || 0) + 1) % this.spula === 0) L.shadow.needsUpdate = true; } vento.value += dt * (.6 + this.nub * .8);
    const f = this.cNevoa; f.setRGB(lerp(.02, .50, dia), lerp(.026, .64, dia), lerp(.045, .80, dia)); if (tarde > 0 && dia > 0) f.lerp(V1.setRGB(.86, .58, .42), tarde * dia * .5); f.multiplyScalar(lerp(1, .62, this.chuva)); this.dens = lerp(.00115, .0042, this.chuva); this.cSol.copy(L.color).multiplyScalar(e > -.03 ? L.intensity * .3 : 0);
    if ((this.proxEnv -= dt) <= 0) { this.proxEnv = 12; const o = this.rt; this.rt = this.pr.fromScene(this.ce, 0, .1, 100); this.cena.environment = this.rt.texture; o?.dispose(); }
    this.cena.environmentIntensity = lerp(2.8, .95, dia); this.expo = lerp(1.5, 1.05, dia);
    molhado.value = this.chuva; solCor.value.copy(L.color).multiplyScalar(e > -.03 ? L.intensity : 0); M.luz.emissiveIntensity = noite * 5; M.fachada.emissiveIntensity = noite * .9; M.placa.emissiveIntensity = noite * .55; M.asfalto.roughness = lerp(.95, .28, this.chuva); M.calcada.roughness = lerp(.92, .45, this.chuva);
    this.dome.position.copy(pos);
    if (noite > .05) { const v = []; for (const l of lampadas) { const d = (l[0] - pos.x) ** 2 + (l[2] - pos.z) ** 2; if (d < 2500) v.push([d, l]); } v.sort((a, b) => a[0] - b[0]); this.postes.forEach((p, i) => { const l = v[i]; p.intensity = l ? 55 * noite : 0; if (l) p.position.set(l[1][0], l[1][1] - .4, l[1][2]); }); } else for (const p of this.postes) p.intensity = 0;
    this.gotas.visible = this.chuva > .1; if (this.gotas.visible) { this.gotas.position.set(pos.x, pos.y - 5 - (this.u.t.value * 17) % 8, pos.z); this.gotas.material.opacity = .32 * this.chuva; }
  }
}
const V0 = new T.Vector3(), V1 = new T.Color();
