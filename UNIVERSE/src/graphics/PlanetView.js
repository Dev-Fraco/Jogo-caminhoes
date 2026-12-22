/**
 * Representação próxima de um astro sólido: blocos do quadtree + nuvens + atmosfera.
 * A câmera está sempre na origem da cena; o grupo só gira e cada bloco recebe (centro − câmera),
 * calculado em double. É a Origem Móvel aplicada à superfície.
 */
import * as THREE from 'three';
import { ATMOSPHERES } from '../data/atmospheres.js';
import { buildChunk, chunkIndices, selectChunks } from '../celestial/PlanetQuadtree.js';
import { FACES } from '../celestial/terrain/cube.js';
import { tileKey } from '../celestial/terrain/tiles.js';
import { dot, length, mulMV, smoothstep } from '../core/vec3.js';
import { CloudVolume } from './CloudVolume.js';
import { buildTransmittance } from './transmittance.js';
import { TILE_BYTES, loadTexture, loadTileTexture, reliefTexture, solidTexture, terrainSource, textureBytes } from './assets.js';
import { cloudFragment, cloudVertex, surfaceFragment, surfaceVertex } from './shaders/surface.glsl.js';
import { atmosphereFragment, atmosphereVertex } from './shaders/atmosphere.glsl.js';

export const CLOUD_ALTITUDE = 5000;
const CLOUD_SHIFT = -0.0514;
/** Mapas globais equirretangulares: [uniforme, arquivo, tipo]. Cor e relevo vêm em blocos. */
const TEXTURES = {
  earth: [['uNight', 'earth-night', 'mask'], ['uClouds', 'earth-clouds', 'mask']],
  moon: [], mars: [], mercury: [],
};
/** Refaz a sombra do relevo quando o Sol se moveu mais que isto (cosseno de 1°). */
const RESHADE = Math.cos(Math.PI / 180);
export const hasDetailedView = (id) => id in TEXTURES;

export class PlanetView {
  constructor(body, { renderer, streaming, profile, field, relief }) {
    Object.assign(this, { body, renderer, streaming, profile, field, relief });
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    this.meshes = new Map();
    this.pool = [];
    this.index = new THREE.BufferAttribute(chunkIndices(profile.chunkGrid), 1);
    this.sun = null;
    this.#materials();
  }

  #materials() {
    const { body, profile, field: { shape } } = this;
    const atm = body.atmosphere ? ATMOSPHERES[body.atmosphere] : null;
    this.atm = atm;
    this.fallback = { uNight: solidTexture(0, 0, 0), uClouds: solidTexture(0, 0, 0), uColor: solidTexture(70, 70, 70, true), uRelief: solidTexture(128, 128, 255) };
    const u = this.uniforms = {
      uSun: { value: new THREE.Vector3(1, 0, 0) }, uToFixed: { value: new THREE.Matrix3() },
      uSunE: { value: 20 }, uTone: { value: body.tone ?? 1 }, uSkyTint: { value: new THREE.Vector3(...(atm?.skyTint ?? [0, 0, 0])) }, uRadiusM: { value: body.radius }, uFlat: { value: 1 / (1 - shape.f) ** 2 },
      uNight: { value: this.fallback.uNight }, uClouds: { value: this.fallback.uClouds },
      uColor: { value: this.fallback.uColor }, uRelief: { value: this.fallback.uRelief },
      uColorUV: { value: new THREE.Vector4(0, 0, 1, 0) }, uReliefUV: { value: new THREE.Vector4(0, 0, 1, 0) }, uFace: { value: new THREE.Matrix3() },
    };
    const defines = { NOISE_OCTAVES: profile.noiseOctaves };
    if (atm) {
      this.transmittance = buildTransmittance(atm, body.radius / 1e3);
      const { data, width, height } = this.transmittance;
      const half = new Uint16Array(data.length);
      for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
      const lut = new THREE.DataTexture(half, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
      lut.minFilter = lut.magFilter = THREE.LinearFilter;
      lut.needsUpdate = true;
      this.shellKm = shape.a / 1e3 + atm.height;
      Object.assign(u, {
        uTrans: { value: lut }, uAtmH: { value: atm.height },
        uCamKm: { value: new THREE.Vector3() }, uCamH: { value: 0 }, uRadiusKm: { value: shape.a / 1e3 }, uGroundKm: { value: shape.a / 1e3 }, uShellKm: { value: this.shellKm }, uStretch: { value: shape.stretch },
        uRayleigh: { value: new THREE.Vector3(...atm.rayleigh) }, uOzone: { value: new THREE.Vector3(...atm.ozone) },
        uRayH: { value: atm.rayleighH }, uMieS: { value: atm.mieScattering }, uMieE: { value: atm.mieExtinction },
        uMieH: { value: atm.mieH }, uMieG: { value: atm.mieG }, uOzC: { value: atm.ozoneCenter }, uOzW: { value: atm.ozoneWidth },
      });
      // O mapa de nuvens é de um dia qualquer, não a meteorologia atual; o giro deixa Alcântara parcialmente nublada.
      u.uCloudShift = { value: CLOUD_SHIFT };
      Object.assign(defines, { HAS_ATMOSPHERE: 1, SCATTER_STEPS: profile.aerialSteps });
      if (profile.cloudShadows) defines.CLOUD_SHADOWS = 1;
    }
    this.surfaceMaterial = new THREE.ShaderMaterial({ vertexShader: surfaceVertex, fragmentShader: surfaceFragment, uniforms: u, defines });
    if (body.soil) {
      defines.HAS_SOIL = 1; this.soil = [];
      for (const [uniform, file] of [['uSoil', 'ground-soil'], ['uWide', 'ground-wide'], ['uRock', 'ground-rock']]) {
        const flat = solidTexture(128, 128, 128); this.soil.push(flat); u[uniform] = { value: flat };
        loadTexture(this.renderer, file, 'rgb').then((t) => { if (this.gone) t.dispose(); else { this.soil.push(t); u[uniform].value = t; } }, (e) => console.warn(e.message));
      }
    }
    if (!atm) return;
    if (body.ocean) defines.HAS_OCEAN = 1;

    const above = (shape.a + CLOUD_ALTITUDE) / shape.a;
    this.cloudUniforms = { ...u, uBelow: { value: 0 }, uNear: { value: 0 }, uNearRange: { value: profile.cloudRange ?? 1 } };
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128),
      new THREE.ShaderMaterial({ vertexShader: cloudVertex, fragmentShader: cloudFragment, uniforms: this.cloudUniforms, defines: { SCATTER_STEPS: profile.aerialSteps }, transparent: true, depthWrite: false }));
    this.clouds.geometry.rotateX(Math.PI / 2);         // polos do three (Y) → eixo Z do corpo
    this.cloudScale = [shape.a * above, shape.a * above, shape.b * above];
    this.atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), new THREE.ShaderMaterial({
      vertexShader: atmosphereVertex, fragmentShader: atmosphereFragment, uniforms: u, defines: { SCATTER_STEPS: profile.atmosphereSteps },
      side: THREE.BackSide, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }));
    if (!body.clouds) { this.clouds.geometry.dispose(); this.clouds.material.dispose(); this.clouds = null; }
    if (this.clouds && profile.cloudSteps) { this.volume = new CloudVolume(this.renderer, profile, u, this.relief); this.group.add(this.volume.mesh); }
    this.shellMeters = this.shellKm * 1.03e3;
    this.atmosphere.renderOrder = 1;                   // depois do solo, antes das nuvens
    if (this.clouds) this.clouds.renderOrder = 2;
    for (const m of [this.clouds, this.atmosphere].filter(Boolean)) { m.matrixAutoUpdate = false; m.frustumCulled = false; this.group.add(m); }
  }

  /** Publica a demanda de texturas para o tier pedido pelo WorldStreamer. */
  requestTextures(tier, priority) {
    const id = this.body.id, wanted = [];
    for (const [, file, kind] of TEXTURES[id]) {
      const sizes = [1024, this.profile.textureSize];
      const pick = tier >= 2 ? sizes : sizes.slice(0, 1);
      for (const w of pick) {
        const name = `${file}-${w}`;
        wanted.push({ id: `tex:${name}`, priority: priority + (w === sizes[0] ? 1e4 : 0), bytes: textureBytes(w, kind),
          load: () => loadTexture(this.renderer, name, kind), dispose: (t) => t.dispose() });
      }
    }
    this.streaming.demand(`tex:${id}`, tier > 0 ? wanted : []);
  }
  /**
   * Aponta os uniformes para a melhor textura pronta. Chamar DEPOIS de streaming.update():
   * antes, o quadro poderia usar uma textura que acabou de ser descartada.
   */
  bindTextures() {
    for (const [uniform, file] of TEXTURES[this.body.id]) {
      const sizes = [1024, this.profile.textureSize];
      const best = sizes.map((w) => this.streaming.get(`tex:${file}-${w}`)).filter(Boolean).at(-1);
      this.uniforms[uniform].value = best ?? this.fallback[uniform];
    }
    for (const m of this.meshes.values()) this.#bindTiles(m, m.userData.node, m.userData.tile);
  }
  /** O mínimo para desenhar: mapas de 1.024 px e a cor das seis faces. */
  basicTexturesReady() {
    return TEXTURES[this.body.id].every(([, file]) => this.streaming.isReady(`tex:${file}-1024`))
      && [0, 1, 2, 3, 4, 5].every((f) => this.streaming.isReady(this.#id('color', tileKey(0, f, 0, 0))));
  }

  /**
   * @param {{camOffset:number[], axes:number[][], sunDirection:number[], sunE:number}} s
   *   camOffset: centro do astro → câmera (m, ICRF)
   */
  update({ camOffset, axes, sunDirection, sunE }) {
    const { group, body, uniforms: u } = this;
    // Colunas = eixos do corpo no ICRF (a transposta de `axes`).
    group.matrix.set(
      axes[0][0], axes[1][0], axes[2][0], 0, axes[0][1], axes[1][1], axes[2][1], 0,
      axes[0][2], axes[1][2], axes[2][2], 0, 0, 0, 0, 1);
    group.matrixWorldNeedsUpdate = true;
    u.uToFixed.value.set(...axes[0], ...axes[1], ...axes[2]);
    u.uSun.value.set(...mulMV(axes, sunDirection));
    u.uSunE.value = sunE;
    const cam = mulMV(axes, camOffset), { shape } = this.field, r = length(cam), d = cam.map((c) => c / r);
    const alt = r - shape.radiusAt(d[2]);
    this.camera = cam; this.sun = mulMV(axes, sunDirection);
    this.ground = shape.radiusAt(d[2]) + (alt < 3e5 ? this.field.height(d) : 0);
    this.#updateChunks(cam);
    if (this.atm) {
      if (this.clouds) {
        const [sx, sy, sz] = this.cloudScale;
        this.clouds.matrix.makeScale(sx, sy, sz).setPosition(-cam[0], -cam[1], -cam[2]);
        this.clouds.material.side = alt < CLOUD_ALTITUDE ? THREE.BackSide : THREE.FrontSide;
        this.clouds.matrixWorldNeedsUpdate = true;
      }
      this.cloudUniforms.uBelow.value = alt < CLOUD_ALTITUDE ? 1 : 0;
      this.atmosphere.matrix.makeScale(this.shellMeters, this.shellMeters, this.shellMeters).setPosition(-cam[0], -cam[1], -cam[2]);
      this.atmosphere.matrixWorldNeedsUpdate = true;
      u.uCamKm.value.set(cam[0] / 1e3, cam[1] / 1e3, (cam[2] * shape.stretch) / 1e3);
      u.uCamH.value = Math.max(0.001, alt / 1e3);
      // Em Marte há bacias quilômetros abaixo do nível de referência: vistas de dentro, o céu desce até o chão delas.
      if (!body.ocean) u.uGroundKm.value = (shape.a + (body.minHeight ?? 0) * (1 - smoothstep(3e4, 1.2e5, alt))) / 1e3;
    }
    this.altitude = alt;
  }

  #id(kind, key) { return `${kind}:${this.body.id}:${key}`; }

  /** Bloco de dados (relevo) que a malha deste nó usa; cai para o ancestral carregado se o ideal falhou. */
  #reliefFor(node) {
    const { field, streaming } = this, u = node.u0 + node.size / 2, v = node.v0 + node.size / 2;
    let want = Math.max(0, node.level + this.profile.reliefBias);
    for (;;) {
      const t = field.find('h', node.face, u, v, want);
      if (streaming.state(this.#id('relief', t.key)) !== 'failed' || t.level === 0) return t;
      want = t.level - 1;
    }
  }

  #updateChunks(cam) {
    const { body, profile, streaming, field } = this, prefix = `chunk:${body.id}:`;
    const need = new Map();
    const reliefOf = (n) => { let t = need.get(n.id); if (!t) { t = this.#reliefFor(n); need.set(n.id, t); } return t; };
    const reliefReady = (n) => streaming.isReady(this.#id('relief', reliefOf(n).key));
    const nodes = this.nodes ??= new Map();
    const { draw, want } = selectChunks({ camera: cam, radius: field.shape.a, ground: this.ground, maxHeight: body.maxHeight ?? 0,
      detail: profile.chunkDetail, maxLevel: profile.maxLevel + (body.extraLevels ?? 0),
      isReady: (id) => streaming.isReady(prefix + id) && nodes.has(id) && reliefReady(nodes.get(id)) });
    const chunks = [], tiles = new Map();
    for (const { node, priority } of want) {
      const t = reliefOf(node), p = tiles.get(t.key);
      if (!p || p.priority < priority) tiles.set(t.key, { t, priority });
      if (!reliefReady(node)) continue;                  // a malha espera o relevo; enquanto isso o pai é desenhado
      nodes.set(node.id, node);
      chunks.push({ id: prefix + node.id, priority: 1e3 + priority, bytes: (profile.chunkGrid + 3) ** 2 * 56,
        load: () => this.#geometry(node, field.tiles.get(t.key)), dispose: (g) => g.dispose() });
    }
    streaming.demand(`chunks:${body.id}`, chunks);
    streaming.demand(`relief:${body.id}`, [...tiles.values()].map(({ t, priority }) => this.#reliefItem(t, priority)));

    const active = new Set(), colors = new Map();
    for (const n of draw) {
      const geometry = streaming.get(prefix + n.id);
      if (!geometry) continue;
      active.add(n.id);
      let mesh = this.meshes.get(n.id);
      if (!mesh) {
        mesh = this.pool.pop() ?? this.#mesh();
        mesh.geometry = geometry; mesh.userData.node = n;
        this.meshes.set(n.id, mesh); this.group.add(mesh);
      }
      mesh.geometry = geometry;
      mesh.userData.tile = reliefOf(n);
      this.#bindTiles(mesh, n, mesh.userData.tile, colors);
      const c = geometry.userData.center;
      mesh.matrix.makeTranslation(c[0] - cam[0], c[1] - cam[1], c[2] - cam[2]);
      mesh.matrixWorldNeedsUpdate = true;
    }
    for (let f = 0; f < 6; f++) { const key = tileKey(0, f, 0, 0); if (!colors.has(key)) colors.set(key, 1e4); }
    streaming.demand(`colors:${body.id}`, [...colors].map(([key, priority]) => ({
      id: this.#id('color', key), priority: 500 + priority, bytes: TILE_BYTES,
      load: () => loadTileTexture(this.renderer, terrainSource(body.id, 'c', key)), dispose: (x) => x.dispose() })));
    for (const [id, mesh] of this.meshes) {
      if (active.has(id)) continue;
      this.group.remove(mesh); this.meshes.delete(id); this.pool.push(mesh);
    }
    if (nodes.size > 4000) nodes.clear();
    this.#reshade();
  }

  #reliefItem(t, priority) {
    const { body, field } = this, id = this.#id('relief', t.key);
    return { id, priority: 2e3 + priority, bytes: TILE_BYTES + 512 * 512 * 2,
      load: async () => {
        const sun = this.sun;
        const r = await this.relief.run({ source: terrainSource(body.id, 'h', t.key), body: body.id, face: t.face, level: t.level, x: t.x, y: t.y, radius: field.shape.a, sun });
        const texture = reliefTexture(this.renderer, r.map);
        field.addTile(t.key, { ...t, h: r.h, q: r.q, sun });
        return texture;
      },
      dispose: (texture) => { texture.dispose(); field.removeTile(t.key); } };
  }

  /** O Sol anda ~1° a cada 4 min no céu: refaz uma sombra por vez, sem pressa. */
  #reshade() {
    if (this.shading) return;
    for (const [key, t] of this.field.tiles) {
      if (t.level < 2 || dot(t.sun, this.sun) > RESHADE) continue;
      const texture = this.streaming.get(this.#id('relief', key));
      if (!texture) continue;
      this.shading = true;
      const sun = this.sun;
      this.relief.run({ body: this.body.id, face: t.face, level: t.level, x: t.x, y: t.y, radius: this.field.shape.a, sun, h: t.h, q: t.q }).then((r) => {
        t.sun = sun;
        if (this.streaming.get(this.#id('relief', key)) === texture) { texture.image.data.set(r.map); texture.needsUpdate = true; }
      }, () => { t.sun = sun; }).finally(() => { this.shading = false; });
      return;
    }
  }

  #mesh() {
    const mesh = new THREE.Mesh(undefined, this.surfaceMaterial);
    mesh.matrixAutoUpdate = false;
    Object.assign(mesh.userData, { color: null, relief: null, colorUV: new THREE.Vector4(), reliefUV: new THREE.Vector4() });
    mesh.onBeforeRender = () => {
      const u = this.uniforms, d = mesh.userData, [n, a, b] = FACES[d.node.face];
      u.uColor.value = d.color ?? this.fallback.uColor; u.uColorUV.value = d.colorUV;
      u.uRelief.value = d.relief ?? this.fallback.uRelief; u.uReliefUV.value = d.reliefUV;
      u.uFace.value.set(n[0], a[0], b[0], n[1], a[1], b[1], n[2], a[2], b[2]);
      this.surfaceMaterial.uniformsNeedUpdate = true;
    };
    return mesh;
  }
  /** Melhor bloco de cor já carregado para o nó; pede o ideal. Chamado todo quadro. */
  #bindTiles(mesh, n, relief, colors) {
    const { field, streaming } = this, u = n.u0 + n.size / 2, v = n.v0 + n.size / 2, d = mesh.userData;
    const place = (out, t) => { const k = 2 ** (t.level - n.level); out.set(n.ix * k - t.x, n.iy * k - t.y, k, 0); };
    let t = field.find('c', n.face, u, v, Math.max(0, n.level + this.profile.colorBias));
    colors?.set(t.key, Math.max(colors.get(t.key) ?? 0, n.level));
    while (t.level > 0 && !streaming.isReady(this.#id('color', t.key))) t = field.find('c', n.face, u, v, t.level - 1);
    d.color = streaming.get(this.#id('color', t.key)); place(d.colorUV, t);
    d.relief = streaming.get(this.#id('relief', relief.key)); place(d.reliefUV, relief);
  }

  #geometry(node, tile) {
    const c = buildChunk(node, this.field, tile, this.profile.chunkGrid);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(c.position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(c.direction, 3));
    g.setAttribute('aDetail', new THREE.BufferAttribute(c.detail, 3));
    g.setAttribute('aGradient', new THREE.BufferAttribute(c.gradient, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(c.uv, 2));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    g.userData.center = c.center;
    return g;
  }

  /** Passe fora da tela das nuvens volumétricas; chamar antes de desenhar as camadas. */
  prepass(camera, size) {
    if (!this.volume) return;
    this.volume.render(this.camera, this.altitude, camera, size, this.depthRange(), this.field.shape.stretch);
    this.cloudUniforms.uNear.value = this.volume.fade;
  }

  /** Planos de corte justos para a camada deste astro (m). */
  depthRange() {
    const { shape } = this.field, r = length(this.camera), low = shape.b + (this.body.minHeight ?? 0), peak = shape.a + (this.body.maxHeight ?? 0);
    const top = Math.max(peak, this.clouds ? shape.a + CLOUD_ALTITUDE + 1000 : 0), agl = Math.max(1, r - this.ground);
    if (r - shape.a > shape.a * 0.5) return [Math.max(1, (r - top) * 0.9), r + top];
    // Perto: do solo sob a nave até os picos além do horizonte.
    const reach = Math.sqrt(Math.max(0, r * r - low * low)) + Math.sqrt(Math.max(0, top * top - low * low));
    const gap = this.clouds ? Math.min(agl, Math.abs(this.altitude - CLOUD_ALTITUDE) + 50) : agl;
    return [Math.max(1, gap * 0.12), reach * 1.1 + 1000];
  }

  dispose() {
    for (const g of ['chunks', 'relief', 'colors', 'tex']) this.streaming.dropGroup(`${g}:${this.body.id}`);
    this.gone = true; for (const t of this.soil ?? []) t.dispose();
    this.surfaceMaterial.dispose(); this.volume?.dispose();
    this.uniforms.uTrans?.value.dispose();
    for (const m of [this.clouds, this.atmosphere]) { m?.geometry.dispose(); m?.material.dispose(); }
    for (const t of Object.values(this.fallback)) t.dispose();
  }
}
