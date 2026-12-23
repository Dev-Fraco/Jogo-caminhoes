import { Vector3 } from 'three';

export const DRIVE_CAMERA_LABELS = Object.freeze({ chase: 'Atrás', roll: 'Sobre o carro', helmet: 'Capacete', trackside: 'Beira da pista' });

/** Câmeras da pilotagem. Leem a pose já interpolada do carro. */
export function registerDriveCameras(rig, scene) {
  const { camera, focus } = rig.graphics;
  const eye = new Vector3();
  const target = new Vector3();
  const forward = new Vector3();
  const up = new Vector3();
  const heading = new Vector3();
  const speedOf = () => scene.vehicle.telemetry.speed;
  let fov = 0;
  const zoom = (wanted, dt) => {
    // Em tela em pé o campo horizontal ficaria estreito demais.
    const portrait = camera.aspect < 1 ? 14 : 0;
    fov += (wanted + portrait - fov) * Math.min(1, dt * 4);
    if (Math.abs(camera.fov - fov) < 0.02) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  };
  const body = () => scene.view.object;
  const axes = () => {
    forward.set(0, 0, 1).applyQuaternion(body().quaternion);
    up.set(0, 1, 0).applyQuaternion(body().quaternion);
  };
  const snap = { value: true };
  rig.graphics && scene.bus.on('drive:placed', () => { snap.value = true; });

  rig.register('chase', {
    fov: 58,
    enter: () => { snap.value = true; },
    exit: () => camera.up.set(0, 1, 0),
    update: (dt) => {
      axes();
      const { position } = body();
      const v = scene.vehicle.body.linvel();
      // Segue mais a direção do movimento do que o bico: numa derrapagem dá para ver o carro de lado.
      eye.copy(forward);
      const speed = Math.hypot(v.x, v.z);
      if (speed > 6 && v.x * forward.x + v.z * forward.z > 0) eye.set(forward.x * 0.45 + (v.x / speed) * 0.55, forward.y, forward.z * 0.45 + (v.z / speed) * 0.55);
      eye.normalize();
      if (snap.value) heading.copy(eye);
      heading.lerp(eye, 1 - Math.exp(-dt * 7)).normalize();
      camera.position.copy(position).addScaledVector(heading, -5.9);
      camera.position.y += 1.95;
      const floor = scene.track.project(camera.position.x, camera.position.z);
      if (floor) camera.position.y = Math.max(camera.position.y, scene.track.roadHeight(floor.s, floor.lateral) + 0.9);
      camera.up.set(0, 1, 0);
      target.copy(position).addScaledVector(heading, 5);
      target.y += 0.4;
      camera.lookAt(target);
      if (snap.value) fov = 58;
      zoom(58 + Math.min(12, speedOf() * 0.13), dt);
      snap.value = false;
      focus.copy(position);
    },
  });

  const mounted = ({ base, gain, at, look, lean, hide = false }) => ({
    fov: base,
    enter: () => { fov = base; scene.view.setHelmetVisible(!hide); },
    exit: () => { camera.up.set(0, 1, 0); scene.view.setHelmetVisible(true); },
    update: (dt) => {
      axes();
      const { position, quaternion } = body();
      camera.position.set(...at).applyQuaternion(quaternion).add(position);
      target.set(...look).applyQuaternion(quaternion).add(position);
      camera.up.set(0, 1, 0).lerp(up, lean).normalize();
      camera.lookAt(target);
      zoom(base + Math.min(gain, speedOf() * 0.1), dt);
      focus.copy(position).addScaledVector(forward, 6);
    },
  });
  rig.register('roll', mounted({ base: 62, gain: 8, at: [0, 1.17, -0.42], look: [0, 0.5, 9], lean: 1, hide: true }));
  rig.register('helmet', mounted({ base: 66, gain: 8, at: [0, 0.765, 0.03], look: [0, 0.62, 9], lean: 0.8, hide: true }));

  let post = null;
  rig.register('trackside', {
    fov: 34,
    enter: () => { post = null; },
    update: () => {
      const { position } = body();
      const { track } = scene;
      const s = scene.lastS ?? 0;
      const away = post === null ? Infinity : track.wrap(s - post + track.length / 2) - track.length / 2;
      if (post === null || away > 45 || away < -170) {
        post = track.wrap(s + 110);
        const f = track.at(post);
        // Do lado de fora da curva, logo depois da borda.
        const side = track.at(post + 25).tx * f.tz - track.at(post + 25).tz * f.tx > 0 ? -1 : 1;
        const lateral = side > 0 ? f.left + 3.2 : -f.right - 3.2;
        const p = track.point(post, lateral);
        eye.set(p.px, Math.max(track.terrainHeight(p.px, p.pz), track.roadHeight(post, lateral)) + 1.7, p.pz);
      }
      camera.position.copy(eye);
      camera.lookAt(position.x, position.y + 0.5, position.z);
      const distance = eye.distanceTo(position);
      camera.fov = Math.min(48, Math.max(9, 900 / Math.max(20, distance)));
      camera.updateProjectionMatrix();
      focus.copy(position);
    },
  });
}
