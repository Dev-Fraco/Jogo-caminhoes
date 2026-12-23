import { Vector3 } from 'three';

export const TRACK_CAMERA_LABELS = Object.freeze({
  driver: 'Altura do piloto',
  above: 'Sobre a pista',
  helicopter: 'Helicóptero',
  orbit: 'Livre',
});

/** Registra no CameraRig as câmeras da volta de inspeção. */
export function registerTrackCameras(rig, scene) {
  const { camera, focus } = rig.graphics;
  const eye = new Vector3();
  const target = new Vector3();
  const up = new Vector3();
  const follow = (fov, back, height, ahead, lean) => ({
    fov,
    enter: () => {},
    exit: () => camera.up.set(0, 1, 0),
    update: () => {
      const { inspector } = scene;
      inspector.look(-back, eye);
      inspector.look(ahead, target);
      const { tx, tz, camber } = inspector.frame;
      eye.y += height;
      target.y += height * 0.75;
      // Acompanha parte da inclinação lateral, como a cabeça do piloto. (tz, -tx) aponta para a esquerda.
      const roll = Math.sin(camber) * lean;
      up.set(tz * roll, 1, -tx * roll).normalize();
      camera.up.copy(up);
      camera.position.copy(eye);
      camera.lookAt(target);
      focus.copy(target);
    },
  });
  rig.register('driver', follow(68, 0, 0.95, 22, 0.8));
  rig.register('above', follow(58, 14, 5, 26, 0.3));
  rig.register('helicopter', {
    fov: 42,
    exit: () => {},
    update: () => {
      const { position, frame } = scene.inspector;
      camera.position.set(position.x - frame.tx * 70 + 60, position.y + 75, position.z - frame.tz * 70 + 60);
      camera.lookAt(position);
      focus.copy(position);
    },
  });
  rig.register('orbit', {
    fov: 50,
    enter: () => {
      const { position } = scene.inspector;
      rig.controls.enabled = true;
      rig.controls.minDistance = 3;
      rig.controls.maxDistance = 1400;
      rig.controls.target.copy(position);
      camera.position.set(position.x + 45, position.y + 38, position.z + 60);
    },
    exit: () => { rig.controls.enabled = false; },
    update: () => {
      rig.controls.update();
      const floor = scene.track.terrainHeight(camera.position.x, camera.position.z) + 0.6;
      camera.position.y = Math.max(floor, camera.position.y);
      focus.copy(rig.controls.target);
    },
  });
}
