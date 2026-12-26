import type { Assets } from './assets';
import type { MeshData } from './geometry';
import { DEG, M4, Quat, Vec3, hexToLinear, type Mat4 } from './math';
import type { ParticleState } from './particles';
import type { Component, GameObject, Scene } from './scene';
import * as S from './shaders';

export interface View { position: Vec3; rotation: Quat; fov: number; near: number; far: number }
export const viewMatrices = (v: View, aspect: number) => {
  const view = M4.invert(M4.compose(v.position, v.rotation, new Vec3(1, 1, 1))), proj = M4.perspective(v.fov, aspect, v.near, v.far);
  return { view, proj, vp: M4.mul(proj, view) };
};
export interface RenderOptions { grid?: boolean; selected?: GameObject[]; time: number; pixelRatio: number }
export interface RenderStats { drawCalls: number; triangles: number; objects: number }

interface Program { p: WebGLProgram; u: Record<string, WebGLUniformLocation> }
interface GpuMesh { vao: WebGLVertexArrayObject; buffers: WebGLBuffer[]; count: number; instances: WebGLBuffer; used: number; rev?: number }
interface Item { go: GameObject; mesh: MeshData; props: Record<string, any>; world: Mat4; center: Vec3; radius: number; tex: string; road: boolean }

const STRIDE = 28; // floats por instância: matriz 16 + cor 4 + parâmetros 4 + emissão 4
const CASCADES = [22, 110];

/** Renderizador direto (forward) em HDR: sombras em 2 cascatas, PBR, céu, partículas, bloom e ACES. */
export class Renderer {
  readonly gl: WebGL2RenderingContext;
  readonly stats: RenderStats = { drawCalls: 0, triangles: 0, objects: 0 };
  private progs: Record<string, Program> = {};
  private meshes = new Map<MeshData, GpuMesh>();
  private textures = new Map<string, WebGLTexture>();
  private white: WebGLTexture;
  private assetVersion = -1;
  private empty: WebGLVertexArrayObject;
  private shadowTex: WebGLTexture; private shadowFbo: WebGLFramebuffer; private shadowSize: number;
  private particleVao: WebGLVertexArrayObject; private particleBuf: WebGLBuffer;
  private hdr: boolean; private samples: number;
  private targets: { w: number; h: number; ms: WebGLFramebuffer; res: WebGLFramebuffer; color: WebGLTexture; mask: WebGLTexture; maskFbo: WebGLFramebuffer; bloom: { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }[]; free: () => void } | null = null;
  private frame = 0;
  private scratch = new Float32Array(STRIDE * 64);

  constructor(public canvas: HTMLCanvasElement, private assets: Assets) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Este navegador não tem WebGL 2, que o motor precisa para desenhar.');
    this.gl = gl;
    this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float');
    this.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    this.progs = {
      mesh: this.program(S.MESH_VS, S.MESH_FS), depth: this.program(S.DEPTH_VS, S.DEPTH_FS), sky: this.program(S.FULL_VS, S.SKY_FS), grid: this.program(S.GRID_VS, S.GRID_FS),
      particle: this.program(S.PARTICLE_VS, S.PARTICLE_FS), down: this.program(S.FULL_VS, S.DOWN_FS), up: this.program(S.FULL_VS, S.UP_FS), final: this.program(S.FULL_VS, S.FINAL_FS),
    };
    this.empty = gl.createVertexArray()!;
    this.white = this.tex2D(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

    this.shadowSize = matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
    this.shadowTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.shadowSize * 2, this.shadowSize);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowFbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);

    this.particleVao = gl.createVertexArray()!;
    this.particleBuf = gl.createBuffer()!;
    gl.bindVertexArray(this.particleVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf);
    [[0, 4, 0], [1, 4, 16], [2, 2, 32]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 40, o); gl.vertexAttribDivisor(l, 1); });
    gl.bindVertexArray(null);
  }

  private program(vs: string, fs: string): Program {
    const gl = this.gl, p = gl.createProgram()!;
    const shaders = ([[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as [number, string][]).map(([t, src]) => {
      const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s;
    });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('Shader: ' + (shaders.map((s) => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(p)));
    const u: Program['u'] = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0;
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i)!.name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name)!; }
    return { p, u };
  }
  private tex2D(w: number, h: number, internal: number, format: number, type: number, data: ArrayBufferView | null = null) {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return t;
  }
  private fbo(tex: WebGLTexture) {
    const gl = this.gl, f = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return f;
  }

  private resize(w: number, h: number) {
    if (this.targets?.w === w && this.targets.h === h) return this.targets;
    this.targets?.free();
    const gl = this.gl, I = this.hdr ? gl.RGBA16F : gl.RGBA8, T = this.hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
    const rb = (format: number) => { const r = gl.createRenderbuffer()!; gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, format, w, h); return r; };
    const rc = rb(I), rd = rb(gl.DEPTH_COMPONENT24), ms = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rc);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rd);
    const color = this.tex2D(w, h, I, gl.RGBA, T), res = this.fbo(color), mask = this.tex2D(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), maskFbo = this.fbo(mask);
    const bloom: { fbo: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number }[] = [];
    for (let i = 1; i <= 5; i++) {
      const bw = Math.max(1, w >> i), bh = Math.max(1, h >> i), tex = this.tex2D(bw, bh, I, gl.RGBA, T);
      bloom.push({ w: bw, h: bh, tex, fbo: this.fbo(tex) });
    }
    const free = () => {
      [rc, rd].forEach((r) => gl.deleteRenderbuffer(r));
      [ms, res, maskFbo, ...bloom.map((b) => b.fbo)].forEach((f) => gl.deleteFramebuffer(f));
      [color, mask, ...bloom.map((b) => b.tex)].forEach((t) => gl.deleteTexture(t));
    };
    return (this.targets = { w, h, ms, res, color, mask, maskFbo, bloom, free });
  }

  private gpuMesh(m: MeshData): GpuMesh {
    let g = this.meshes.get(m);
    if (!g) {
      const gl = this.gl, vao = gl.createVertexArray()!, vb = gl.createBuffer()!, ib = gl.createBuffer()!, instances = gl.createBuffer()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, m.vertices, gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o); });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      for (let i = 0; i < 7; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, STRIDE * 4, i * 16); gl.vertexAttribDivisor(3 + i, 1); }
      gl.bindVertexArray(null);
      this.meshes.set(m, (g = { vao, buffers: [vb, ib, instances], count: m.indices.length, instances, used: 0, rev: m.rev }));
    }
    if (g.rev !== m.rev) { this.gl.bindVertexArray(null); this.gl.bindBuffer(this.gl.ARRAY_BUFFER, g.buffers[0]); this.gl.bufferSubData(this.gl.ARRAY_BUFFER, 0, m.vertices); g.rev = m.rev; }
    g.used = this.frame;
    return g;
  }
  /** Libera malhas que ninguém usa há um tempo (cada edição de uma estrada cria uma malha nova). */
  private collectMeshes() {
    if (this.frame % 240) return;
    for (const [k, g] of this.meshes) if (this.frame - g.used > 600) { g.buffers.forEach((b) => this.gl.deleteBuffer(b)); this.gl.deleteVertexArray(g.vao); this.meshes.delete(k); }
  }

  private bindTexture(key: string): boolean {
    const gl = this.gl;
    let t = this.textures.get(key);
    if (!t && key) {
      const src = this.assets.texture(key);
      if (src) {
        t = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, t);
        if ('pixels' in src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, src.width, src.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.pixels);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        this.textures.set(key, t);
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, t ?? this.white);
    return !!t;
  }

  private collect(scene: Scene): Item[] {
    const items: Item[] = [];
    const push = (c: Component, mesh: MeshData | undefined, props: Record<string, any>, road = false) => {
      if (!mesh || !mesh.indices.length) return;
      const w = c.gameObject.world, s = M4.scaleOf(w);
      items.push({ go: c.gameObject, mesh, props, world: w, center: M4.point(w, mesh.center), radius: mesh.radius * Math.max(s.x, s.y, s.z), tex: props.texture ?? '', road });
    };
    for (const c of scene.components('MeshRenderer')) push(c, this.assets.mesh(c.props.mesh), c.props);
    for (const c of scene.components('Road')) push(c, this.assets.road(c), ROAD_MATERIAL, true);
    return items;
  }

  /** Agrupa por malha + textura e desenha tudo por instância. */
  private drawItems(items: Item[], prog: Program, full: boolean) {
    const gl = this.gl, groups = new Map<MeshData, Map<string, Item[]>>();
    for (const it of items) {
      let byTex = groups.get(it.mesh);
      if (!byTex) groups.set(it.mesh, (byTex = new Map()));
      const k = full ? it.tex : '', list = byTex.get(k);
      if (list) list.push(it); else byTex.set(k, [it]);
    }
    for (const [mesh, byTex] of groups) for (const [tex, list] of byTex) this.drawGroup(mesh, tex, list, prog, full);
    gl.bindVertexArray(null);
  }
  private drawGroup(mesh: MeshData, tex: string, list: Item[], prog: Program, full: boolean) {
    const gl = this.gl, g = this.gpuMesh(mesh);
    if (this.scratch.length < list.length * STRIDE) this.scratch = new Float32Array(list.length * STRIDE * 2);
    const d = this.scratch;
    list.forEach(({ world, props: p }, i) => {
      const o = i * STRIDE;
      d.set(world, o);
      if (!full) return;
      const c = hexToLinear(p.color), e = hexToLinear(p.emission), k = p.emissionPower;
      d[o + 16] = c[0]; d[o + 17] = c[1]; d[o + 18] = c[2]; d[o + 19] = p.opacity;
      d[o + 20] = p.metallic; d[o + 21] = p.roughness; d[o + 22] = p.tiling; d[o + 23] = p.cutout ? 2 : p.uvMode === 'UV' ? 1 : 0;
      d[o + 24] = e[0] * k; d[o + 25] = e[1] * k; d[o + 26] = e[2] * k; d[o + 27] = p.bump;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, g.instances);
    gl.bufferData(gl.ARRAY_BUFFER, d.subarray(0, list.length * STRIDE), gl.DYNAMIC_DRAW);
    if (full) gl.uniform1i(prog.u.uHasTex, this.bindTexture(tex) ? 1 : 0);
    gl.bindVertexArray(g.vao);
    gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_INT, 0, list.length);
    this.stats.drawCalls++;
    this.stats.triangles += (g.count / 3) * list.length;
  }

  render(scene: Scene, view: View, particles: ParticleState[], opt: RenderOptions) {
    const gl = this.gl, cv = this.canvas;
    if (gl.isContextLost()) return;
    const w = Math.max(1, Math.round(cv.clientWidth * opt.pixelRatio)), h = Math.max(1, Math.round(cv.clientHeight * opt.pixelRatio));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    if (this.assetVersion !== this.assets.version) { this.textures.forEach((t) => gl.deleteTexture(t)); this.textures.clear(); this.assetVersion = this.assets.version; }
    this.frame++;
    this.stats.drawCalls = this.stats.triangles = 0;
    this.collectMeshes();
    const T = this.resize(w, h), { vp } = viewMatrices(view, w / h), env = scene.env;
    const items = this.collect(scene);
    this.stats.objects = items.length;

    // Luzes
    const lights = scene.components('Light'), sun = lights.find((l) => l.props.kind === 'Direcional');
    const sunDir = sun ? M4.rotationOf(sun.gameObject.world).rotate(new Vec3(0, 0, 1)) : new Vec3(0, 1, 0);
    const sunColor = sun ? (hexToLinear(sun.props.color).map((c) => c * sun.props.intensity) as number[]) : [0, 0, 0];
    const local = lights.filter((l) => l.props.kind !== 'Direcional').map((l) => ({ l, p: M4.position(l.gameObject.world) }))
      .sort((a, b) => a.p.distance(view.position) - a.l.props.range - (b.p.distance(view.position) - b.l.props.range)).slice(0, 8);

    // Sombras: cada cascata cobre uma esfera à frente da câmera, alinhada ao texel para não tremer
    const shadowsOn = !!sun && sun.props.shadows && sun.props.intensity > 0, svp = new Float32Array(32), texel = [0, 0], fwd = view.rotation.rotate(new Vec3(0, 0, -1));
    gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    if (shadowsOn) {
      const casters = items.filter((i) => i.props.castShadow && i.props.opacity > 0.5), rot = Quat.look(sunDir.scale(-1)), inv = rot.inverse(), prog = this.progs.depth;
      gl.useProgram(prog.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
      gl.viewport(0, 0, this.shadowSize * 2, this.shadowSize);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
      CASCADES.forEach((r, c) => {
        const t = (2 * r) / this.shadowSize, p = inv.rotate(view.position.add(fwd.scale(r * 0.75)));
        const center = rot.rotate(new Vec3(Math.round(p.x / t) * t, Math.round(p.y / t) * t, p.z));
        const m = M4.mul(M4.ortho(r, r, -300, 300), M4.invert(M4.compose(center, rot, new Vec3(1, 1, 1))));
        svp.set(m, c * 16); texel[c] = t;
        gl.viewport(c * this.shadowSize, 0, this.shadowSize, this.shadowSize);
        gl.uniformMatrix4fv(prog.u.uVP, false, m);
        this.drawItems(casters.filter((i) => { const q = inv.rotate(i.center.sub(center)); return Math.abs(q.x) < r + i.radius && Math.abs(q.y) < r + i.radius; }), prog, false);
      });
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // Cena em HDR
    const planes = frustum(vp), visible = items.filter((i) => planes.every(([a, b, c, d]) => a * i.center.x + b * i.center.y + c * i.center.z + d > -i.radius));
    const solid = visible.filter((i) => i.props.opacity >= 1), glass = visible.filter((i) => i.props.opacity < 1 && i.props.opacity > 0)
      .sort((a, b) => b.center.distance(view.position) - a.center.distance(view.position));
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.ms);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const skyUniforms = (u: Program['u']) => {
      gl.uniform3fv(u.uZenith, hexToLinear(env.zenith)); gl.uniform3fv(u.uHorizon, hexToLinear(env.horizon)); gl.uniform3fv(u.uGround, hexToLinear(env.ground));
      gl.uniform3fv(u.uSunDir, sunDir.toArray()); gl.uniform3fv(u.uSunColor, sunColor); gl.uniform3fv(u.uCam, view.position.toArray());
    };
    const mp = this.progs.mesh, u = mp.u;
    gl.useProgram(mp.p);
    skyUniforms(u);
    gl.uniformMatrix4fv(u.uVP, false, vp);
    gl.uniform1f(u.uAmbient, env.ambient); gl.uniform1f(u.uFog, env.fogDensity);
    gl.uniform1f(u.uShadowOn, shadowsOn ? 1 : 0); gl.uniform1f(u.uShadowPx, 1 / this.shadowSize); gl.uniform2fv(u.uShadowTexel, texel); gl.uniformMatrix4fv(u.uShadowVP, false, svp);
    gl.uniform1i(u.uLightCount, local.length);
    if (local.length) {
      gl.uniform4fv(u.uLightPos, local.flatMap(({ l, p }) => [...p.toArray(), l.props.range]));
      gl.uniform4fv(u.uLightColor, local.flatMap(({ l }) => [...hexToLinear(l.props.color).map((c) => c * l.props.intensity * 3), l.props.kind === 'Holofote' ? 1 : 0]));
      gl.uniform4fv(u.uLightDir, local.flatMap(({ l }) => [...M4.rotationOf(l.gameObject.world).rotate(new Vec3(0, 0, -1)).toArray(), Math.cos((l.props.angle / 2) * DEG)]));
    }
    gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uShadow, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.activeTexture(gl.TEXTURE0);
    this.drawItems(solid.filter((i) => !i.road), mp, true);
    // A estrada fica rente ao chão: puxa a profundidade para a câmera e evita que os dois disputem o pixel
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -16);
    this.drawItems(solid.filter((i) => i.road), mp, true);
    gl.disable(gl.POLYGON_OFFSET_FILL);

    const sk = this.progs.sky;
    gl.useProgram(sk.p);
    skyUniforms(sk.u);
    gl.uniformMatrix4fv(sk.u.uInvVP, false, M4.invert(vp));
    gl.uniform1f(sk.u.uClouds, env.clouds); gl.uniform1f(sk.u.uStars, env.stars); gl.uniform1f(sk.u.uTime, opt.time);
    gl.depthMask(false);
    this.fullscreen();

    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // alfa pré-multiplicado
    if (opt.grid) {
      const g = this.progs.grid;
      gl.useProgram(g.p); gl.uniformMatrix4fv(g.u.uVP, false, vp); gl.uniform3fv(g.u.uCam, view.position.toArray());
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -2);
      gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    if (glass.length) { gl.useProgram(mp.p); for (const g of glass) this.drawItems([g], mp, true); }
    this.drawParticles(particles, view, vp, env.ambient, sunColor, hexToLinear(env.horizon));
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, T.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, T.res);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);

    // Máscara da seleção
    const sel = opt.selected?.length ? items.filter((i) => opt.selected!.some((s) => i.go.isInside(s))) : [];
    gl.disable(gl.DEPTH_TEST);
    if (sel.length) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.maskFbo); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.progs.depth.p); gl.uniformMatrix4fv(this.progs.depth.u.uVP, false, vp);
      this.drawItems(sel, this.progs.depth, false);
    }

    // Bloom: reduz em cadeia e volta somando
    const pass = (p: Program, src: WebGLTexture, sw: number, sh: number) => { gl.uniform1i(p.u.uSrc, 0); gl.uniform2f(p.u.uPx, 1 / sw, 1 / sh); gl.bindTexture(gl.TEXTURE_2D, src); this.fullscreen(); };
    if (env.bloom > 0) {
      const D = this.progs.down, U = this.progs.up, B = T.bloom;
      gl.useProgram(D.p);
      B.forEach((b, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, b.fbo); gl.viewport(0, 0, b.w, b.h); gl.uniform1i(D.u.uFirst, i === 0 ? 1 : 0); const s = i ? B[i - 1] : { tex: T.color, w, h }; pass(D, s.tex, s.w, s.h); });
      gl.useProgram(U.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      for (let i = B.length - 1; i > 0; i--) { gl.bindFramebuffer(gl.FRAMEBUFFER, B[i - 1].fbo); gl.viewport(0, 0, B[i - 1].w, B[i - 1].h); pass(U, B[i].tex, B[i].w, B[i].h); }
      gl.disable(gl.BLEND);
    }

    const F = this.progs.final;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    gl.useProgram(F.p);
    gl.uniform1i(F.u.uBloomTex, 1); gl.uniform1i(F.u.uMask, 2);
    gl.uniform1f(F.u.uBloom, env.bloom); gl.uniform1f(F.u.uExposure, env.exposure); gl.uniform1i(F.u.uOutline, sel.length ? 1 : 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.bloom[0].tex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, T.mask);
    gl.activeTexture(gl.TEXTURE0);
    pass(F, T.color, w, h);
  }

  private fullscreen() { this.gl.bindVertexArray(this.empty); this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); this.stats.drawCalls++; }

  private drawParticles(states: ParticleState[], view: View, vp: Mat4, ambient: number, sun: number[], horizon: number[]) {
    const all = states.flatMap((s) => s.items.map((p) => ({ p, s })));
    if (!all.length) return;
    const gl = this.gl, prog = this.progs.particle, d = new Float32Array(all.length * 10);
    const depth = (p: { pos: Vec3 }) => p.pos.sub(view.position).length();
    all.map((a) => ({ ...a, z: depth(a.p) })).sort((a, b) => b.z - a.z).forEach(({ p, s }, i) => {
      const t = p.age / p.life, c = s.props, a = s.colors[0], b = s.colors[1], fade = Math.min(1, t * 8) * (1 - t) * c.opacity;
      d.set([p.pos.x, p.pos.y, p.pos.z, c.sizeStart + (c.sizeEnd - c.sizeStart) * t, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, fade, p.spin, c.glow ? 1 : 0], i * 10);
    });
    gl.useProgram(prog.p);
    gl.uniformMatrix4fv(prog.u.uVP, false, vp);
    gl.uniform3fv(prog.u.uRight, view.rotation.rotate(new Vec3(1, 0, 0)).toArray()); gl.uniform3fv(prog.u.uUp, view.rotation.rotate(new Vec3(0, 1, 0)).toArray());
    gl.uniform3fv(prog.u.uLight, sun.map((s, i) => s * 0.35 + horizon[i] * ambient * 0.7));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleBuf); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(this.particleVao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, all.length);
    this.stats.drawCalls++;
  }
}

const ROAD_MATERIAL = { color: '#ffffff', texture: 'Faixa de estrada', uvMode: 'UV', tiling: 1, bump: 0.6, metallic: 0, roughness: 0.85, emission: '#000000', emissionPower: 0, opacity: 1, castShadow: false };

function frustum(m: Mat4) {
  const row = (i: number) => [m[i], m[4 + i], m[8 + i], m[12 + i]], w = row(3), out: number[][] = [];
  for (let i = 0; i < 3; i++) for (const s of [1, -1]) {
    const p = w.map((v, k) => v + s * row(i)[k]), l = Math.hypot(p[0], p[1], p[2]) || 1;
    out.push(p.map((v) => v / l));
  }
  return out;
}
