// O que ajuda a ler o jogo: campo de visão de quem tem a bola, linha de passe, ponto de encontro, linha de impedimento, cartões e bandeiras.
import * as THREE from 'three';
import { VISAO } from './tatica.js';
const V3 = THREE.Vector3, base = { transparent: true, depthWrite: false, toneMapped: false };
export class Visao {
  constructor(cena, juiz, aux) {
    this.on = true; this.g = new THREE.Group(); cena.add(this.g);
    // cone: foco nítido no meio, periferia mais apagada
    const RA = 17; this.cone = new THREE.Mesh(new THREE.CircleGeometry(RA, 72, Math.PI / 2 - VISAO.periferia, VISAO.periferia * 2).rotateX(Math.PI / 2).rotateY(0), new THREE.ShaderMaterial({ ...base, side: THREE.DoubleSide, uniforms: { uA: { value: 0 }, uC: { value: new THREE.Color(0xfff1b0) } }, vertexShader: 'varying vec2 p; void main(){ p=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `varying vec2 p; uniform float uA; uniform vec3 uC; void main(){ float r=length(p)/${RA.toFixed(1)}, a=abs(atan(p.x,p.y)); float f=mix(.30,1.,1.-smoothstep(${(VISAO.foco - .05).toFixed(2)},${(VISAO.foco + .05).toFixed(2)},a)); gl_FragColor=vec4(uC,uA*f*(1.-r)*smoothstep(.02,.07,r)); }` })); this.cone.renderOrder = 2;
    // faixa do passe com setas que correm para o alvo
    const u = this.uf = { uT: { value: 0 }, uL: { value: 1 }, uA: { value: 0 }, uC: { value: new THREE.Color(0xffffff) } }; this.faixa = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ ...base, side: THREE.DoubleSide, uniforms: u, vertexShader: 'varying vec2 v; void main(){ v=vec2(position.x+.5,position.z+.5); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; uniform float uT,uL,uA; uniform vec3 uC; void main(){ float s=fract(v.y*uL*.5-uT*1.6-abs(v.x-.5)*.55); gl_FragColor=vec4(uC,uA*(.25+.75*smoothstep(.45,.55,s))*smoothstep(0.,.08,v.y)*smoothstep(0.,.06,1.-v.y)*smoothstep(0.,.2,min(v.x,1.-v.x))); }' })); this.faixa.renderOrder = 2;
    this.anel = new THREE.Mesh(new THREE.RingGeometry(.52, .66, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...base, color: 0xffd23f, opacity: 0 })); this.anel.renderOrder = 2; this.g.add(this.cone, this.faixa, this.anel);
    this.lin = new THREE.Mesh(new THREE.PlaneGeometry(.16, 68).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ ...base, color: 0xff3b30, opacity: 0 })); this.lin.position.y = .02; this.lin.renderOrder = 2; cena.add(this.lin); this.tl = 0;
    this.cartao = new THREE.Mesh(new THREE.BoxGeometry(.085, .12, .004), new THREE.MeshStandardMaterial({ color: 0xffd800, roughness: .6 })); this.cartao.visible = false; juiz.ossos[this.mao(juiz)].add(this.cartao); this.cartao.position.set(-.04, -.05, .0); this.juiz = juiz;
    this.band = aux.map(a => { const g = new THREE.Group(), h = new THREE.Mesh(new THREE.CylinderGeometry(.009, .009, .5, 6), new THREE.MeshStandardMaterial({ color: 0x222222 })), p = new THREE.Mesh(new THREE.PlaneGeometry(.32, .26), new THREE.MeshStandardMaterial({ color: 0xff7a00, side: THREE.DoubleSide, roughness: .8 })); h.position.y = .2; p.position.set(.165, .31, 0); g.add(h, p); g.traverse(m => { m.castShadow = true; }); cena.add(g); return { a, g }; });
  }
  mao(j) { return j.ossos.findIndex(b => b.name === 'fingBR'); }
  impedimento(x) { this.lin.position.x = x; this.tl = 4; }
  passo(dt, P, jogo) {
    const b = P.b, j = b.dono || (b.presa && b.presa.tipo === 'rota' ? b.presa.j : null), k = Math.min(1, dt * 7), liga = this.on && jogo; this.g.visible = liga; const uc = this.cone.material.uniforms.uA; uc.value += ((j && P.fase === 'jogo' ? .34 : 0) - uc.value) * k; if (j) { this.cone.position.set(j.pos.x, .025, j.pos.z); this.cone.rotation.y = j.yaw + j.giroCab; }
    const p = P.passe && !j && P.fase === 'jogo' ? P.passe : null, u = this.uf; u.uT.value += dt; u.uA.value += ((p ? .75 : 0) - u.uA.value) * k; if (p) { const a = b.pos, z = p.alvo, dx = z.x - a.x, dz = z.z - a.z, L = Math.max(.1, Math.hypot(dx, dz)); this.faixa.position.set((a.x + z.x) / 2, .028, (a.z + z.z) / 2); this.faixa.rotation.y = Math.atan2(dx, dz); this.faixa.scale.set(.55, 1, L); u.uL.value = L; u.uC.value.set(p.modo === 'espaco' ? 0x7fe3ff : p.modo === 'pe' ? 0xffffff : 0xffd23f); this.anel.position.set(z.x, .03, z.z); const s = 1.25 + Math.sin(u.uT.value * 7) * .15; this.anel.scale.set(s, 1, s); } this.anel.material.opacity = u.uA.value;
    this.tl = Math.max(0, this.tl - dt); this.lin.material.opacity = jogo ? Math.min(.85, this.tl) : 0; this.lin.visible = this.tl > 0;
    const C = P.cartao; this.cartao.visible = !!(jogo && C && P.tempo < C.ate); if (this.cartao.visible) this.cartao.material.color.set(C.cor === 'vermelho' ? 0xe01020 : 0xffd800);
    for (const { a, g } of this.band) { g.visible = a.grupo.visible; if (g.visible) { a.osso('fingBR', g.position); const cima = a.acao && a.acao.c.nome === 'arbcartao' && a.acao.t > .4; g.rotation.set(0, a.yaw, 0); g.rotation.x = cima ? 0 : Math.PI * .86; } }
  }
}
