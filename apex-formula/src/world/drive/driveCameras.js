import { Vector3 } from 'three';

export const DRIVE_CAMERA_LABELS = Object.freeze({
  chase: 'Atrás', cockpit: 'Cockpit', helmet: 'Capacete', roll: 'Sobre o carro', nose: 'Frontal', ground: 'Perto do asfalto',
  rear: 'Traseira', trackside: 'Beira da pista', cinematic: 'Cinematográfica',
});
/** Câmeras presas ao carro, em que o som é ouvido de dentro. */
export const ONBOARD = new Set(['cockpit', 'helmet', 'roll', 'nose', 'ground', 'rear']);

/**
 * Tremor a partir do que a suspensão mede: parado é zero, em zebra é forte. Soma de senos incomensuráveis,
 * então é suave e nunca salta entre quadros.
 */
export function shakeOffset(out, time, vibration, speed, strength) {
  const size = strength * Math.min(0.012, vibration * 0.02 + speed * 0.000012);
  const n = (a, b) => Math.sin(time * a) * 0.6 + Math.sin(time * b + 1.7) * 0.4;
  return out.set(n(71, 113) * 0.5, n(83, 131), n(67, 101) * 0.3).multiplyScalar(size);
}

/** Abertura horizontal máxima (graus). Em tela larga e baixa, manter só a vertical abriria mais de 115° e encolheria a curva lá na frente. */
const WIDEST = 92;
/** Campo vertical que respeita o limite horizontal nesta proporção de tela. */
export function fitFov(vertical, aspect, widest = WIDEST) {
  const limit = (Math.atan(Math.tan((widest * Math.PI) / 360) / aspect) * 360) / Math.PI;
  return Math.min(vertical, limit);
}

/** Câmeras da pilotagem. Leem só `scene.state`, então servem ao carro ao vivo e ao replay. */
export function registerDriveCameras(rig, scene) {
  const { camera, focus } = rig.graphics;
  const { state } = scene;
  const setting = (key) => scene.settings.get(key);
  const [eye, target, forward, up, heading, jitter, side] = Array.from({ length: 7 }, () => new Vector3());
  let id = null;
  let fov = 0;
  let time = 0;
  let smoothVibration = 0;
  const setFov = (value) => {
    const wanted = Math.min(110, Math.max(6, value));
    if (Math.abs(camera.fov - wanted) < 0.02) return;
    camera.fov = wanted;
    camera.updateProjectionMatrix();
  };
  const trim = () => setting('cameraFov')[id] ?? 0;
  /** Abre o campo aos poucos conforme a velocidade, mais a correção que o jogador salvou para esta câmera. */
  const zoom = (base, gain, dt, widest) => {
    // Em tela em pé o campo horizontal ficaria estreito demais.
    const opening = Math.min(gain, state.velocity.length() * 0.1);
    const fitted = fitFov(base, camera.aspect, widest);
    const wanted = fitted + (opening * fitted) / base * 0.7 + (camera.aspect < 1 ? 14 : 0) + trim();
    fov += (wanted - fov) * Math.min(1, dt * 4);
    setFov(fov);
  };
  const axes = () => {
    forward.set(0, 0, 1).applyQuaternion(state.quaternion);
    up.set(0, 1, 0).applyQuaternion(state.quaternion);
  };
  const shake = (dt, gain = 1) => {
    time += dt;
    smoothVibration += (state.vibration - smoothVibration) * Math.min(1, dt * 12);
    camera.position.add(shakeOffset(jitter, time, smoothVibration, state.velocity.length(), setting('shake') * gain));
  };
  const aboveRoad = (height) => {
    const floor = scene.track.project(camera.position.x, camera.position.z);
    if (floor) camera.position.y = Math.max(camera.position.y, scene.track.roadHeight(floor.s, floor.lateral) + height);
  };
  const register = (name, mode) => rig.register(name, { ...mode, enter: () => { id = name; fov = fitFov(mode.fov, camera.aspect) + trim() + (camera.aspect < 1 ? 14 : 0); mode.enter?.(); } });
  let snap = true;
  scene.bus.on('drive:placed', () => { snap = true; });

  register('chase', {
    fov: 58,
    enter: () => { snap = true; },
    update: (dt) => {
      axes();
      const { position, velocity: v } = state;
      // Segue mais a direção do movimento do que o bico: numa derrapagem dá para ver o carro de lado.
      eye.copy(forward);
      const speed = Math.hypot(v.x, v.z);
      if (speed > 6 && v.x * forward.x + v.z * forward.z > 0) eye.set(forward.x * 0.45 + (v.x / speed) * 0.55, forward.y, forward.z * 0.45 + (v.z / speed) * 0.55);
      // Em descida e subida a câmera acompanha só parte da rampa: o horizonte e a próxima curva ficam no quadro.
      eye.y *= 0.5;
      eye.normalize();
      if (snap) heading.copy(eye);
      heading.lerp(eye, 1 - Math.exp(-dt * 7)).normalize();
      camera.position.copy(position).addScaledVector(heading, -7.4);
      camera.position.y += 2.35;
      aboveRoad(0.9);
      shake(dt, 0.8);
      camera.up.set(0, 1, 0);
      target.copy(position).addScaledVector(heading, 12);
      target.y += 0.25;
      camera.lookAt(target);
      zoom(58, 12, dt);
      snap = false;
      focus.copy(position);
    },
  });

  /**
   * Câmera presa ao carro. `lean`: quanto acompanha a rolagem; `head`: quanto a cabeça do piloto é jogada pelas forças;
   * `hide`: esconde o capacete.
   */
  const mounted = ({ fov: base, gain, at, look, lean, head = 0, hide = true, near = 0.1, vibration = 1, wide = null }) => {
    const sway = new Vector3();
    return {
      fov: base,
      enter: () => {
        scene.view.setHelmetVisible(!hide);
        camera.near = near;
        camera.updateProjectionMatrix();
        sway.set(0, 0, 0);
      },
      exit: () => {
        camera.up.set(0, 1, 0);
        scene.view.setHelmetVisible(true);
        camera.near = 0.1;
      },
      update: (dt) => {
        axes();
        const { position, quaternion } = state;
        // A cabeça vai para fora da curva e para a frente na freada, poucos centímetros e com atraso.
        const g = (v) => Math.max(-5, Math.min(5, v / 9.81));
        target.set(-g(state.accelLat) * 0.006, 0, -g(state.accelLong) * 0.007).multiplyScalar(head);
        sway.lerp(target, Math.min(1, dt * 7));
        camera.position.set(...at).add(sway);
        shake(dt, vibration);
        camera.position.applyQuaternion(quaternion).add(position);
        target.set(...(wide && camera.aspect > 2.2 ? wide.look : look)).applyQuaternion(quaternion).add(position);
        camera.up.set(0, 1, 0).lerp(up, lean).normalize();
        camera.lookAt(target);
        // Tela muito larga e baixa: fecha o campo para o volante continuar legível e olha mais alto, para a pista aparecer.
        if (wide && camera.aspect > 2.2) zoom(wide.fov, wide.gain, dt, 130);
        else zoom(base, gain, dt);
        focus.copy(position).addScaledVector(forward, 6);
      },
    };
  };
  register('cockpit', mounted({ fov: 58, gain: 6, at: [0, 0.8, 0.0], look: [0, 0.6, 0.85], lean: 0.9, head: 1, near: 0.03, wide: { fov: 47, gain: 4, look: [0, 0.7, 0.85] } }));
  register('helmet', mounted({ fov: 68, gain: 8, at: [0, 0.775, 0.03], look: [0, 0.62, 9], lean: 0.75, head: 1.5, near: 0.04, vibration: 1.3 }));
  register('roll', mounted({ fov: 62, gain: 8, at: [0, 1.17, -0.42], look: [0, 0.5, 9], lean: 1 }));
  register('nose', mounted({ fov: 66, gain: 10, at: [0, 0.4, 2.35], look: [0, 0.3, 12], lean: 1, hide: false }));
  register('ground', mounted({ fov: 70, gain: 12, at: [0.98, 0.17, 0.55], look: [0.8, 0.22, 6], lean: 1, hide: false, near: 0.05, vibration: 1.6 }));
  register('rear', mounted({ fov: 60, gain: 6, at: [0, 1.12, -0.5], look: [0, 0.4, -9], lean: 1, hide: false }));

  /** Ponto fixo ao lado da pista, à frente do carro; troca quando ele passa. */
  const post = { s: null };
  /** Espaço até o muro ou a grade, para o cinegrafista ficar do lado de dentro. */
  const free = (s, sign, edge, wanted) => {
    const { physics, track } = scene;
    const { Ray } = physics.RAPIER;
    const from = track.point(s, sign * edge);
    const to = track.point(s, sign * (edge + 1));
    const ray = new Ray({ x: from.px, y: track.roadHeight(s, sign * edge) + 0.7, z: from.pz }, { x: to.px - from.px, y: 0, z: to.pz - from.pz });
    const hit = physics.world.castRay(ray, wanted + 1, true);
    return hit ? Math.max(0.2, Math.min(wanted, hit.timeOfImpact - 0.7)) : wanted;
  };
  const placePost = (ahead, height, offset) => {
    const { track } = scene;
    post.s = track.wrap((scene.lastS ?? 0) + ahead);
    const f = track.at(post.s);
    // Do lado de fora da curva, logo depois da borda.
    const next = track.at(post.s + 25);
    const sign = next.tx * f.tz - next.tz * f.tx > 0 ? -1 : 1;
    const lateral = sign > 0 ? f.left + free(post.s, sign, sign > 0 ? f.left : f.right, offset) : -f.right - free(post.s, sign, f.right, offset);
    const p = track.point(post.s, lateral);
    eye.set(p.px, Math.max(track.terrainHeight(p.px, p.pz), track.roadHeight(post.s, lateral)) + height, p.pz);
  };
  const passed = () => {
    const { track } = scene;
    if (post.s === null) return true;
    const away = track.wrap((scene.lastS ?? 0) - post.s + track.length / 2) - track.length / 2;
    return away > 45 || away < -190;
  };
  const watch = (size) => {
    const { position } = state;
    camera.up.set(0, 1, 0);
    camera.position.copy(eye);
    camera.lookAt(position.x, position.y + 0.5, position.z);
    setFov(Math.min(48, Math.max(9, size / Math.max(20, eye.distanceTo(position)))) + trim() * 0.4);
    focus.copy(position);
  };
  register('trackside', {
    fov: 34,
    enter: () => { post.s = null; },
    update: () => {
      if (passed()) placePost(110, 1.7, 3.2);
      watch(900);
    },
  });

  // Direção de TV: planos de alguns segundos que se alternam.
  const shots = [
    { time: 7, enter: () => placePost(120, 2.4, 4), update: () => { if (passed()) placePost(120, 2.4, 4); watch(1000); } },
    { time: 5, update: (dt, t) => orbit({ distance: 5.2, height: 0.75, angle: 2.5 - t * 0.12, lift: 0.45, fov: 46 }) },
    { time: 6, update: (dt, t) => orbit({ distance: 24, height: 13, angle: 0.7 + t * 0.08, lift: 0, fov: 36 }) },
    { time: 4.5, update: (dt, t) => orbit({ distance: 3.2, height: 0.42, angle: 1.25 - t * 0.05, lift: 0.3, fov: 50 }) },
    { time: 7, enter: () => placePost(150, 0.7, 2.4), update: () => { if (passed()) placePost(150, 0.7, 2.4); watch(760); } },
    { time: 5, update: (dt, t) => orbit({ distance: 6.5, height: 1.1, angle: -0.5 + t * 0.1, lift: 0.5, fov: 44 }) },
  ];
  /** `angle` 0 = atrás do carro, π = na frente. */
  function orbit({ distance, height, angle, lift, fov: angleOfView }) {
    axes();
    side.set(forward.z, 0, -forward.x);
    camera.position.copy(state.position).addScaledVector(forward, -Math.cos(angle) * distance).addScaledVector(side, Math.sin(angle) * distance);
    camera.position.y = state.position.y + height;
    aboveRoad(0.3);
    camera.up.set(0, 1, 0);
    camera.lookAt(state.position.x, state.position.y + lift, state.position.z);
    setFov(angleOfView + trim() + (camera.aspect < 1 ? 10 : 0));
    focus.copy(state.position);
  }
  let shot = 0;
  let age = 0;
  const cut = (index) => {
    shot = index % shots.length;
    age = 0;
    shots[shot].enter?.();
  };
  register('cinematic', {
    fov: 40,
    enter: () => cut(0),
    update: (dt) => {
      age += dt;
      if (age > shots[shot].time) cut(shot + 1);
      shots[shot].update(dt, age);
      shake(dt, 0.25);
    },
  });
}
