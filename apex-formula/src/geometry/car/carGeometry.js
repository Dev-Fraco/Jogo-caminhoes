import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { plate, ring, rounded, skin, slab, steps, strut, table, tube, weld, wing } from './loft.js';

/**
 * Carenagem original de monoposto, em metros, no referencial de src/config/car.js (+X esquerda, +Z frente, chão em y = 0).
 * Desenho próprio: respeita proporções da categoria, sem copiar carro existente.
 * Devolve uma geometria por material. `detail` de 0 (longe) a 1 (perto).
 */
export function buildCarGeometry({ detail = 1 } = {}) {
  const n = (high, low) => Math.round(low + (high - low) * detail);
  const paint = [];
  const carbon = [];
  const dark = [];
  const metal = [];

  // --- bico e célula do piloto: z → meia-largura, baixo, cima, quadratura, vão do cockpit
  const tub = table([
    [2.74, 0.06, 0.17, 0.235, 2.2, 0], [2.68, 0.095, 0.155, 0.262, 2.4, 0], [2.4, 0.125, 0.145, 0.33, 2.6, 0],
    [2.0, 0.155, 0.135, 0.425, 2.8, 0], [1.55, 0.185, 0.125, 0.515, 3, 0], [1.1, 0.225, 0.105, 0.58, 3.1, 0],
    [0.82, 0.262, 0.09, 0.61, 3.1, 0.01], [0.7, 0.285, 0.085, 0.618, 3, 0.15], [0.45, 0.325, 0.075, 0.622, 2.9, 0.225],
    [0.1, 0.35, 0.07, 0.635, 2.8, 0.235], [-0.18, 0.352, 0.07, 0.665, 2.7, 0.2], [-0.32, 0.345, 0.07, 0.69, 2.6, 0.1],
    [-0.4, 0.335, 0.07, 0.7, 2.6, 0.01], [-0.9, 0.29, 0.07, 0.62, 2.4, 0], [-1.6, 0.16, 0.13, 0.42, 2.2, 0], [-1.95, 0.09, 0.2, 0.34, 2.2, 0],
  ]);
  const around = n(44, 18);
  const tubRing = (z, inset = 0) => {
    const [w, y0, y1, square, open] = tub(z);
    return ring({ w: w - inset, y0: y0 + inset, y1, z, square, open: Math.max(1e-6, open - inset * 0.3) }, around);
  };
  const zs = [...steps(2.74, 2.6, n(5, 2)), ...steps(2.5, 0.9, n(14, 6)), ...steps(0.82, -0.42, n(22, 9)), ...steps(-0.6, -1.95, n(8, 4))];
  paint.push(weld(skin(zs.map((z) => tubRing(z)), { closed: false, capStart: true })));
  // Interior do cockpit: a borda dobra para dentro e desce.
  const inside = steps(0.8, -0.38, n(18, 8)).map((z) => {
    const [w, , y1, , open] = tub(z);
    const o = Math.max(0.006, open);
    const deep = Math.min(0.42, o * 2.4);
    const h = tubRing(z)[0][1];
    return [[o, h], [o - 0.012, h - 0.012], [o * 0.93, h - deep * 0.35], [o * 0.8, y1 - deep * 0.85], [0, y1 - deep], [-o * 0.8, y1 - deep * 0.85], [-o * 0.93, h - deep * 0.35], [-o + 0.012, h - 0.012], [-o, h]]
      .map(([x, y]) => [Math.min(w, x), y, z]);
  });
  dark.push(skin(inside, { closed: false, flip: true }));
  // Proteção acolchoada em volta da cabeça.
  const pad = new CatmullRomCurve3([[0.235, 0.24], [0.225, -0.02], [0.17, -0.22], [0, -0.3], [-0.17, -0.22], [-0.225, -0.02], [-0.235, 0.24]]
    .map(([x, z]) => new Vector3(x, tubRing(z)[0][1] + 0.012, z)));
  dark.push(tube(pad, n(30, 12), n(10, 6), () => [0.035, 0.026]));

  // --- tomada de ar e tampa do motor
  const cover = table([
    [-0.2, 0.1, 0.72, 0.945, 2.3], [-0.3, 0.135, 0.68, 0.965, 2.4], [-0.5, 0.17, 0.55, 0.95, 2.3], [-0.85, 0.185, 0.38, 0.86, 2.1],
    [-1.25, 0.165, 0.28, 0.7, 2.0], [-1.65, 0.12, 0.24, 0.53, 2.0], [-2.02, 0.07, 0.25, 0.4, 2.0],
  ]);
  const coverZ = [...steps(-0.2, -0.5, n(8, 3)), ...steps(-0.62, -2.02, n(14, 6))];
  const coverRing = (z, k = 1) => {
    const [w, y0, y1, square] = cover(z);
    const mid = (y0 + y1) / 2;
    return ring({ w: w * k, y0: mid + (y0 - mid) * k, y1: mid + (y1 - mid) * k, z, square }, n(28, 12));
  };
  paint.push(skin(coverZ.map((z) => coverRing(z)), { capEnd: true }));
  // Boca da tomada de ar: parede fina e fundo escuro.
  const mouth = [coverRing(-0.2), coverRing(-0.2, 0.86), coverRing(-0.34, 0.68)];
  dark.push(skin(mouth, { capEnd: true, flip: true }));
  // Barbatana sobre a tampa do motor.
  paint.push(plate([[-0.75, 0.84], [-1.15, 0.86], [-1.9, 0.72], [-2.06, 0.62], [-2.02, 0.37], [-1.5, 0.52]], 0, 0.012));

  // --- laterais: entrada alta, recorte embaixo, descida até o difusor
  const pod = table([
    // z, centro x, meia-largura, baixo, cima, quadratura, barriga, inclinação
    [0.62, 0.545, 0.2, 0.33, 0.555, 4.2, 3.2, 0.05], [0.5, 0.55, 0.222, 0.285, 0.575, 3.8, 3, 0.1], [0.2, 0.545, 0.25, 0.2, 0.575, 3.2, 2.6, 0.18],
    [-0.2, 0.515, 0.26, 0.13, 0.545, 2.9, 2.4, 0.2], [-0.65, 0.45, 0.25, 0.1, 0.47, 2.7, 2.4, 0.16], [-1.1, 0.35, 0.21, 0.1, 0.36, 2.6, 2.4, 0.1],
    [-1.5, 0.23, 0.15, 0.13, 0.28, 2.4, 2.4, 0.05], [-1.78, 0.15, 0.08, 0.17, 0.25, 2.2, 2.2, 0],
  ]);
  const podRing = (z, k = 1, dz = 0) => {
    const [x, w, y0, y1, square, belly, lean] = pod(z);
    const mid = (y0 + y1) / 2;
    return ring({ x, w: w * k, y0: mid + (y0 - mid) * k, y1: mid + (y1 - mid) * k, z: z + dz, square, belly, lean }, n(32, 14));
  };
  const podZ = [...steps(0.62, 0.38, n(6, 2)), ...steps(0.28, -1.78, n(18, 8))];
  for (const side of [1, -1]) {
    const flip = side < 0;
    const place = (r) => r.map(([x, y, z]) => [x * side, y, z]);
    paint.push(skin(podZ.map((z) => place(podRing(z))), { capEnd: true, flip }));
    dark.push(skin([podRing(0.62), podRing(0.62, 0.88), podRing(0.62, 0.7, -0.2)].map(place), { capEnd: true, flip: !flip }));
  }

  // --- assoalho, com borda recortada e difusor subindo atrás
  const edge = [[0.3, 1.18], [0.5, 1.02], [0.66, 0.8], [0.76, 0.5], [0.775, 0.1], [0.77, -0.5], [0.755, -0.78], [0.7, -0.9], [0.62, -1.05], [0.545, -1.2], [0.53, -1.55], [0.52, -1.98]];
  const floorY = (x, z) => 0.066 + (z < -1.15 ? (-1.15 - z) ** 1.6 * 0.24 : 0) + (z > 0.75 ? (z - 0.75) * 0.06 : 0);
  // Tiras ao longo do carro para o difusor poder curvar.
  const strips = steps(1.18, -1.98, n(26, 12));
  const widthAt = table(edge.map(([x, z]) => [z, x]));
  const under = (d) => strips.map((z) => steps(-1, 1, 8).map((u) => [u * widthAt(z)[0], floorY(0, z) - d, z]));
  carbon.push(skin(under(0), { closed: false }), skin(under(0.018), { closed: false, flip: true }));
  for (const side of [1, -1]) {
    carbon.push(skin(strips.map((z) => [[side * widthAt(z)[0], floorY(0, z), z], [side * widthAt(z)[0], floorY(0, z) - 0.018, z]]), { closed: false, flip: side < 0 }));
    // Aba da borda do assoalho e defletores da entrada.
    carbon.push(plate([[0.42, 0.066], [0.42, 0.098], [-0.72, 0.112], [-0.78, 0.066]], side * 0.765, 0.006));
    for (const [x, h, z0] of [[0.36, 0.17, 1.14], [0.46, 0.155, 1.04], [0.56, 0.14, 0.92]]) {
      carbon.push(plate([[z0, 0.06], [z0 - 0.04, 0.06 + h], [z0 - 0.34, 0.06 + h * 0.75], [z0 - 0.5, 0.06]], side * x, 0.007, (z) => side * (z0 - z) * 0.12));
    }
    // Paredes do difusor.
    for (const x of [0.52, 0.32, 0.14]) carbon.push(plate([[-1.2, 0.05], [-1.2, 0.07], [-1.98, 0.245], [-1.98, 0.07]], side * x, 0.007));
  }
  carbon.push(slab([[0.14, 1.25], [0.15, -1.5], [-0.15, -1.5], [-0.14, 1.25]], () => 0.05, 0.008)); // prancha

  // --- asa dianteira: quatro elementos que torcem e descem para as pontas
  const half = 0.93;
  const spans = [...steps(-half, half, n(28, 12))];
  const elements = [
    { z: 2.93, chord: 0.24, y: 0.085, angle: 0.05, tip: 0.0 },
    { z: 2.72, chord: 0.17, y: 0.112, angle: 0.3, tip: -0.02 },
    { z: 2.575, chord: 0.15, y: 0.165, angle: 0.48, tip: -0.05 },
    { z: 2.45, chord: 0.135, y: 0.235, angle: 0.62, tip: -0.08 },
  ];
  elements.forEach((e, k) => {
    const at = (x) => {
      const u = Math.abs(x) / half;
      const inner = Math.max(0, 1 - Math.abs(x) / 0.3); // perto do bico os flaps afundam e encontram a carenagem
      return {
        z: e.z - 0.2 * u ** 1.6, y: e.y + 0.05 * Math.sin(Math.PI * Math.min(1, u)) * (k ? 1 : 0.5) + e.tip * u ** 2 + inner * (k ? -0.02 : 0.055),
        chord: e.chord * (1 - 0.22 * u ** 2), angle: e.angle * (1 - 0.45 * u ** 2), thickness: 0.09, camber: 0.07,
      };
    };
    // A lâmina principal passa inteira sob o bico; os flaps são duas metades.
    const pieces = k ? [spans.filter((x) => x < -0.1), spans.filter((x) => x > 0.1)] : [spans];
    for (const xs of pieces) (k === 0 || k === 3 ? paint : carbon).push(wing(xs, at, n(9, 5)));
  });
  for (const side of [1, -1]) {
    paint.push(plate(rounded([[2.79, 0.06], [2.77, 0.13], [2.62, 0.215], [2.36, 0.25], [2.2, 0.235], [2.2, 0.075], [2.3, 0.055]], n(4, 1)), side * half, 0.01, (z, y) => side * ((y - 0.06) * 0.12 + (2.79 - z) * 0.1)));
    carbon.push(slab([[side * 0.9, 2.74], [side * 1.0, 2.6], [side * 1.0, 2.2], [side * 0.93, 2.2]], () => 0.06, 0.007));
    // Suportes entre o bico e a lâmina principal.
    carbon.push(plate([[2.72, 0.2], [2.88, 0.1], [2.72, 0.09], [2.5, 0.2]], side * 0.085, 0.01));
  }

  // --- asa traseira: lâmina, flap e laterais que se curvam para dentro no topo
  const rearSpan = steps(-0.475, 0.475, n(16, 8));
  const bow = (x) => 0.035 * (Math.abs(x) / 0.475) ** 2.5;
  paint.push(wing(rearSpan, (x) => ({ z: -1.98, y: 0.775 + bow(x), chord: 0.27, angle: 0.2, thickness: 0.09, camber: 0.09 }), n(10, 5)));
  const beam = (y, z, chord, angle) => wing(steps(-0.44, 0.44, n(8, 4)), (x) => ({ z, y: y + 0.05 * (1 - Math.abs(x) / 0.44), chord, angle, thickness: 0.09, camber: 0.1 }), n(8, 4));
  carbon.push(beam(0.4, -2.0, 0.17, 0.3), beam(0.445, -2.13, 0.13, 0.62));
  for (const side of [1, -1]) {
    const curl = (z, y) => -side * Math.max(0, y - 0.78) ** 2 * 3.2 - side * Math.max(0, 0.5 - y) * 0.16;
    const contour = [[-2.0, 0.36], [-1.93, 0.52], [-1.915, 0.72], [-1.95, 0.88], [-2.05, 0.955], [-2.2, 0.97], [-2.38, 0.965], [-2.425, 0.9], [-2.415, 0.75], [-2.36, 0.6], [-2.27, 0.47], [-2.17, 0.36]];
    paint.push(plate(rounded(contour, n(4, 1)), side * 0.49, 0.012, curl));
  }
  for (const x of [0.055, -0.055]) carbon.push(plate([[-1.85, 0.36], [-1.92, 0.6], [-2.0, 0.83], [-2.08, 0.845], [-2.12, 0.8], [-2.02, 0.58], [-1.98, 0.34]], x, 0.012));

  // Flap móvel (DRS): peça separada, com o eixo de giro no bordo de fuga.
  const flapAt = (x) => ({ z: -2.235, y: 0.845 + bow(x), chord: 0.17, angle: 0.72, thickness: 0.09, camber: 0.09 });
  const flap = wing(rearSpan, flapAt, n(10, 5));

  // --- estrutura traseira de impacto e luz
  carbon.push(skin([[-1.95, 0.07, 0.24, 0.36], [-2.2, 0.055, 0.26, 0.35], [-2.42, 0.045, 0.275, 0.345]].map(([z, w, y0, y1]) => ring({ w, y0, y1, z, square: 4 }, 12)), { capEnd: true }));
  const light = new BoxGeometry(0.06, 0.045, 0.012).translate(0, 0.31, -2.425);

  // --- halo
  const halo = [];
  const hoop = new CatmullRomCurve3([[0.29, 0.665, -0.3], [0.29, 0.8, -0.16], [0.262, 0.865, 0.1], [0.19, 0.885, 0.36], [0.085, 0.87, 0.55], [0, 0.862, 0.6], [-0.085, 0.87, 0.55], [-0.19, 0.885, 0.36], [-0.262, 0.865, 0.1], [-0.29, 0.8, -0.16], [-0.29, 0.665, -0.3]].map((p) => new Vector3(...p)));
  halo.push(tube(hoop, n(56, 22), n(12, 7), () => [0.026, 0.026]));
  const post = new CatmullRomCurve3([[0, 0.865, 0.6], [0, 0.78, 0.68], [0, 0.6, 0.79]].map((p) => new Vector3(...p)));
  halo.push(tube(post, n(12, 5), n(10, 6), (t) => [0.022 + 0.02 * t, 0.016]));

  // --- espelhos, câmera sobre a tomada de ar, antena
  for (const side of [1, -1]) {
    const m = weld(new SphereGeometry(1, n(16, 8), n(10, 6)));
    m.scale(0.085, 0.034, 0.045).translate(side * 0.5, 0.69, 0.5);
    paint.push(m);
    carbon.push(strut([side * 0.31, 0.6, 0.5], [side * 0.45, 0.68, 0.5], 0.035, 0.012), strut([side * 0.5, 0.57, 0.46], [side * 0.505, 0.67, 0.49], 0.03, 0.012));
    metal.push(new BoxGeometry(0.135, 0.045, 0.004).translate(side * 0.5, 0.69, 0.4545));
  }
  carbon.push(ringBox(0.12, 0.045, 0.09, 0, 1.005, -0.36), strut([0.0, 0.95, -0.36], [0.001, 0.99, -0.36], 0.05, 0.03));

  // --- corpo do piloto
  const driver = { helmet: helmet(n), suit: [], visor: null };
  driver.suit.push(skin([[-0.28, 0.17, 0.42, 0.6], [-0.1, 0.21, 0.34, 0.6], [0.12, 0.17, 0.32, 0.52]].map(([z, w, y0, y1]) => ring({ w, y0, y1, z, square: 2.4 }, 16)), { capStart: true, capEnd: true }));
  // Braços e volante simples, para os carros vistos de longe; o do jogador usa CockpitView.
  const arms = [];
  for (const side of [1, -1]) {
    const arm = new CatmullRomCurve3([[side * 0.19, 0.53, -0.08], [side * 0.215, 0.44, 0.12], [side * 0.13, 0.52, 0.32]].map((p) => new Vector3(...p)));
    arms.push(tube(arm, 10, 8, () => [0.042, 0.042]));
  }
  const wheel = [ringBox(0.25, 0.13, 0.028, 0, 0, 0), ringBox(0.05, 0.05, 0.12, 0, 0, 0.07)];

  return {
    paint: merge(paint), carbon: merge(carbon), dark: merge(dark), metal: merge(metal), halo: merge(halo), light,
    flap: merge([flap]), flapPivot: [0, 0.96, -2.36], helmet: merge([driver.helmet.shell]), visor: driver.helmet.visor, suit: merge(driver.suit), arms: merge(arms),
    steering: merge(wheel), steeringAt: [0, 0.585, 0.395],
  };
}

function helmet(n) {
  const profile = table([
    // y (local), meia-largura, frente, trás
    [-0.125, 0.085, 0.09, -0.08], [-0.1, 0.105, 0.125, -0.11], [-0.04, 0.122, 0.148, -0.135], [0.02, 0.127, 0.14, -0.145], [0.075, 0.112, 0.112, -0.132], [0.115, 0.078, 0.07, -0.092], [0.134, 0.02, 0.015, -0.03],
  ]);
  const center = [0, 0.72, -0.05];
  const level = (y, grow = 0, from = 0, to = 2 * Math.PI, count = n(28, 14)) => {
    const [w, front, back] = profile(y);
    return Array.from({ length: count }, (_, i) => {
      const a = from + ((to - from) * i) / (to - from > 6.2 ? count : count - 1);
      const c = Math.cos(a);
      return [center[0] + Math.sin(a) * (w + grow), center[1] + y, center[2] + (c > 0 ? c * (front + grow) : -c * (back - grow))];
    });
  };
  const shell = skin(steps(-0.125, 0.134, n(16, 8)).map((y) => level(y)), { capStart: true, capEnd: true });
  const visor = skin(steps(-0.028, 0.05, 4).map((y) => level(y, 0.003, -1.25, 1.25, n(18, 9))), { closed: false });
  return { shell, visor };
}

function ringBox(w, h, d, x, y, z) {
  const at = (dz, k) => ring({ x, w: (w / 2) * k, y0: y - (h / 2) * k, y1: y + (h / 2) * k, z: z + dz, square: 4 }, 16);
  return skin([at(d / 2, 0.9), at(d / 2 - 0.006, 1), at(-d / 2 + 0.006, 1), at(-d / 2, 0.9)], { capStart: true, capEnd: true });
}

/** Junta as peças mantendo só posição e normal, e vira para fora as que saíram com as faces invertidas. */
function merge(parts) {
  return mergeGeometries(parts.map((p) => {
    const g = p.index ? p.clone() : mergeVertices(p.clone());
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (signedVolume(g) < 0) {
      const { array } = g.index;
      for (let i = 0; i < array.length; i += 3) [array[i], array[i + 1]] = [array[i + 1], array[i]];
      g.computeVertexNormals();
    }
    return g.toNonIndexed();
  }));
}

/** Volume com sinal em relação ao centro da peça: negativo quando as faces olham para dentro. */
function signedVolume(g) {
  const p = g.getAttribute('position');
  const { array } = g.index;
  const [a, b, c, center] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < p.count; i += 1) center.add(a.fromBufferAttribute(p, i));
  center.divideScalar(p.count);
  let sum = 0;
  for (let i = 0; i < array.length; i += 3) {
    a.fromBufferAttribute(p, array[i]).sub(center);
    b.fromBufferAttribute(p, array[i + 1]).sub(center);
    c.fromBufferAttribute(p, array[i + 2]).sub(center);
    sum += a.dot(b.cross(c));
  }
  return sum;
}

/** Braços de suspensão de um canto, com a origem na fixação interna. `side` 1 = esquerda. */
export function buildSuspension(front, side, { hub, inner }) {
  const s = side;
  const out = Math.abs(hub[0]) - Math.abs(inner[0]);
  const parts = front
    ? [
      strut([0, 0.09, 0.2], [s * out, 0.11, 0.02], 0.05, 0.014), strut([0, 0.07, -0.34], [s * out, 0.11, -0.02], 0.05, 0.014),
      strut([0, -0.11, 0.16], [s * out, -0.12, 0.02], 0.055, 0.015), strut([0, -0.13, -0.36], [s * out, -0.12, -0.02], 0.055, 0.015),
      strut([0, 0.13, -0.05], [s * (out - 0.05), -0.09, 0], 0.032, 0.018), strut([0, 0.0, 0.17], [s * out, -0.02, 0.12], 0.04, 0.013),
    ]
    : [
      strut([0, 0.05, 0.38], [s * out, 0.12, 0.02], 0.055, 0.015), strut([0, 0.04, -0.12], [s * out, 0.12, -0.03], 0.055, 0.015),
      strut([0, -0.12, 0.36], [s * out, -0.12, 0.02], 0.06, 0.016), strut([0, -0.1, -0.14], [s * out, -0.12, -0.03], 0.06, 0.016),
      strut([0, 0.1, 0.12], [s * (out - 0.06), -0.08, 0], 0.03, 0.018), strut([0, 0, 0], [s * out, 0, 0], 0.045, 0.045),
    ];
  return merge(parts);
}

/** Tambor de freio e tomada de ar, fixos na manga de eixo (não giram). Eixo da roda em +Y, como em WheelFactory. */
export function buildUpright(width) {
  const drum = new CylinderGeometry(0.2, 0.205, width * 0.55, 28).translate(0, -width * 0.18, 0);
  const lid = new CylinderGeometry(0.205, 0.17, 0.03, 28).translate(0, -width * 0.18 - width * 0.29, 0);
  return merge([drum, lid]);
}
