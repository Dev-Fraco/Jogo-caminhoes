import { BoxGeometry, CatmullRomCurve3, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, PlaneGeometry, Shape, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WHEEL_BUTTONS } from '../../config/wheelControls.js';
import { tube, weld } from './loft.js';

/**
 * Volante de monoposto, desenho próprio, em metros. Referencial do piloto: +X à direita, +Y em cima, +Z na direção do rosto;
 * a face fica em z = 0. Largura de 28 cm e altura de 17 cm.
 */
export const LED_COUNT = 15;
export const SCREEN = Object.freeze({ width: 0.1, height: 0.056, x: 0, y: 0.02 });

const strip = (g) => {
  const out = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(out.attributes)) if (!['position', 'normal', 'color'].includes(name)) out.deleteAttribute(name);
  return out;
};
const paint = (geometry, hex) => {
  const c = new Color(hex);
  const n = geometry.getAttribute('position').count;
  geometry.setAttribute('color', new Float32BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3));
  return geometry;
};
const curve = (points) => new CatmullRomCurve3(points.map((p) => new Vector3(...p)));

export function buildSteeringWheel() {
  // Placa central: topo reto, cintura estreita na altura das mãos, base arredondada.
  const s = new Shape();
  s.moveTo(-0.075, 0.075);
  s.quadraticCurveTo(0, 0.083, 0.075, 0.075);
  s.quadraticCurveTo(0.104, 0.072, 0.108, 0.052);
  s.quadraticCurveTo(0.094, 0.03, 0.096, 0.0);
  s.quadraticCurveTo(0.098, -0.03, 0.106, -0.046);
  s.quadraticCurveTo(0.094, -0.068, 0.06, -0.071);
  s.quadraticCurveTo(0, -0.086, -0.06, -0.071);
  s.quadraticCurveTo(-0.094, -0.068, -0.106, -0.046);
  s.quadraticCurveTo(-0.098, -0.03, -0.096, 0.0);
  s.quadraticCurveTo(-0.094, 0.03, -0.108, 0.052);
  s.quadraticCurveTo(-0.104, 0.072, -0.075, 0.075);
  const plate = new ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.005, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -0.019);
  const carbon = [plate];
  // Caixa da eletrônica atrás, engate rápido e coluna.
  carbon.push(new BoxGeometry(0.15, 0.09, 0.024).translate(0, 0.005, -0.034));
  carbon.push(new CylinderGeometry(0.03, 0.034, 0.03, 24).rotateX(Math.PI / 2).translate(0, 0, -0.06));
  carbon.push(new CylinderGeometry(0.017, 0.017, 0.2, 16).rotateX(Math.PI / 2).translate(0, 0, -0.17));
  // Moldura da tela e aba sobre as luzes.
  const { width: w, height: h, x, y } = SCREEN;
  for (const [bw, bh, bx, by] of [[w + 0.01, 0.005, x, y + h / 2 + 0.002], [w + 0.01, 0.005, x, y - h / 2 - 0.002], [0.005, h + 0.006, x - w / 2 - 0.002, y], [0.005, h + 0.006, x + w / 2 + 0.002, y]]) {
    carbon.push(new BoxGeometry(bw, bh, 0.005).translate(bx, by, 0.0015));
  }
  carbon.push(new BoxGeometry(0.15, 0.003, 0.009).translate(0, 0.071, 0.003));

  // Empunhaduras emborrachadas, com o relevo dos dedos.
  const grips = [];
  for (const side of [1, -1]) {
    const path = curve([[0.1, 0.06, -0.012], [0.118, 0.052, -0.012], [0.127, 0.025, -0.012], [0.127, -0.012, -0.012], [0.121, -0.04, -0.012], [0.102, -0.056, -0.012]].map(([a, b, c]) => [side * a, b, c]));
    grips.push(tube(path, 30, 14, (t) => { const k = 0.0145 + 0.0012 * Math.sin(t * 40) * Number(t > 0.2 && t < 0.85); return [k, k * 1.18]; }));
  }

  // Botões com anel; os que ainda não têm sistema ficam apagados.
  const buttons = [];
  for (const b of WHEEL_BUTTONS) {
    const tone = new Color(b.color).multiplyScalar(b.stage ? 0.28 : 1).getHex();
    buttons.push(paint(strip(new CylinderGeometry(0.0062, 0.0066, 0.007, 20).rotateX(Math.PI / 2).translate(b.x, b.y, 0.0035)), tone));
    buttons.push(paint(strip(new CylinderGeometry(0.0088, 0.0092, 0.003, 20).rotateX(Math.PI / 2).translate(b.x, b.y, 0.001)), 0x111214));
  }

  // Seletor giratório: base serrilhada e ponteiro, com o eixo em +Z.
  const knob = [];
  const teeth = 20;
  for (let i = 0; i < teeth; i += 1) {
    const a = (i / teeth) * Math.PI * 2;
    knob.push(paint(strip(new BoxGeometry(0.0028, 0.0024, 0.009).rotateZ(a).translate(Math.cos(a) * 0.0108, Math.sin(a) * 0.0108, 0.005)), 0x202226));
  }
  knob.push(paint(strip(new CylinderGeometry(0.0104, 0.0112, 0.011, 24).rotateX(Math.PI / 2).translate(0, 0, 0.0055)), 0x2a2d32));
  knob.push(paint(strip(new BoxGeometry(0.0022, 0.009, 0.0016).translate(0, 0.0055, 0.0115)), 0xffffff));

  // Borboleta direita, com o eixo de giro perto do centro; a esquerda é espelhada.
  const paddle = new Shape();
  paddle.moveTo(0, 0.012);
  paddle.quadraticCurveTo(0.03, 0.03, 0.062, 0.034);
  paddle.quadraticCurveTo(0.078, 0.02, 0.074, -0.008);
  paddle.quadraticCurveTo(0.05, -0.012, 0.028, -0.008);
  paddle.lineTo(0, -0.012);
  const paddleGeometry = new ExtrudeGeometry(paddle, { depth: 0.003, bevelEnabled: true, bevelSize: 0.001, bevelThickness: 0.001, bevelSegments: 2, curveSegments: 8 });

  return {
    carbon: mergeGeometries(carbon.map(strip)),
    grips: mergeGeometries(grips.map(strip)),
    buttons: mergeGeometries(buttons),
    knob: mergeGeometries(knob),
    paddle: strip(paddleGeometry),
    led: new BoxGeometry(0.0062, 0.0055, 0.003),
    screen: new PlaneGeometry(w, h).translate(x, y, 0.0008),
    face: new PlaneGeometry(0.22, 0.17).translate(0, 0, 0.0006),
  };
}

/**
 * Mão direita com luva, fechada na empunhadura (a esquerda é espelhada). Origem em GRIP, o centro da empunhadura.
 * `index` são o indicador e o médio, que puxam a borboleta: giram em torno de `knuckle`.
 */
export const GRIP = Object.freeze([0.127, 0, -0.012]);
const smooth = (g) => strip(weld(g));

export function buildHand() {
  const finger = (points, r, segments = 12) => tube(curve(points), segments, 9, (t) => { const k = r * (1 - 0.22 * t); return [k, k]; });
  const palm = new SphereGeometry(1, 22, 16).scale(0.0175, 0.043, 0.027).rotateZ(-0.08).translate(0.151, -0.004, -0.011);
  const back = new SphereGeometry(1, 18, 12).scale(0.016, 0.034, 0.024).rotateY(-0.35).translate(0.157, -0.014, 0.002);
  const heel = new SphereGeometry(1, 16, 12).scale(0.02, 0.024, 0.024).translate(0.158, -0.042, 0.008);
  const thumb = finger([[0.158, -0.02, 0.012], [0.146, 0.008, 0.021], [0.129, 0.026, 0.016], [0.115, 0.034, 0.008]], 0.0105);
  const holding = [-0.014, -0.034].map((y, i) => finger([[0.156, y, -0.02], [0.15, y - 0.001, -0.038], [0.128, y - 0.002, -0.042], [0.111, y - 0.002, -0.03], [0.109, y - 0.002, -0.017]], 0.0092 - i * 0.0012));
  const knuckle = [0.153, 0.016, -0.026];
  const pulling = [0.024, 0.006].map((y) => finger([[0.156, y, -0.018], [0.15, y + 0.002, -0.042], [0.126, y + 0.003, -0.054], [0.1, y + 0.002, -0.052]].map((p) => p.map((v, k) => v - knuckle[k])), 0.0095));
  const wrist = [0.164, -0.062, 0.03];
  const joint = finger([[0.158, -0.036, 0.008], [0.161, -0.05, 0.019], wrist], 0.027, 8);
  const ball = new SphereGeometry(0.0225, 16, 12).translate(...wrist);
  const local = (p) => p.map((v, i) => v - GRIP[i]);
  const back0 = GRIP.map((v) => -v);
  return {
    hand: mergeGeometries([palm, back, heel, thumb, ...holding, joint, ball].map(smooth)).translate(...back0),
    fingers: mergeGeometries(pulling.map(smooth)),
    knuckle: local(knuckle),
    /** Onde o antebraço entra na luva. */
    wrist: local(wrist),
  };
}

/** Segmento de braço em tecido, de comprimento 1 ao longo de +Y, com dobras. */
export function buildSleeve(from, to) {
  const path = curve([[0, 0, 0], [0.002, 0.33, 0], [-0.002, 0.66, 0], [0, 1, 0]]);
  return smooth(tube(path, 28, 16, (t) => {
    const k = from + (to - from) * t + 0.0016 * Math.sin(t * 34) + 0.001 * Math.sin(t * 71 + 1);
    return [k, k];
  }));
}

/** Punho da luva, por cima do fim da manga; mesmo referencial do braço (0 a 1 ao longo de +Y). */
export function buildCuff() {
  const path = curve([[0, 0.74, 0], [0, 0.88, 0], [0, 1.02, 0]]);
  return smooth(tube(path, 10, 16, (t) => { const k = 0.0405 - 0.012 * t; return [k, k]; }));
}
