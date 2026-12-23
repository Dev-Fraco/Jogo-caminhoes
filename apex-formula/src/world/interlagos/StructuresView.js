import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, RepeatWrapping } from 'three';
import { SPONSORS } from '../../config/sponsors.js';
import { makeDrawing, seededRandom } from '../../render/textures.js';
import { buildWalls } from '../../track/walls.js';

const ROWS = 8; // faixas do atlas de painéis: 1 de concreto + 7 marcas

function toGeometry({ positions, uvs, colors, indices }) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setAttribute('uv', new BufferAttribute(uvs, 2));
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.setIndex(new BufferAttribute(indices, 1));
  g.computeVertexNormals();
  return g;
}

/** Painéis de 8 × 1 m: concreto pintado na primeira faixa e uma marca em cada uma das outras. */
function drawPanels(g, w, h) {
  const random = seededRandom(5);
  const row = h / ROWS;
  g.fillStyle = '#d9d8d2';
  g.fillRect(0, 0, w, row);
  for (let i = 0; i < 90; i += 1) {
    g.fillStyle = `rgb(70 66 58 / ${random() * 0.12})`;
    g.fillRect(random() * w, random() * row * 0.6, 2 + random() * 26, row);
  }
  g.fillStyle = 'rgb(60 58 52 / 55%)';
  for (const x of [0, 0.25, 0.5, 0.75]) g.fillRect(x * w, 0, 3, row);
  g.textBaseline = 'middle';
  SPONSORS.forEach(({ name, tag, back, ink, mark }, i) => {
    const y = (i + 1) * row;
    g.fillStyle = back;
    g.fillRect(0, y, w, row);
    g.fillStyle = mark;
    const [cx, cy, r] = [row * 0.72, y + row / 2, row * 0.27];
    g.beginPath();
    if (i % 3 === 0) g.arc(cx, cy, r, 0, Math.PI * 2);
    else if (i % 3 === 1) { g.moveTo(cx - r, cy + r); g.lineTo(cx, cy - r); g.lineTo(cx + r, cy + r); }
    else { g.moveTo(cx - r * 1.2, cy + r * 0.8); g.lineTo(cx - r * 0.3, cy - r * 0.8); g.lineTo(cx + r * 1.2, cy - r * 0.8); g.lineTo(cx + r * 0.3, cy + r * 0.8); }
    g.fill();
    g.fillStyle = ink;
    g.font = `italic 800 ${row * 0.68}px "Helvetica Neue", Arial, sans-serif`;
    g.fillText(name, row * 1.35, cy + row * 0.03, w * 0.56);
    g.font = `600 ${row * 0.34}px "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'right';
    g.fillText(tag, w - row * 0.4, cy + row * 0.06, w * 0.24);
    g.textAlign = 'left';
  });
}

/** 4 m de barreira: pilhas de pneus com uma cinta pintada na frente. */
function drawTyres(g, w, h) {
  g.fillStyle = '#0c0c0d';
  g.fillRect(0, 0, w, h);
  const across = 7;
  const [tw, th] = [w / across, h / 4];
  for (let c = 0; c < across; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      const shade = 34 + ((c * 13 + r * 29) % 18);
      const grad = g.createLinearGradient(c * tw, 0, (c + 1) * tw, 0);
      grad.addColorStop(0, '#0b0b0c');
      grad.addColorStop(0.45, `rgb(${shade} ${shade} ${shade + 2})`);
      grad.addColorStop(1, '#0b0b0c');
      g.fillStyle = grad;
      g.beginPath();
      g.roundRect(c * tw + 1, r * th + 1.5, tw - 2, th - 3, th * 0.3);
      g.fill();
    }
  }
  const colors = ['#e4e2d8', '#1f7a4b', '#e4e2d8', '#d9b01c'];
  colors.forEach((color, i) => {
    g.fillStyle = color;
    g.fillRect((i * w) / 4, h * 0.3, w / 4, h * 0.36);
  });
  g.fillStyle = 'rgb(0 0 0 / 25%)';
  for (let i = 0; i < 8; i += 1) g.fillRect((i * w) / 8, h * 0.3, 2, h * 0.36);
}

/** Malha de arame de 50 cm desenhada mais grossa que a real, para não sumir. */
function drawMesh(g, w, h) {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = 'rgb(150 156 160)';
  g.lineWidth = w / 42;
  for (let i = -8; i <= 16; i += 1) {
    g.beginPath();
    g.moveTo((i * w) / 8, 0);
    g.lineTo((i * w) / 8 + w, h);
    g.moveTo((i * w) / 8, 0);
    g.lineTo((i * w) / 8 - w, h);
    g.stroke();
  }
  g.fillStyle = 'rgb(120 126 130)';
  g.fillRect(0, 0, w, h / 24);
}

/** Quatro fileiras de 16 lugares, com alguns vazios. */
function drawCrowd(g, w, h) {
  const random = seededRandom(77);
  const [cw, ch] = [w / 16, h / 4];
  const shirts = ['#d8a312', '#1f7f46', '#c62d2d', '#e9e6dd', '#25477f', '#d8a312', '#30343a', '#e8e4da', '#6b3f8c', '#e0672c'];
  const skins = ['#8d5a3b', '#c68f65', '#e0b08a', '#5e3b28', '#b07a52'];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 16; c += 1) {
      if (random() < 0.16) continue;
      const cx = (c + 0.5 + (random() - 0.5) * 0.2) * cw;
      const foot = (r + 1) * ch;
      const tall = ch * (0.78 + random() * 0.18);
      g.fillStyle = shirts[Math.floor(random() * shirts.length)];
      g.beginPath();
      g.roundRect(cx - cw * 0.4, foot - tall * 0.74, cw * 0.8, tall * 0.74, [cw * 0.25, cw * 0.25, 0, 0]);
      g.fill();
      g.fillStyle = skins[Math.floor(random() * skins.length)];
      g.beginPath();
      g.ellipse(cx, foot - tall * 0.85, cw * 0.2, tall * 0.13, 0, 0, Math.PI * 2);
      g.fill();
      if (random() < 0.45) {
        g.fillStyle = shirts[Math.floor(random() * shirts.length)];
        g.fillRect(cx - cw * 0.22, foot - tall, cw * 0.44, tall * 0.11);
      }
    }
  }
}

/** Um módulo de fachada de 3 × 3 m com janela; a cor vem de cada prédio. */
function drawFacade(g, w, h) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#c9c9c9';
  g.fillRect(0, h * 0.94, w, h * 0.06);
  g.fillStyle = '#8b8b8b';
  g.fillRect(w * 0.24, h * 0.24, w * 0.52, h * 0.44);
  g.fillStyle = '#39434b';
  g.fillRect(w * 0.27, h * 0.27, w * 0.22, h * 0.38);
  g.fillRect(w * 0.51, h * 0.27, w * 0.22, h * 0.38);
}

/** Desenho de muros, grades, arquibancadas, prédios e publicidade. */
export class StructuresView {
  constructor({ walls, structures, quality }) {
    this.object = new Group();
    const { anisotropy } = quality;
    const small = quality.textureSize <= 512;
    const drawing = (w, h, draw, repeat = true) => {
      const t = makeDrawing(small ? w / 2 : w, small ? h / 2 : h, draw, { anisotropy });
      if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
      return t;
    };
    const panels = drawing(2048, 2048, drawPanels, false);
    const standard = (options) => new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, ...options });
    const panelMaterial = standard({ map: panels, roughness: 0.7 });
    const materials = {
      concrete: panelMaterial,
      banners: panelMaterial,
      tyres: standard({ map: drawing(512, 128, drawTyres), roughness: 0.9 }),
      mesh: standard({ map: drawing(256, 256, drawMesh), transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.6 }),
      posts: standard({ color: 0x8d9498, roughness: 0.5, metalness: 0.4 }),
      solid: standard({}),
      facade: standard({ map: drawing(256, 256, drawFacade) }),
      roofs: standard({ roughness: 0.95 }),
      glass: standard({ color: 0x1b2a35, roughness: 0.08, metalness: 0.6, envMapIntensity: 3 }),
      crowd: standard({ map: drawing(1024, 512, drawCrowd), alphaTest: 0.5, side: DoubleSide, roughness: 1 }),
    };
    const casts = new Set(['concrete', 'tyres', 'posts', 'solid', 'facade']);
    for (const [name, arrays] of Object.entries({ ...buildWalls(walls, ROWS), ...structures })) {
      const mesh = new Mesh(toGeometry(arrays), materials[name]);
      mesh.name = name;
      mesh.castShadow = casts.has(name);
      mesh.receiveShadow = name !== 'mesh';
      if (name === 'mesh') mesh.renderOrder = 2;
      this.object.add(mesh);
    }
  }
}
