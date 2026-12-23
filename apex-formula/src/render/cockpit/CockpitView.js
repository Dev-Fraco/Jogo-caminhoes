import { Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { CAR } from '../../config/car.js';
import { WHEEL_BUTTONS, WHEEL_KNOBS } from '../../config/wheelControls.js';
import { GRIP, LED_COUNT, buildCuff, buildHand, buildSleeve, buildSteeringWheel } from '../../geometry/car/steeringWheel.js';
import { makeDrawing } from '../textures.js';
import { WheelDisplay } from './WheelDisplay.js';

const TILT = 0.36; // rad: a face do volante olha um pouco para cima, para o rosto do piloto
const PULL = 0.16; // rad: curso da borboleta
const UPPER = 0.29;
const FORE = 0.27;
/** rad: até aqui a mão acompanha o volante; além disso ela rola na empunhadura, como faz um punho de verdade. */
const ROLL = 1.25;
const UP = new Vector3(0, 1, 0);

/** Volante, mãos e braços do piloto. Só o carro do jogador tem este nível de detalhe. */
export class CockpitView {
  constructor({ at, livery }) {
    this.object = new Group();
    this.display = new WheelDisplay();
    const g = buildSteeringWheel();
    const hand = buildHand();
    const std = (o) => new MeshStandardMaterial(o);
    this.materials = {
      carbon: std({ color: 0x17181b, roughness: 0.38, metalness: 0.3, envMapIntensity: 1.3 }),
      grip: std({ color: 0x0d0d0f, roughness: 0.92 }),
      parts: std({ vertexColors: true, roughness: 0.45 }),
      paddle: std({ color: 0x35383d, roughness: 0.3, metalness: 0.7, envMapIntensity: 1.4 }),
      glove: std({ color: 0xb9b4a8, roughness: 0.86 }),
      sleeve: std({ color: new Color(livery.base).multiplyScalar(0.72), roughness: 0.88 }),
      screen: new MeshBasicMaterial({ map: this.display.texture, toneMapped: false }),
      led: new MeshBasicMaterial({ toneMapped: false }),
      face: std({ map: labels(livery), transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }),
    };
    const m = this.materials;
    // mount: posição e inclinação da coluna. wheel: gira; nele valem os eixos do piloto (+X direita, +Z para o rosto).
    this.mount = new Group();
    this.mount.position.set(...at);
    this.mount.rotation.set(TILT, Math.PI, 0);
    this.wheel = new Group();
    this.mount.add(this.wheel);
    this.object.add(this.mount);
    const add = (geometry, material, parent = this.wheel) => {
      const mesh = new Mesh(geometry, material);
      parent.add(mesh);
      return mesh;
    };
    for (const mesh of [add(g.carbon, m.carbon), add(g.grips, m.grip), add(g.buttons, m.parts)]) mesh.castShadow = mesh.receiveShadow = true;
    add(g.screen, m.screen);
    add(g.face, m.face);
    this.knobs = WHEEL_KNOBS.map((k) => {
      const mesh = add(g.knob, m.parts);
      mesh.position.set(k.x, k.y, 0);
      return mesh;
    });
    this.leds = new InstancedMesh(g.led, m.led, LED_COUNT);
    const matrix = new Matrix4();
    for (let i = 0; i < LED_COUNT; i += 1) {
      this.leds.setMatrixAt(i, matrix.makeTranslation((i - (LED_COUNT - 1) / 2) * 0.0088, 0.0625, 0.002));
      this.leds.setColorAt(i, new Color(0x050505));
    }
    this.wheel.add(this.leds);

    this.paddles = [1, -1].map((side) => {
      const group = new Group();
      group.position.set(side * 0.034, 0.002, -0.052);
      group.scale.x = side;
      add(g.paddle, m.paddle, group);
      this.wheel.add(group);
      return { side, group, pull: 0 };
    });
    this.hands = [1, -1].map((side) => {
      const group = new Group();
      group.scale.x = side;
      const palm = add(hand.hand, m.glove, group);
      const fingers = add(hand.fingers, m.glove, group);
      fingers.position.set(...hand.knuckle);
      palm.castShadow = palm.receiveShadow = true;
      this.mount.add(group);
      return { side, group, fingers, wrist: new Vector3(side * hand.wrist[0], hand.wrist[1], hand.wrist[2]) };
    });
    // Os braços ficam no referencial do carro; o ombro não gira com o volante.
    const sleeves = [buildSleeve(0.05, 0.04), buildSleeve(0.04, 0.027)];
    const cuff = buildCuff();
    this.arms = this.hands.map((h) => {
      const upper = add(sleeves[0], m.sleeve, this.object);
      const fore = add(sleeves[1], m.sleeve, this.object);
      add(cuff, m.glove, fore);
      upper.castShadow = fore.castShadow = upper.receiveShadow = fore.receiveShadow = true;
      // À direita do piloto é -X no carro.
      return { hand: h, upper, fore, side: -h.side };
    });
    this.lit = -1;
    this.lean = 0;
  }

  /** @param {{ state: object, setup: object, timer: object, trace: object }} data `active`: a câmera vê o volante de perto */
  update(dt, data, active) {
    const { state } = data;
    this.wheel.rotation.z = (state.steer / CAR.steering.maxAngle) * CAR.steering.wheelAngle;
    // Direita sobe marcha, esquerda reduz. A puxada é rápida e a volta, solta.
    this.paddles.forEach((p, i) => {
      if (state.shift === p.side) p.hold = 0.13;
      p.hold = Math.max(0, (p.hold ?? 0) - dt);
      p.pull += ((p.hold > 0 ? 1 : 0) - p.pull) * Math.min(1, dt * (p.hold > 0 ? 45 : 18));
      p.group.rotation.y = -p.side * PULL * p.pull;
      this.hands[i].fingers.rotation.y = -0.34 * p.pull;
    });
    // O tronco cede um pouco para fora da curva.
    this.lean += (Math.max(-1, Math.min(1, state.accelLat / 45)) - this.lean) * Math.min(1, dt * 6);
    this.#moveArms();
    this.#light(state);
    if (active) this.display.update(dt, data);
  }

  #moveArms() {
    this.mount.updateMatrix();
    this.wheel.updateMatrix();
    const angle = this.wheel.rotation.z;
    for (const arm of this.arms) {
      const { group, side } = arm.hand;
      group.position.set(side * GRIP[0], GRIP[1], GRIP[2]).applyMatrix4(this.wheel.matrix);
      // O braço que passa por cima do volante precisa ficar na frente dele.
      const over = Math.max(0, group.position.y / GRIP[0]) * Math.min(1, Math.abs(angle));
      group.position.z += 0.02 * over;
      group.rotation.z = ROLL * Math.tanh(angle / ROLL);
      group.updateMatrix();
      wrist.copy(arm.hand.wrist);
      wrist.x *= side; // o espelho da mão esquerda já está na matriz
      wrist.applyMatrix4(group.matrix).applyMatrix4(this.mount.matrix);
      shoulder.set(arm.side * 0.185 - this.lean * 0.012, 0.525, -0.09);
      // Volante muito girado: o ombro acompanha a mão em vez de o braço esticar além do tamanho.
      reach.subVectors(wrist, shoulder);
      const limit = (UPPER + FORE) * 0.985;
      const distance = reach.length();
      if (distance > limit) shoulder.addScaledVector(reach, 1 - limit / distance);
      solveElbow(elbow, shoulder, wrist, arm.side * (1 + 3 * over));
      place(arm.upper, shoulder, elbow);
      place(arm.fore, elbow, wrist);
    }
  }

  /** Verdes, vermelhas e azuis conforme a rotação; todas piscam no corte de giro. */
  #light({ rpm }) {
    const { limiter } = CAR.engine;
    const top = (limiter * 30) / Math.PI;
    const from = top * 0.8;
    const count = Math.round(((rpm - from) / (top * 0.975 - from)) * LED_COUNT);
    const blink = count > LED_COUNT && Math.floor(performance.now() / 60) % 2 === 0;
    const lit = blink ? -2 : Math.max(0, Math.min(LED_COUNT, count));
    if (lit === this.lit) return;
    this.lit = lit;
    for (let i = 0; i < LED_COUNT; i += 1) {
      const tone = i < 5 ? 0x18ff4a : i < 10 ? 0xff2015 : 0x2f6bff;
      this.leds.setColorAt(i, color.setHex(i < lit ? tone : 0x07080a));
    }
    this.leds.instanceColor.needsUpdate = true;
  }

  /** Vira o seletor um dente. */
  turnKnob(index, direction) {
    this.knobs[index].rotation.z -= direction * (Math.PI / 10);
  }

  /** Botão ou seletor mais perto do ponto tocado (coordenadas da tela, -1 a 1), ou null. `pixels`: tamanho da tela. */
  pick(x, y, camera, pixels) {
    let best = null;
    let nearest = Math.max(26, pixels.y * 0.06);
    this.wheel.updateWorldMatrix(true, false);
    for (const item of [...WHEEL_BUTTONS, ...WHEEL_KNOBS]) {
      spot.set(item.x, item.y, 0.005).applyMatrix4(this.wheel.matrixWorld).project(camera);
      if (spot.z > 1) continue;
      const d = Math.hypot(((spot.x - x) * pixels.x) / 2, ((spot.y - y) * pixels.y) / 2);
      if (d < nearest) [nearest, best] = [d, item];
    }
    return best;
  }

  dispose() {
    this.object.traverse((o) => o.geometry?.dispose());
    this.materials.face.map.dispose();
    for (const material of Object.values(this.materials)) material.dispose();
    this.leds.dispose();
    this.display.dispose();
  }
}

const [wrist, shoulder, elbow, reach, axis, pole, spot] = Array.from({ length: 7 }, () => new Vector3());
const color = new Color();
const turn = new Quaternion();

/** Cotovelo pela lei dos cossenos, dobrado para baixo e um pouco para fora (`side`: sinal e abertura). */
export function solveElbow(out, from, to, side) {
  axis.subVectors(to, from);
  const d = Math.min(axis.length(), (UPPER + FORE) * 0.999);
  axis.normalize();
  const along = (UPPER ** 2 - FORE ** 2 + d ** 2) / (2 * d);
  const height = Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2));
  pole.set(side * 0.3, -1, -0.15);
  pole.addScaledVector(axis, -pole.dot(axis)).normalize();
  return out.copy(from).addScaledVector(axis, along).addScaledVector(pole, height);
}

function place(mesh, a, b) {
  axis.subVectors(b, a);
  const length = axis.length();
  mesh.position.copy(a);
  mesh.scale.set(1, length, 1);
  mesh.quaternion.copy(turn.setFromUnitVectors(UP, axis.divideScalar(length)));
}

/** Nomes impressos na face do volante. */
function labels(livery) {
  return makeDrawing(1024, 791, (g, w, h) => {
    const at = (x, y) => [w / 2 + (x / 0.22) * w, h / 2 - (y / 0.17) * h];
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const b of WHEEL_BUTTONS) {
      const [x, y] = at(b.x, b.y - 0.0135);
      g.fillStyle = b.stage ? '#6b7580' : '#f2f4f6';
      g.font = '700 25px Arial, sans-serif';
      g.fillText(b.label, x, y);
    }
    ['FREIO', 'DIF', 'PRESS'].forEach((name, i) => {
      const k = WHEEL_KNOBS[i];
      const [x, y] = at(k.x, k.y - 0.0168);
      g.fillStyle = '#ffd23f';
      g.font = '700 22px Arial, sans-serif';
      g.fillText(name, x, y);
      g.strokeStyle = '#9aa4ad';
      g.lineWidth = 3;
      for (let t = -4; t <= 4; t += 1) {
        const a = Math.PI / 2 + t * 0.42;
        const c = at(k.x, k.y);
        g.beginPath();
        g.moveTo(c[0] + Math.cos(a) * 63, c[1] - Math.sin(a) * 63);
        g.lineTo(c[0] + Math.cos(a) * 71, c[1] - Math.sin(a) * 71);
        g.stroke();
      }
    });
    g.fillStyle = `#${new Color(livery.accent).getHexString()}`;
    g.font = 'italic 900 30px "Arial Black", Arial, sans-serif';
    g.fillText('SOLARA', w / 2, h * 0.055);
  });
}
