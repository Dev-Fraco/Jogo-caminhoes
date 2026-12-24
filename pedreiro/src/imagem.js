// Acabamento da imagem: suavização de bordas, sombra de contato, névoa com luz do sol, raios, brilho e cor
import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
const VS = `varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }`;
const Z = `uniform sampler2D dep; uniform mat4 pi; uniform vec2 nf;
float lin(float d){ return nf.x*nf.y/(nf.y-d*(nf.y-nf.x)); }
vec3 pos(vec2 u){ float d=texture2D(dep,u).x; vec4 p=pi*vec4(u*2.-1.,d*2.-1.,1.); return p.xyz/p.w; }`;
const passe = (frag, uni, def = {}) => new T.ShaderMaterial({ vertexShader: VS, fragmentShader: 'precision highp float; varying vec2 v;\n' + frag, uniforms: uni, defines: def, depthTest: false, depthWrite: false, toneMapped: false });
const alvo = (o = {}) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: false, ...o });
export class Imagem {
  constructor(r, cena, cam, q) {
    Object.assign(this, { r, cena, cam, q }); this.fsq = new FullScreenQuad(); const U = v => ({ value: v });
    this.rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: Math.min(4, r.capabilities.maxSamples || 4), depthTexture: new T.DepthTexture(4, 4, T.UnsignedIntType) });
    this.b = q.niveis ? Array.from({ length: q.niveis }, () => alvo()) : []; this.b2 = this.b.map(() => alvo()); this.ao = alvo({ type: T.UnsignedByteType }); this.aob = alvo({ type: T.UnsignedByteType }); this.raio = alvo(); this.raio2 = alvo(); this.ldr = alvo({ type: T.UnsignedByteType }); this.ldr2 = alvo({ type: T.UnsignedByteType });
    const base = this.base = { dep: U(this.rt.depthTexture), pi: U(cam.projectionMatrixInverse), nf: U(new T.Vector2(cam.near, cam.far)) };
    // sombra de contato: o quanto cada ponto está encoberto pelos vizinhos
    this.mAO = passe(Z + `uniform vec2 px; uniform float ky;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ float d0=texture2D(dep,v).x; if(d0>=1.){ gl_FragColor=vec4(1.); return; } vec3 p=pos(v); float z=-p.z; if(z<1.1||z>90.){ gl_FragColor=vec4(1.); return; }
 vec3 a=pos(v+vec2(px.x,0.))-p,a2=p-pos(v-vec2(px.x,0.)),b=pos(v+vec2(0.,px.y))-p,b2=p-pos(v-vec2(0.,px.y)); vec3 n=normalize(cross(abs(a.z)<abs(a2.z)?a:a2,abs(b.z)<abs(b2.z)?b:b2));
 float R=mix(.55,2.2,smoothstep(3.,40.,z)),f=ign(gl_FragCoord.xy)*6.2832,s=0.; vec2 e=vec2(px.x/px.y,1.)*clamp(R*ky/z,.004,.16);
 for(int i=0;i<NA;i++){ float t=(float(i)+.5)/float(NA),g=f+float(i)*2.39996; vec3 q=pos(v+vec2(cos(g),sin(g))*e*t)-p; float l=dot(q,q); s+=max(0.,dot(q,n)-.02*z*.12-.012)/(l+.03)*sqrt(l)*(1.-smoothstep(R*R*.5,R*R*1.6,l)); }
 float o=clamp(1.-s/float(NA)*1.9,0.,1.); gl_FragColor=vec4(mix(o,1.,smoothstep(55.,90.,z)),clamp(z/90.,0.,1.),0.,1.); }`, { ...base, px: U(new T.Vector2()), ky: U(1) }, { NA: q.ao || 8 });
    this.mBl = passe(`uniform sampler2D t; uniform vec2 d; void main(){ vec2 c=texture2D(t,v).xy; float s=c.x*1.2,w=1.2; for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 q=texture2D(t,v+d*float(i)).xy; float k=exp(-abs(q.y-c.y)*90./(.06+c.y*3.))*(1.-abs(float(i))*.16); s+=q.x*k; w+=k; } gl_FragColor=vec4(s/w,c.y,0.,1.); }`, { t: U(null), d: U(new T.Vector2()) });
    // brilho
    this.mD = passe(`uniform sampler2D t; uniform vec2 px; uniform float lim; vec3 s(vec2 o){ vec3 c=min(texture2D(t,v+o*px).rgb,vec3(24.)); if(lim>0.){ float l=max(c.r,max(c.g,c.b)); c*=max(0.,l-lim)/max(l,1e-4); c/=1.+l*.12; } return c; } void main(){ vec3 c=s(vec2(0.))*4.; c+=s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)); c+=(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.5; gl_FragColor=vec4(c/10.,1.); }`, { t: U(null), px: U(new T.Vector2()), lim: U(1) });
    this.mUp = passe(`uniform sampler2D t,a; uniform vec2 px; void main(){ vec3 c=texture2D(t,v).rgb*4.; for(int i=-1;i<=1;i++) for(int k=-1;k<=1;k++){ if(i==0&&k==0) continue; c+=texture2D(t,v+vec2(i,k)*px).rgb*(i==0||k==0?2.:1.); } gl_FragColor=vec4(c/16.*.85+texture2D(a,v).rgb,1.); }`, { t: U(null), a: U(null), px: U(new T.Vector2()) });
    // raios de sol entre os prédios e as árvores
    this.sp = U(new T.Vector3()); this.cs = U(new T.Color()); this.mR0 = passe(`uniform sampler2D dep,t; uniform vec3 sp; uniform float asp; void main(){ float c=step(1.,texture2D(dep,v).x); vec2 d=(v-sp.xy)*vec2(asp,1.); gl_FragColor=vec4(c*min(texture2D(t,v).rgb,vec3(3.))*exp(-dot(d,d)*7.),1.); }`, { dep: base.dep, t: U(this.rt.texture), sp: this.sp, asp: U(1) });
    this.mR = passe(`uniform sampler2D t; uniform vec3 sp; uniform float k; void main(){ vec2 d=(sp.xy-v)*k/12.; vec3 c=vec3(0.); vec2 u=v; for(int i=0;i<12;i++){ c+=texture2D(t,u).rgb*(1.-float(i)*.045); u+=d; } gl_FragColor=vec4(c/9.,1.); }`, { t: U(null), sp: this.sp, k: U(.3) });
    // junta tudo e revela a foto
    this.f = { t: U(this.rt.texture), tao: U(this.ao.texture), tb: U(null), tr: U(this.raio.texture), inv: U(cam.matrixWorld), sol: U(new T.Vector3(0, 1, 0)), cn: U(new T.Color()), cs: this.cs, dens: U(.001), cy: U(0), expo: U(1), kr: U(0), dia: U(1), tt: U(0), wh: U(new T.Vector2()), chuva: U(0) };
    this.mF = passe(Z + `uniform sampler2D t,tao,tb,tr; uniform mat4 inv; uniform vec3 sol,cn,cs; uniform float dens,cy,expo,kr,dia,tt,chuva; uniform vec2 wh;
vec3 aces(vec3 c){ c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
void main(){ vec3 c=min(texture2D(t,v).rgb,vec3(40.)); float d=texture2D(dep,v).x;
#ifdef AO
 float o=texture2D(tao,v).x; float l0=dot(c,vec3(.25,.6,.15)); o=mix(o,1.,clamp(l0*.22,0.,.45)); c*=mix(vec3(o),vec3(1.),(1.-o)*vec3(.16,.08,.05));
#endif
 if(d<1.){ vec4 q=pi*vec4(v*2.-1.,d*2.-1.,1.); vec3 p=q.xyz/q.w; float z=length(p); vec3 w=mat3(inv)*(p/z); float h=max(w.y*z,-60.); float m=max(dot(w,sol),0.);
  float bx=exp(-max(cy+h*.5,0.)*.004); float k=1.-exp(-pow(z*dens,1.35)*bx); vec3 fc=cn+cs*(pow(m,6.)*.34+pow(m,40.)*.35); c=mix(c,fc,clamp(k,0.,.96)); }
 c+=texture2D(tr,v).rgb*kr;
#ifdef BR
 c+=texture2D(tb,v).rgb*BR;
#endif
 c=aces(c*expo*1.62); float l=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(l),c,1.03); c=mix(c,c*c*(3.-2.*c),.2); c+=mix(vec3(-.004,.002,.014),vec3(.014,.004,-.014),smoothstep(.1,.75,l))*dia;
 vec2 e=(v-.5)*vec2(1.,.86); c*=1.-dot(e,e)*.36; c=max(c,0.); c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
 c+=(fract(sin(dot(gl_FragCoord.xy+fract(tt)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)/200.; gl_FragColor=vec4(c,1.); }`, { ...base, ...this.f }, { ...(q.ao ? { AO: 1 } : {}), ...(q.niveis ? { BR: '.16' } : {}) });
    this.smaa = q.smaa ? new SMAAPass() : null; if (this.smaa) { this.smaa.renderToScreen = false; this.smaa.clear = false; }
    // suavização rápida para aparelhos simples
    this.mX = passe(`uniform sampler2D t; uniform vec2 px; float L(vec3 c){ return dot(c,vec3(.299,.587,.114)); } void main(){ vec3 m=texture2D(t,v).rgb; float a=L(texture2D(t,v+vec2(-1.,-1.)*px).rgb),b=L(texture2D(t,v+vec2(1.,-1.)*px).rgb),c=L(texture2D(t,v+vec2(-1.,1.)*px).rgb),d=L(texture2D(t,v+px).rgb),l=L(m),mi=min(l,min(min(a,b),min(c,d))),ma=max(l,max(max(a,b),max(c,d))); if(ma-mi<max(.035,ma*.09)){ gl_FragColor=vec4(m,1.); return; } vec2 q=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03125,.0078); q=clamp(q/(min(abs(q.x),abs(q.y))+r),-8.,8.)*px; vec3 A=.5*(texture2D(t,v+q*(1./3.-.5)).rgb+texture2D(t,v+q*(2./3.-.5)).rgb),B=A*.5+.25*(texture2D(t,v-q*.5).rgb+texture2D(t,v+q*.5).rgb); float lb=L(B); gl_FragColor=vec4(lb<mi||lb>ma?A:B,1.); }`, { t: U(null), px: U(new T.Vector2()) });
    this.mN = passe(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 m=texture2D(t,v).rgb,a=texture2D(t,v+vec2(px.x,0.)).rgb,b=texture2D(t,v-vec2(px.x,0.)).rgb,c=texture2D(t,v+vec2(0.,px.y)).rgb,d=texture2D(t,v-vec2(0.,px.y)).rgb; vec3 mi=min(m,min(min(a,b),min(c,d))),ma=max(m,max(max(a,b),max(c,d))),k=sqrt(clamp(min(mi,1.-ma)/max(ma,1e-3),0.,1.))*-.11; gl_FragColor=vec4(clamp((m+(a+b+c+d)*k)/(1.+4.*k),0.,1.),1.); }`, { t: U(null), px: U(new T.Vector2()) });
  }
  tam(w, h) {
    w = Math.max(2, Math.floor(w)); h = Math.max(2, Math.floor(h)); if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.rt.setSize(w, h); this.ldr.setSize(w, h); this.ldr2.setSize(w, h); this.smaa?.setSize(w, h); const a = w >> 1, b = h >> 1; if (this.q.ao) { this.ao.setSize(a, b); this.aob.setSize(a, b); }
    this.b.forEach((t, i) => { const x = Math.max(2, w >> (i + 1)), y = Math.max(2, h >> (i + 1)); t.setSize(x, y); this.b2[i].setSize(x, y); }); this.raio.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); this.raio2.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2)); this.f.wh.value.set(w, h);
  }
  p(m, a) { this.r.setRenderTarget(a); this.fsq.material = m; this.fsq.render(this.r); }
  render(dt, ceu) {
    const { r, cam, cena, f, w, h } = this; const ac = r.autoClear; r.setRenderTarget(this.rt); r.clear(); r.render(cena, cam); r.autoClear = false; const px = (m, t) => m.uniforms.px.value.set(1 / t.width, 1 / t.height);
    this.base.nf.value.set(cam.near, cam.far); f.tt.value += dt; const S = ceu.u.sol.value; f.sol.value.copy(S); f.cn.value.copy(ceu.cNevoa); this.cs.value.copy(ceu.cSol); f.dens.value = ceu.dens; f.expo.value = ceu.expo; f.dia.value = 1 - ceu.noite; f.cy.value = 0; f.chuva.value = ceu.chuva;
    if (this.q.ao) { px(this.mAO, this.ao); this.mAO.uniforms.ky.value = cam.projectionMatrix.elements[5] * .5; this.p(this.mAO, this.ao); const u = this.mBl.uniforms; u.t.value = this.ao.texture; u.d.value.set(1 / this.ao.width, 0); this.p(this.mBl, this.aob); u.t.value = this.aob.texture; u.d.value.set(0, 1 / this.ao.height); this.p(this.mBl, this.ao); }
    const n = this.b.length; if (n) { const u = this.mD.uniforms; let t = this.rt; for (let i = 0; i < n; i++) { u.t.value = t.texture; px(this.mD, t); u.lim.value = i ? 0 : 1.05; this.p(this.mD, this.b[i]); t = this.b[i]; } const q = this.mUp.uniforms; for (let i = n - 2; i >= 0; i--) { q.t.value = t.texture; q.a.value = this.b[i].texture; px(this.mUp, t); this.p(this.mUp, this.b2[i]); t = this.b2[i]; } f.tb.value = t.texture; }
    V.copy(S).multiplyScalar(1000).add(V1.setFromMatrixPosition(cam.matrixWorld)).project(cam); cam.getWorldDirection(V1); const fr = V1.dot(S), k = Math.max(0, fr - .25) / .75 * (1 - ceu.noite) * (1 - ceu.nub * .8) * Math.min(1, Math.max(0, S.y * 9 + .3)) * Math.max(0, 1 - Math.max(0, Math.max(Math.abs(V.x), Math.abs(V.y)) - 1) * 1.4); f.kr.value = 0;
    if (this.q.raios && k > .01) { f.kr.value = k * .55; this.sp.value.set(V.x * .5 + .5, V.y * .5 + .5, 0); this.mR0.uniforms.asp.value = w / h; this.p(this.mR0, this.raio); const u = this.mR.uniforms; u.t.value = this.raio.texture; u.k.value = .75; this.p(this.mR, this.raio2); u.t.value = this.raio2.texture; u.k.value = .75 / 11; this.p(this.mR, this.raio); }
    this.p(this.mF, this.ldr); if (this.smaa) { this.smaa.render(r, this.ldr2, this.ldr); this.mN.uniforms.t.value = this.ldr2.texture; px(this.mN, this.ldr2); this.p(this.mN, null); } else { this.mX.uniforms.t.value = this.ldr.texture; px(this.mX, this.ldr); this.p(this.mX, null); }
    r.autoClear = ac;
  }
}
const V = new T.Vector3(), V1 = new T.Vector3();
