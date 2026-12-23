import { Matrix4, Quaternion, Vector3 } from 'three';

const position = new Vector3();
const rotation = new Quaternion();
const ONE = new Vector3(1, 1, 1);
const matrix = new Matrix4();

/** Liga um Object3D à pose interpolada de um corpo. */
export class ObjectBodyView {
  constructor(track, object) {
    this.track = track;
    this.object = object;
  }

  sync(alpha) {
    this.track.interpolate(alpha, this.object.position, this.object.quaternion);
  }
}

/** Liga muitos corpos iguais a um único InstancedMesh (uma chamada de desenho para todos). */
export class InstancedBodyView {
  constructor(tracks, mesh) {
    this.tracks = tracks;
    this.mesh = mesh;
    this.settled = new Uint8Array(tracks.length);
  }

  sync(alpha) {
    let dirty = false;
    for (let i = 0; i < this.tracks.length; i += 1) {
      const track = this.tracks[i];
      if (track.moved) this.settled[i] = 0;
      else if (this.settled[i]) continue;
      else this.settled[i] = 1; // parou agora: grava a pose final uma última vez
      track.interpolate(alpha, position, rotation);
      this.mesh.setMatrixAt(i, matrix.compose(position, rotation, ONE));
      dirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
