import { Vector3 } from 'three';

export const PROVING_CAMERA_LABELS = Object.freeze({
  orbit: 'Livre',
  chase: 'Perseguição',
  trackside: 'Tripé',
  ground: 'Rente ao asfalto',
});

/** Aproximação exponencial independente do FPS; `rate` em 1/s. */
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Registra no CameraRig as câmeras do campo de provas; todas menos a livre seguem o trenó. */
export function registerProvingCameras(rig, ground) {
  const { camera, focus } = rig.graphics;
  const look = new Vector3();
  rig.register('orbit', {
    fov: 50,
    enter: () => {
      rig.controls.enabled = true;
      // Em pé (retrato) o campo horizontal encolhe: afasta para a cena continuar cabendo.
      const back = Math.min(1.9, Math.max(1, 1.25 / camera.aspect));
      rig.controls.target.set(-4.5, 0.8, -34);
      camera.position.set(-4.5 + 9 * back, 0.8 + 2.4 * back, -34 + 21 * back);
    },
    update: () => {
      rig.controls.update();
      camera.position.y = Math.max(0.15, camera.position.y);
      look.copy(rig.controls.target);
      focus.copy(look);
    },
    exit: () => { rig.controls.enabled = false; },
  });
  rig.register('chase', {
    fov: 60,
    enter: () => {
      look.copy(ground.sledPosition);
      camera.position.copy(look).add(new Vector3(0, 2.1, 7.5));
    },
    update: (dt) => {
      const t = ground.sledPosition;
      look.lerp(t, damp(18, dt));
      camera.position.x += (t.x - camera.position.x) * damp(4, dt);
      camera.position.y += (t.y + 1.9 - camera.position.y) * damp(4, dt);
      camera.position.z = look.z + 7.5;
      camera.lookAt(look.x, look.y + 0.5, look.z - 4);
      focus.copy(look);
    },
  });
  rig.register('trackside', {
    fov: 34,
    enter: () => {
      look.copy(ground.sledPosition);
      camera.position.set(15, 1.75, -20);
    },
    update: (dt) => {
      look.lerp(ground.sledPosition, damp(9, dt));
      camera.lookAt(look);
      focus.copy(look);
    },
  });
  rig.register('ground', {
    fov: 62,
    enter: () => {
      look.copy(ground.sledPosition);
      camera.position.set(2.7, 0.28, -29);
    },
    update: (dt) => {
      look.lerp(ground.sledPosition, damp(14, dt));
      camera.lookAt(look.x, look.y + 0.15, look.z);
      focus.copy(look);
    },
  });
}
