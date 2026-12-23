import { Quaternion, Vector3 } from 'three';

/**
 * Guarda as duas últimas poses de um corpo. O desenho acontece em instantes entre dois passos da física;
 * sem interpolar, a imagem tremeria sempre que o FPS não fosse múltiplo exato da taxa de simulação.
 */
export class PoseTrack {
  constructor(body) {
    this.body = body;
    this.prevPosition = new Vector3();
    this.prevRotation = new Quaternion();
    this.position = new Vector3();
    this.rotation = new Quaternion();
    /** Falso quando o corpo está parado: o desenho pode pular a atualização. */
    this.moved = true;
    this.teleport();
  }

  /** Lê a pose atual e descarta a anterior (usar depois de reposicionar o corpo). */
  teleport() {
    this.#read();
    this.beforeStep();
    this.moved = true;
  }

  beforeStep() {
    this.prevPosition.copy(this.position);
    this.prevRotation.copy(this.rotation);
  }

  afterStep() {
    this.#read();
    this.moved = !this.position.equals(this.prevPosition) || !this.rotation.equals(this.prevRotation);
  }

  #read() {
    const p = this.body.translation();
    const q = this.body.rotation();
    this.position.set(p.x, p.y, p.z);
    this.rotation.set(q.x, q.y, q.z, q.w);
  }

  /** Escreve em `position` e `quaternion` a pose interpolada; alpha 0 = passo anterior, 1 = passo atual. */
  interpolate(alpha, position, quaternion) {
    position.lerpVectors(this.prevPosition, this.position, alpha);
    quaternion.slerpQuaternions(this.prevRotation, this.rotation, alpha);
  }
}
