/**
 * Modo VR (WebXR), pensado para o Meta Quest 3. Laço próprio, sem o gerenciador do three.js: ele fixa os planos de corte por quadro,
 * e aqui cada camada do universo tem os seus. A cena é composta uma vez e desenhada para cada olho.
 * Dentro da nave tudo tem paralaxe entre os olhos; astros ficam no infinito, como na vida real.
 */
import * as THREE from 'three';
import { clamp, quatFromAxisAngle, quatMul, quatRotate, sub, add } from '../core/vec3.js';
import { PILOT_EYE } from '../spacecraft/ShipModel.js';
import { Edges, WalkInput, flightInput } from './controls.js';
import { VrLabels } from './VrLabels.js';
import { VrMessages, VrPanel, VrPrompt } from './VrPanel.js';
import { VrReport } from './VrReport.js';

const Y = [0, 1, 0], v = (p) => [p.x, p.y, p.z], q = (o) => [o.x, o.y, o.z, o.w];
const yawOf = (o) => { const f = quatRotate(o, [0, 0, -1]); return Math.hypot(f[0], f[2]) > 0.2 ? Math.atan2(-f[0], -f[2]) : 0; };
/** Quanto a cabeça pode sair do lugar (m): ninguém atravessa o casco se inclinando. */
const LEAN = { sentado: [[-0.42, 0.42], [-0.45, 0.28], [-0.42, 0.45]], andando: [[-0.25, 0.25], [-1.1, 0.2], [-0.25, 0.25]] };

export class VrSession {
  constructor(app) {
    this.app = app; this.active = false; this.session = null;
    this.eyes = [0, 1].map(() => ({ far: new THREE.PerspectiveCamera(), near: new THREE.PerspectiveCamera(), ship: new THREE.PerspectiveCamera() }));
    this.safe = new URLSearchParams(location.search).get('vr') === 'compativel';
    this.edges = new Edges(); this.walkInput = new WalkInput();
  }
  static async supported() { try { return !!(await navigator.xr?.isSessionSupported('immersive-vr')); } catch { return false; } }

  /** Os objetos do painel só existem para quem usa o modo. */
  #build() {
    if (this.panel) return;
    const { app } = this;
    this.labels = new VrLabels(); this.messages = new VrMessages(); this.prompt = new VrPrompt();
    this.panel = new VrPanel(app, { exit: () => this.session?.end(), recenter: () => { this.origin = null; } });
    app.bus.on('orion:say', ({ text }) => this.active && this.messages.say(text)); app.hud.onNotice = (text) => this.active && this.messages.say(text);
    const body = new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.5 });
    this.hands = Object.fromEntries(['left', 'right'].map((id) => {
      const g = new THREE.Group(), grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.085, 4, 10), body), ring = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 20), body);
      grip.rotation.x = 1.0; grip.position.set(0, -0.025, 0.05); ring.rotation.x = 1.3; ring.position.set(0, 0.0, 0.0);
      const ray = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: 0xe6ecee, depthTest: false, depthWrite: false, transparent: true, opacity: 0.8 }));
      ray.renderOrder = 60; ray.visible = false; g.add(grip, ring, ray); g.visible = false;
      return [id, { group: g, ray }];
    }));
    app.ship.scene.add(this.panel.mesh, this.messages.mesh, this.prompt.mesh, this.hands.left.group, this.hands.right.group);
    this.caster = new THREE.Raycaster();
  }

  /** Quadro do visor. `basic` = tudo no padrão do navegador, o caso mais usado em outros jogos. */
  #frameLayer(basic) {
    const { renderer } = this.app.pipeline;
    this.layer = new XRWebGLLayer(this.session, renderer.getContext(), basic ? {} : { antialias: false, depth: true, stencil: false, ignoreDepthValues: true });
    this.session.updateRenderState({ baseLayer: this.layer, depthNear: 0.1, depthFar: 1000 });
    this.target = new THREE.WebGLRenderTarget(this.layer.framebufferWidth, this.layer.framebufferHeight, { depthBuffer: false });
  }

  /** Chamar dentro do clique: o navegador exige. */
  async enter() {
    if (this.session) return;
    const { app } = this, { renderer } = app.pipeline, gl = renderer.getContext();
    const session = this.session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
    session.addEventListener('end', () => this.#left());
    try {
      await gl.makeXRCompatible();
      this.#frameLayer(this.safe);
      this.space = await session.requestReferenceSpace('local');
      this.space.addEventListener('reset', () => { this.origin = null; });
      if (session.frameRate && session.supportedFrameRates && session.supportedFrameRates.includes?.(72)) session.updateTargetFrameRate(72).catch(() => {});
    } catch (e) { session.end().catch(() => {}); throw e; }
    this.#build();
    this.origin = null; this.last = null; this.idle = 0; this.normal = app.profile.id; this.walkPitch = 0;
    document.exitPointerLock?.(); app.vrChanged(true, this.safe ? 'vr-compativel' : 'vr');
    this.report = new VrReport(); this.failures = 0; this.basic = this.safe;
    this.active = true;
    app.bus.emit('vr:changed', { active: true });
    // Na primeira entrada, os controles aparecem na frente do piloto.
    if (this.taught) this.messages.say('X abre o painel. Manche direito guia a nave; o esquerdo dá potência.', 9);
    else { this.taught = true; this.panel.toggle(true); this.panel.page = 'ajuda'; this.panel.draw(); this.fresh = true; }
    session.requestAnimationFrame((t, f) => this.#frame(t, f));
  }
  #left() {
    const { app } = this, was = this.active;
    this.active = false; this.session = null;
    if (!was) return;
    this.panel.toggle(false); this.messages.mesh.visible = this.prompt.mesh.visible = false; for (const h of Object.values(this.hands)) h.group.visible = false;
    app.pipeline.setEye(null); app.vrChanged(false, this.normal);
    app.pipeline.renderer.setRenderTarget(null); app.bus.emit('vr:changed', { active: false });
    this.report.show(this.report.text(app, this.layer));
  }
  /** O sistema tomou a placa de vídeo: sem sair, a pessoa ficaria no escuro só com o som. */
  contextLost() { if (!this.active) return; this.report.error('o sistema retirou a placa de vídeo do jogo'); this.session.end().catch(() => {}); }

  #frame(now, frame) {
    if (!this.active) return;
    const { session, app } = this; session.requestAnimationFrame((t, f) => this.#frame(t, f));
    const ms = this.last === null ? 14 : now - this.last; this.last = now;
    const { report } = this, pose = frame.getViewerPose(this.space); if (!pose) { report.lost++; return; }
    report.frames++; report.ms += ms;
    try {
      this.#track(frame, pose);
      app.frame(clamp(ms / 1000, 0.001, 0.1));
      app.sampleFrame(Math.min(ms, 240));                  // lento demais também conta: a resolução precisa baixar
      this.failures = 0;
    } catch (e) {
      console.error(e); report.error(e); app.pipeline.composing = false;
      if (++this.failures === 20) session.end().catch(() => {});   // volta à página com a explicação, em vez de deixar tudo preto
    }
  }

  /** Posição de tudo que o visor informa, em relação à pose neutra da pessoa. */
  #track(frame, pose) {
    const { app, layer } = this, head = pose.transform;
    if (!this.origin) this.origin = { p: v(head.position), yaw: yawOf(q(head.orientation)) };
    const back = quatFromAxisAngle(Y, -this.origin.yaw), rel = (t) => ({ p: quatRotate(back, sub(v(t.position), this.origin.p)), q: quatMul(back, q(t.orientation)) });
    this.head = rel(head); this.views = pose.views.map((view) => ({ ...rel(view.transform), projection: view.projectionMatrix, viewport: layer.getViewport(view) }));
    // Campo simétrico que cobre os dois olhos: serve ao corte de detalhes e às esferas vistas de perto.
    let x = 0, y = 0;
    for (const { projection: m } of this.views) { x = Math.max(x, (1 + Math.abs(m[8])) / m[0]); y = Math.max(y, (1 + Math.abs(m[9])) / m[5]); }
    const { width, height } = this.views[0].viewport, eye = app.pipeline.eye;
    if (!eye || eye.width !== width || eye.height !== height) app.pipeline.setEye({ width, height, aspect: x / y, fov: (2 * Math.atan(y) * 180) / Math.PI });

    this.pads = {}; const live = this.session.visibilityState === 'visible';
    for (const h of Object.values(this.hands)) h.group.visible = false;
    for (const s of this.session.inputSources) {
      if (!s.gamepad || !(s.handedness in this.hands)) continue;
      if (live) this.pads[s.handedness] = s.gamepad;
      const p = frame.getPose(s.targetRaySpace, this.space); if (p && live) { this.hands[s.handedness].pose = rel(p.transform); this.hands[s.handedness].group.visible = true; }
    }
    if (live && !Object.keys(this.pads).length) { if (++this.idle === 300) this.messages.say('Pegue os controles para pilotar.', 6); } else this.idle = 0;
  }

  /** Lido pelo App no começo do quadro. */
  sampleFlight() { return flightInput(this.pads.left, this.pads.right, this.panel.open); }
  sampleWalk() { return this.walkInput.sample(this.pads.left, this.pads.right, yawOf(this.head.q)); }
  buttons() {
    const { bus } = this.app, L = this.edges.sample('left', this.pads.left), R = this.edges.sample('right', this.pads.right);
    if (L.includes(4)) { this.panel.toggle(); this.fresh = true; }
    if (L.includes(5)) bus.emit('command:warp-toggle'); if (L.includes(3)) bus.emit('command:stand-toggle');
    if (R.includes(4)) bus.emit('command:align-target'); if (R.includes(5)) bus.emit('command:target-next'); if (R.includes(3)) this.origin = null;
    if (!this.panel.open && R.includes(0) && this.app.act()) this.#pulse('right', 0.5, 25);
    this.fired = [...(R.includes(0) ? ['right'] : []), ...(L.includes(0) ? ['left'] : [])];
  }

  /** Pose da cabeça nos eixos da nave. @param {null|{eye:number[], yaw:number}} walker */
  pose(walker) {
    const base = walker ? walker.eye : PILOT_EYE, turn = quatFromAxisAngle(Y, walker ? walker.yaw : 0), lean = LEAN[walker ? 'andando' : 'sentado'];
    const shift = this.head.p.map((c, i) => clamp(c, ...lean[i]) - c);
    this.place = (o) => ({ p: add(base, quatRotate(turn, add(o.p, shift))), q: quatMul(turn, o.q) });
    const { p, q: localQ } = this.place(this.head);
    return { local: p, localQ, zoom: 1, distance: 0, external: false, walking: !!walker };
  }

  /** Painel, mãos e raios, já na pose do quadro. */
  #interface(pose, exposure) {
    const { panel, messages, hands } = this, gain = 1.1 / exposure, yaw = yawOf(pose.localQ), turn = quatFromAxisAngle(Y, yaw);
    const ahead = (mesh, distance, drop, tilt) => { mesh.position.set(...add(pose.local, quatRotate(turn, [0, -drop, -distance]))); mesh.quaternion.set(...quatMul(turn, quatFromAxisAngle([1, 0, 0], -tilt))); };
    if (panel.open && this.fresh) { ahead(panel.mesh, 0.95, 0.1, 0.1); this.fresh = false; }
    messages.update(); if (messages.fresh) { ahead(messages.mesh, 1.15, 0.2, 0.15); messages.fresh = false; }
    this.prompt.update(panel.open ? null : this.app.action); if (this.prompt.mesh.visible) { ahead(this.prompt.mesh, 1.1, 0.4, 0.3); this.prompt.mesh.material.color.setScalar(gain); }
    panel.mesh.material.color.setScalar(gain); messages.mesh.material.color.setScalar(gain);
    let best = null; panel.mesh.updateMatrixWorld();
    for (const [id, h] of Object.entries(hands)) {
      if (!h.group.visible) continue;
      const { p, q: o } = this.place(h.pose); h.group.position.set(...p); h.group.quaternion.set(...o); h.ray.visible = false;
      if (!panel.open) continue;
      this.caster.set(new THREE.Vector3(...p), new THREE.Vector3(...quatRotate(o, [0, 0, -1])));
      const hit = this.caster.intersectObject(panel.mesh, false)[0];
      h.ray.visible = id === 'right' || !!hit; h.ray.scale.z = hit?.distance ?? 1.2; h.ray.material.color.setScalar(gain);
      if (hit && (!best || !this.fired.includes(best.id))) best = { id, uv: hit.uv };
    }
    if (!panel.open) return;
    if (panel.point(best?.uv ?? null)) this.#pulse(best.id, 0.15, 12);
    if (best && this.fired.includes(best.id) && panel.press()) this.#pulse(best.id, 0.5, 25);
  }
  #pulse(id, strength, ms) { try { this.pads[id]?.hapticActuators?.[0]?.pulse?.(strength, ms)?.catch?.(() => {}); } catch { /* sem vibração */ } }

  /** Confere a imagem algumas vezes no começo e, se estiver preta, troca de caminho sem sair do visor. */
  #check(viewport) {
    const { report, app } = this; if (![30, 120, 300].includes(report.frames)) return;
    const gl = app.pipeline.renderer.getContext(), out = report.checkOutput(gl, viewport), scene = report.checkScene(app.pipeline);
    if (!scene && app.profile.id !== 'vr-compativel') { report.notes.push('Cena preta: passou ao perfil compatível'); this.wanted = 'vr-compativel'; }
    else if (scene && out === false && !this.basic) { report.notes.push('Saída preta: passou ao quadro padrão'); this.basic = true; this.wanted = 'quadro'; }
  }

  /** @param {(far, ship, near, output) => void} draw @param pose devolvida por `pose()` @param {number[]} Q orientação da nave no ICRF */
  draw(draw, pose, Q) {
    if (this.wanted === 'quadro') { this.wanted = null; this.#frameLayer(true); return; }   // vale a partir do próximo quadro
    this.#interface(pose, this.app.pipeline.exposure);
    this.app.pipeline.renderer.setRenderTargetFramebuffer(this.target, this.layer.framebuffer);
    this.views.forEach((view, i) => {
      const cams = this.eyes[i] ?? (this.eyes[i] = { far: new THREE.PerspectiveCamera(), near: new THREE.PerspectiveCamera(), ship: new THREE.PerspectiveCamera() }), at = this.place(view), o = quatMul(Q, at.q), { camera } = this.app.pipeline;
      for (const c of Object.values(cams)) { c.userData.projection = view.projection; c.fov = camera.fov; c.aspect = camera.aspect; }
      cams.far.quaternion.set(...o); cams.near.quaternion.set(...o); cams.near.position.set(...quatRotate(Q, sub(at.p, pose.local)));
      cams.ship.position.set(...at.p); cams.ship.quaternion.set(...at.q);
      for (const c of Object.values(cams)) c.updateMatrixWorld(true);
      draw(cams.far, cams.ship, cams.near, { target: this.target, viewport: view.viewport });
      if (!i) this.#check(view.viewport);
    });
    if (this.wanted) { const id = this.wanted; this.wanted = null; this.app.setQuality(id); }
  }
  drawLabels(pipeline, camera) { if (this.active && this.labels.scene.visible) pipeline.layer(this.labels.scene, 1, 500, camera); }
}
