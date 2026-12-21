import * as THREE from 'three';
import { PLAYER_RADIUS, type Physics } from './physics';
import { HALF } from './config';

export type Hand = 'left' | 'right';
export interface Ray { origin: THREE.Vector3; dir: THREE.Vector3; hand: Hand | 'mouse' }

/** Botões "de uma vez" (borda de subida) que o resto do jogo consome. */
export type Action = 'select' | 'jump' | 'menu' | 'back' | 'rotate' | 'delete' | 'exitBuild' | 'paint' | 'nextItem' | 'nextSkin'
  | 'scaleUp' | 'scaleDown' | 'nextPiece' | 'prevPiece' | `slot${number}`;

const WALK = 4.2, RUN = 11, JUMP = 5.6, EYE = 1.65;

export class Player {
  rig = new THREE.Group();
  controllers: { obj: THREE.Group; hand: Hand | null; line: THREE.Line }[] = [];
  private keys = new Set<string>();
  private pitch = 0;
  private actions: { a: Action; hand?: Hand }[] = [];
  private prevButtons = new Map<string, boolean>();
  private snapReady = true;
  locked = false;

  constructor(public camera: THREE.PerspectiveCamera, private renderer: THREE.WebGLRenderer, private physics: Physics) {
    this.rig.add(camera);
    camera.position.set(0, EYE, 0);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
    for (let i = 0; i < 2; i++) {
      const obj = renderer.xr.getController(i);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x80d8ff }));
      line.scale.z = 8;
      obj.add(line);
      const entry = { obj, hand: null as Hand | null, line };
      obj.addEventListener('connected', (e: any) => { entry.hand = e.data?.handedness === 'left' ? 'left' : 'right'; });
      obj.addEventListener('disconnected', () => { entry.hand = null; });
      obj.addEventListener('selectstart', () => this.actions.push({ a: 'select', hand: entry.hand ?? 'right' }));
      this.rig.add(obj);
      this.controllers.push(entry);
    }
    // Um modelinho simples de controle (caixa) para cada mão.
    for (let i = 0; i < 2; i++) {
      const grip = renderer.xr.getControllerGrip(i);
      grip.add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.14), new THREE.MeshLambertMaterial({ color: 0x37474f })));
      this.rig.add(grip);
    }

    renderer.xr.addEventListener('sessionstart', () => { camera.position.set(0, 0, 0); camera.rotation.set(0, 0, 0); this.pitch = 0; });
    renderer.xr.addEventListener('sessionend', () => camera.position.set(0, EYE, 0));

    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.code);
      const map: Record<string, Action> = {
        Space: 'jump', KeyM: 'menu', KeyR: 'rotate', KeyX: 'delete', KeyB: 'exitBuild', Escape: 'back', KeyP: 'paint',
        KeyT: 'nextItem', KeyF: 'nextSkin', BracketRight: 'scaleUp', BracketLeft: 'scaleDown', KeyE: 'nextPiece', KeyQ: 'prevPiece',
      };
      if (!e.repeat && map[e.code]) this.actions.push({ a: map[e.code] });
      if (!e.repeat && /^Digit[0-9]$/.test(e.code)) this.actions.push({ a: `slot${(Number(e.code.slice(5)) + 9) % 10}` });
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    const canvas = renderer.domElement;
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; });
    canvas.addEventListener('mousedown', () => {
      if (renderer.xr.isPresenting) return;
      if (!this.locked) { canvas.requestPointerLock(); return; }
      this.actions.push({ a: 'select' });
    });
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.rig.rotation.y -= e.movementX * 0.0022;
      this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * 0.0022));
      camera.rotation.set(this.pitch, 0, 0);
    });
  }

  get xr() { return this.renderer.xr.isPresenting; }
  get feet() { const p = this.physics.player.interpolatedPosition; return new THREE.Vector3(p.x, p.y - PLAYER_RADIUS, p.z); }

  takeActions() { const a = this.actions; this.actions = []; return a; }

  teleport(x: number, y: number, z: number, yaw?: number) {
    const b = this.physics.player;
    b.position.set(x, y + PLAYER_RADIUS + 0.05, z);
    b.previousPosition.copy(b.position);
    b.interpolatedPosition.copy(b.position);
    b.velocity.setZero();
    if (yaw !== undefined) this.rig.rotation.y = yaw;
  }

  /** Lê teclado / controles e define a velocidade desejada antes do passo da física. */
  preStep(dt: number) {
    let mx = 0, mz = 0, run = false, jump = false;
    if (!this.xr) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mz -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mz += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
      run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    } else {
      const session = this.renderer.xr.getSession();
      for (const src of session?.inputSources ?? []) {
        const gp = src.gamepad;
        if (!gp) continue;
        const ax = gp.axes.length >= 4 ? [gp.axes[2], gp.axes[3]] : [gp.axes[0] ?? 0, gp.axes[1] ?? 0];
        const pressed = (i: number) => !!gp.buttons[i]?.pressed;
        const edge = (i: number) => {
          const k = `${src.handedness}${i}`, was = this.prevButtons.get(k) ?? false, now = pressed(i);
          this.prevButtons.set(k, now);
          return now && !was;
        };
        if (src.handedness === 'left') {
          if (Math.hypot(ax[0], ax[1]) > 0.15) { mx += ax[0]; mz += ax[1]; }
          run ||= pressed(1) || pressed(3); // grip ou clicar o analógico = correr
          if (edge(4)) this.actions.push({ a: 'menu' });      // X
          if (edge(5)) this.actions.push({ a: 'exitBuild' }); // Y
        } else if (src.handedness === 'right') {
          // Giro em passos de 30° (mais confortável em VR do que giro contínuo).
          if (Math.abs(ax[0]) > 0.7 && this.snapReady) { this.rig.rotation.y -= Math.sign(ax[0]) * (Math.PI / 6); this.snapReady = false; }
          if (Math.abs(ax[0]) < 0.3) this.snapReady = true;
          if (edge(4)) jump = true;                           // A
          if (edge(5)) this.actions.push({ a: 'rotate' });    // B
          if (edge(1)) this.actions.push({ a: 'delete' });    // grip direito
        }
      }
    }
    for (const a of this.actions) if (a.a === 'jump') jump = true;
    this.actions = this.actions.filter((a) => a.a !== 'jump');

    // Direção relativa a para onde a cabeça olha (só o giro horizontal).
    const yaw = this.headYaw();
    const len = Math.hypot(mx, mz);
    const speed = run ? RUN : WALK;
    let vx = 0, vz = 0;
    if (len > 0.01) {
      const k = Math.min(1, len) / len;
      const lx = mx * k, lz = mz * k;
      vx = (lx * Math.cos(yaw) + lz * Math.sin(yaw)) * speed;
      vz = (-lx * Math.sin(yaw) + lz * Math.cos(yaw)) * speed;
    }
    const body = this.physics.player;
    const onGround = this.physics.grounded();
    const blend = onGround ? Math.min(1, dt * 14) : Math.min(1, dt * 2.5);
    body.velocity.x += (vx - body.velocity.x) * blend;
    body.velocity.z += (vz - body.velocity.z) * blend;
    if (jump && onGround) body.velocity.y = JUMP;
  }

  /** Depois da física: coloca o "corpo" (rig + câmera) onde a esfera está. */
  postStep() {
    const b = this.physics.player;
    const lim = HALF + 60;
    if (Math.abs(b.position.x) > lim) { b.position.x = Math.sign(b.position.x) * lim; b.velocity.x = 0; }
    if (Math.abs(b.position.z) > lim) { b.position.z = Math.sign(b.position.z) * lim; b.velocity.z = 0; }
    if (b.position.y < -10) this.teleport(0, 2, HALF / 2);
    this.rig.position.copy(this.feet);
  }

  headYaw(): number {
    const d = new THREE.Vector3();
    this.camera.getWorldDirection(d);
    return Math.atan2(-d.x, -d.z);
  }

  /** Raios de apontar: o centro da tela no PC; os dois controles no VR. */
  rays(): Ray[] {
    if (!this.xr) {
      const origin = new THREE.Vector3(), dir = new THREE.Vector3();
      this.camera.getWorldPosition(origin); this.camera.getWorldDirection(dir);
      return [{ origin, dir, hand: 'mouse' }];
    }
    return this.controllers.filter((c) => c.hand).map((c) => {
      const origin = new THREE.Vector3(), q = new THREE.Quaternion();
      c.obj.getWorldPosition(origin); c.obj.getWorldQuaternion(q);
      return { origin, dir: new THREE.Vector3(0, 0, -1).applyQuaternion(q), hand: c.hand! };
    });
  }

  setRayLength(hand: Hand, len: number) {
    const c = this.controllers.find((x) => x.hand === hand);
    if (c) c.line.scale.z = len;
  }
}
