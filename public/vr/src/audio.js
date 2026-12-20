// Áudio 3D: sons gravados (Oculus Audio Pack, CC BY 4.0), espacializados com HRTF,
// acústica que muda com o lugar (mata fechada, campo aberto, eco do paredão, embaixo d'água)
// e absorção do ar (o som de longe perde os agudos).
import { V, rand, clamp, camera, G, settings } from './core.js';

const FILES = {
  noite: 'AMBForst_Night_LOOP_01', lago: 'AMBLake_LakeShore_LOOP_01', chuva: 'RAINVege_ForestRain_LOOP_01',
  submerso: 'AMBUndwtr_Underwater_LOOP_01', bolhas: 'WATRBubl_WaterBubbles_LOOP_01', vento: 'WINDVege_LightWindTreesBirds_LOOP_01',
  cachoeira: 'WATRFall_Waterfall_LOOP_01', riacho: 'WATRFlow_CreekInWoods_LOOP_01', marola: 'WATRLap_WaterLapping_LOOP_01',
  sinos: 'MUSCChim_WindChimes_LOOP_01', respiracao: 'HMNBrth_MaleBreathing_OS_01',
  vitoria: 'MUSCStngr_VictoryOrchestral_OS_01', conquista: 'MUSCStngr_LevelUpOrchestral_OS_01',
  ui_ok: 'UIClick_WoodConfirm_OS_01', ui_abre: 'UIClick_WoodOpen_OS_01', ui_fecha: 'UIClick_WoodClose_OS_01',
  // torre e elevador
  motor: 'MACHMisc_MachineHum_LOOP_01', guincho: 'MACHMisc_MachineGeneric_LOOP_01', portao_abre: 'DOORSlid_SlidingDoorOpen_OS_01',
  portao_fecha: 'DOORSlid_SlidingDoorClose_OS_01', trava: 'DOORMetl_HatchClose_OS_01', hidraulico: 'MACHInd_Hydraulic_OS_01',
  botao: 'MECHSwtch_SwitchSmallOn_OS_01', baque_metal: 'METLImpt_MetalHitSurface_OS_02', correntes: 'CHAINMvmt_ChainsCreepy_OS_01',
  bandeira: 'CLOTHFlp_FlagFlapping_LOOP_01', queda_metal: 'FEETHmn_ShoeMetalLand_OS_01', pato: 'BIRDFowl_Duck_OS_01',
};
const VARIANTS = {
  passo_grama: ['FEETHmn_ShoeGrassWalk_OS_0', 5], passo_terra: ['FEETHmn_ShoeDirtWalk_OS_0', 5],
  queda_grama: ['FEETHmn_ShoeGrassLand_OS_0', 2], queda_terra: ['FEETHmn_ShoeDirtLand_OS_0', 2],
  arbusto: ['VEGELeaf_MovementThroughBushes_OS_0', 3], braçada: ['BOATRow_RowboatOarRowing_OS_0', 5],
  passo_madeira: ['FEETHmn_ShoeWoodWalk_OS_0', 5], passo_metal: ['FEETHmn_ShoeMetalWalk_OS_0', 5],
  rangido: ['WOODFric_CreaksCreepy_OS_0', 2], sopro: ['WHSH_WhooshMedium_OS_0', 2],
};
for (const [k, [base, n]] of Object.entries(VARIANTS)) for (let i = 1; i <= n; i++) FILES[`${k}${i}`] = `${base}${i}`;

const tmpF = V(), tmpU = V(), lp = V();
export const listenerPos = lp;

export const A = {
  ctx: null, buf: {}, loops: [], beds: {},
  async load(onProgress) {
    // decodifica depois que o contexto existe; aqui só baixa os bytes
    this.raw = {};
    const names = Object.keys(FILES); let done = 0;
    await Promise.all(names.map(async (k) => {
      try { this.raw[k] = await (await fetch(`./assets/sounds/${FILES[k]}.ogg`)).arrayBuffer(); } catch { /* sem este som */ }
      onProgress?.(++done / names.length);
    }));
  },
  async init() {
    if (this.ctx) { this.ctx.resume(); return; }
    if (this._starting) return; this._starting = true;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    this._ctx = ctx; ctx.resume();
    await Promise.all(Object.entries(this.raw || {}).map(async ([k, ab]) => {
      try { this.buf[k] = await ctx.decodeAudioData(ab.slice(0)); } catch { /* formato não suportado */ }
    }));
    // cadeia: tudo → embaixo d'água (filtro) → compressor → saída
    this.out = ctx.createGain(); this.out.gain.value = settings.volume;
    this.under = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 22000, Q: 0.7 });
    const comp = ctx.createDynamicsCompressor();
    this.out.connect(this.under); this.under.connect(comp); comp.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.out);
    this.amb = ctx.createGain(); this.amb.connect(this.out);
    this.music = ctx.createGain(); this.music.gain.value = 0.7; this.music.connect(this.out);
    // acústica: mata (reverberação curta e densa), aberto/vale (longa), paredão (eco)
    this.envIn = ctx.createGain();
    this.forestVerb = new ConvolverNode(ctx, { buffer: this.impulse(1.6, 3.2, 0.9) });
    this.bigVerb = new ConvolverNode(ctx, { buffer: this.impulse(4.5, 2.2, 0.6) });
    this.fG = ctx.createGain(); this.bG = ctx.createGain(); this.eG = ctx.createGain();
    this.envIn.connect(this.fG); this.fG.connect(this.forestVerb); this.forestVerb.connect(this.out);
    this.envIn.connect(this.bG); this.bG.connect(this.bigVerb); this.bigVerb.connect(this.out);
    const echo = new DelayNode(ctx, { delayTime: 0.42, maxDelayTime: 2 }), fb = new GainNode(ctx, { gain: 0.38 }), ef = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1800 });
    this.envIn.connect(this.eG); this.eG.connect(echo); echo.connect(ef); ef.connect(fb); fb.connect(echo); ef.connect(this.out);
    this.echo = echo;
    // camas de ambiente (estéreo, não posicionais) — volumes seguem o lugar e o clima
    this.ctx = ctx; // só agora o resto do jogo passa a tocar sons
    for (const k of ['noite', 'lago', 'chuva', 'submerso', 'bolhas', 'vento']) this.beds[k] = this.bed(k);
    this.onReady?.();
  },
  impulse(sec, decay, bright) {
    const ctx = this._ctx, len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let lpv = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; lpv += (w - lpv) * bright; d[i] = lpv * Math.pow(1 - i / len, decay); }
    }
    return b;
  },
  bed(k) {
    const ctx = this.ctx, g = ctx.createGain(); g.gain.value = 0; g.connect(this.amb);
    const b = this.buf[k];
    if (b) { const s = new AudioBufferSourceNode(ctx, { buffer: b, loop: true }); s.connect(g); s.start(0, Math.random() * b.duration); }
    return g;
  },
  setBed(k, v, tc = 1.5) { const g = this.beds[k]; if (g) g.gain.setTargetAtTime(v, this.ctx.currentTime, tc); },
  panner(x, y, z, ref = 1, roll = 1) {
    return new PannerNode(this.ctx, { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: ref, rolloffFactor: roll, maxDistance: 2000, positionX: x, positionY: y, positionZ: z });
  },
  pick(k) { if (this.buf[k]) return k; const n = VARIANTS[k]?.[1]; return n ? `${k}${1 + Math.floor(Math.random() * n)}` : k; },
  /** Som gravado tocado num ponto do mundo. */
  play(name, pos, { vol = 1, rate = 1, ref = 1.5, env = 0.25, offset = 0, dur, bus } = {}) {
    if (!this.ctx) return null;
    const k = this.pick(name), b = this.buf[k]; if (!b) return null;
    const ctx = this.ctx, s = new AudioBufferSourceNode(ctx, { buffer: b, playbackRate: rate });
    const g = new GainNode(ctx, { gain: vol });
    s.connect(g);
    const dest = bus || this.sfx;
    if (pos) {
      const p = this.panner(pos.x, pos.y, pos.z, ref); g.connect(p); p.connect(dest);
      const air = this.airFilter(pos); if (air) { p.disconnect(); p.connect(air); air.connect(dest); }
    } else g.connect(dest);
    if (env > 0) { const e = new GainNode(ctx, { gain: env }); g.connect(e); e.connect(this.envIn); }
    if (dur) { g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.02); g.gain.setTargetAtTime(0, ctx.currentTime + dur * 0.6, dur * 0.2); s.start(0, offset, dur); }
    else s.start(0, offset);
    return s;
  },
  airFilter(pos) { // perda de agudos com a distância (ar e folhagem)
    const d = Math.hypot(pos.x - lp.x, pos.y - lp.y, pos.z - lp.z);
    if (d < 15) return null;
    return new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: clamp(20000 / (1 + d * 0.06), 900, 20000) });
  },
  /** Fonte contínua presa num lugar (cachoeira, marola, sinos). */
  loop(name, pos, { vol = 1, ref = 2, roll = 1, env = 0.15 } = {}) {
    if (!this.ctx || !this.buf[name]) return null;
    const ctx = this.ctx, b = this.buf[name];
    const s = new AudioBufferSourceNode(ctx, { buffer: b, loop: true });
    const g = new GainNode(ctx, { gain: vol }), f = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 20000 });
    const p = this.panner(pos.x, pos.y, pos.z, ref, roll);
    s.connect(g); g.connect(f); f.connect(p); p.connect(this.amb);
    if (env > 0) { const e = new GainNode(ctx, { gain: env }); p.connect(e); e.connect(this.envIn); }
    s.start(0, Math.random() * b.duration);
    const L = { s, g, f, p, pos: pos.clone(), vol, setPos(v) { L.pos.copy(v); p.positionX.value = v.x; p.positionY.value = v.y; p.positionZ.value = v.z; } };
    this.loops.push(L); return L;
  },
  /** Trovão: não há gravação livre, então é sintetizado (estalo + ronco que chega atrasado com a distância). */
  thunder(pos, dist) {
    if (!this.ctx) return; const ctx = this.ctx, t0 = ctx.currentTime + dist / 343;
    if (!this.noiseBuf) {
      const len = ctx.sampleRate * 8; this.noiseBuf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = this.noiseBuf.getChannelData(c); let l = 0; for (let i = 0; i < len; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 3.5; } }
    }
    const p = new PannerNode(ctx, { panningModel: 'equalpower', distanceModel: 'inverse', refDistance: 1, rolloffFactor: 0, positionX: pos.x, positionY: pos.y, positionZ: pos.z });
    p.connect(this.sfx); const e = new GainNode(ctx, { gain: 0.8 }); p.connect(e); e.connect(this.envIn);
    const near = clamp(1 - dist / 2500, 0, 1);
    const s = new AudioBufferSourceNode(ctx, { buffer: this.noiseBuf }), f = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 180 + near * 900 });
    const g = new GainNode(ctx, { gain: 0 });
    s.connect(f); f.connect(g); g.connect(p);
    const peak = 0.5 + near * 1.6, len = 4 + Math.random() * 5;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + 0.08 + (1 - near) * 0.6);
    for (let k = 1; k < 6; k++) g.gain.linearRampToValueAtTime(peak * rand(0.3, 0.9) * (1 - k / 7), t0 + k * len / 6);
    g.gain.linearRampToValueAtTime(0, t0 + len);
    f.frequency.setTargetAtTime(120, t0 + 0.3, 1.5);
    s.start(t0, Math.random() * 2, len + 0.2);
    if (near > 0.55) { // estalo de raio perto
      const c = new AudioBufferSourceNode(ctx, { buffer: this.noiseBuf, playbackRate: 4 }), hp = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 1200 }), cg = new GainNode(ctx, { gain: 0 });
      c.connect(hp); hp.connect(cg); cg.connect(p);
      cg.gain.setValueAtTime(0, t0); cg.gain.linearRampToValueAtTime(near * 2.5, t0 + 0.005); cg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.35);
      c.start(t0, 0, 0.5);
    }
  },
  /** Sino curtinho recortado da gravação dos sinos de vento (pegar vaga-lume, encher marco). */
  chime(pos, vol = 0.5, rate = 1) { return this.play('sinos', pos, { vol, rate, ref: 1, offset: Math.random() * 25, dur: 1.4, env: 0.3 }); },

  update() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime, L = ctx.listener;
    camera.getWorldPosition(lp); camera.getWorldQuaternion(this.q || (this.q = camera.quaternion.clone()));
    const f = tmpF.set(0, 0, -1).applyQuaternion(this.q), u = tmpU.set(0, 1, 0).applyQuaternion(this.q);
    if (L.positionX) {
      L.positionX.value = lp.x; L.positionY.value = lp.y; L.positionZ.value = lp.z;
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z;
    } else { L.setPosition(lp.x, lp.y, lp.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
    for (const l of this.loops) { // ar: fontes longe soam abafadas
      const d = l.pos.distanceTo(lp);
      l.f.frequency.setTargetAtTime(clamp(20000 / (1 + d * 0.05), 700, 20000), t, 0.2);
    }
    // embaixo d'água: tudo abafado
    this.under.frequency.setTargetAtTime(G.underwater ? 650 : 22000, t, 0.08);
    this.out.gain.setTargetAtTime(settings.volume, t, 0.2);
  },
  /** Ruído branco reaproveitado pelos sons sintetizados. */
  noise() {
    if (!this.whiteBuf) {
      const ctx = this.ctx, len = ctx.sampleRate * 8; this.whiteBuf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = this.whiteBuf.getChannelData(c); let b = 0; for (let i = 0; i < len; i++) { b = 0.97 * b + 0.03 * (Math.random() * 2 - 1); d[i] = b * 6; } }
    }
    return this.whiteBuf;
  },
  /** Vento forte (altura, queda livre): ruído filtrado com rajadas. Devolve { set(força 0..1, rajada) }. */
  windLoop() {
    if (!this.ctx) return null;
    const ctx = this.ctx, s = new AudioBufferSourceNode(ctx, { buffer: this.noise(), loop: true });
    const bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 400, Q: 0.6 }), lo = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1200 });
    const g = new GainNode(ctx, { gain: 0 }); s.connect(bp); bp.connect(lo); lo.connect(g); g.connect(this.amb); s.start();
    return {
      set(v, gust = 0) {
        const t = ctx.currentTime, k = clamp(v, 0, 1.5);
        g.gain.setTargetAtTime(k * k * (0.5 + gust * 0.5) * 1.4, t, 0.25);
        bp.frequency.setTargetAtTime(250 + k * 500 + gust * 300, t, 0.3);
        lo.frequency.setTargetAtTime(700 + k * 2500, t, 0.3);
      },
    };
  },
  /** Batida do coração (sintetizada, sentida no peito): "tum-tum". */
  heartbeat(vol = 0.5) {
    if (!this.ctx) return; const ctx = this.ctx, t0 = ctx.currentTime + 0.01;
    for (const [dt, a, f] of [[0, 1, 58], [0.17, 0.7, 52]]) {
      const o = new OscillatorNode(ctx, { type: 'sine', frequency: f }), g = new GainNode(ctx, { gain: 0 });
      o.frequency.setValueAtTime(f * 1.4, t0 + dt); o.frequency.exponentialRampToValueAtTime(f, t0 + dt + 0.05);
      g.gain.setValueAtTime(0, t0 + dt); g.gain.linearRampToValueAtTime(vol * a, t0 + dt + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t0 + dt + 0.2);
      o.connect(g); g.connect(this.sfx); o.start(t0 + dt); o.stop(t0 + dt + 0.25);
    }
  },
  /** Grilo: trinado agudo em pulsos. */
  cricket(pos, vol = 0.15) {
    if (!this.ctx) return; const ctx = this.ctx, t0 = ctx.currentTime, f = rand(4200, 5200);
    const p = this.panner(pos.x, pos.y, pos.z, 1, 1.2); p.connect(this.sfx);
    const o = new OscillatorNode(ctx, { type: 'sine', frequency: f }), g = new GainNode(ctx, { gain: 0 }); o.connect(g); g.connect(p);
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) { const a = t0 + i * 0.075; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(vol, a + 0.008); g.gain.linearRampToValueAtTime(0, a + 0.045); }
    o.start(t0); o.stop(t0 + n * 0.075 + 0.05);
  },
  /** Sapo: coaxar grave e áspero. */
  frog(pos, vol = 0.5) {
    if (!this.ctx) return; const ctx = this.ctx, t0 = ctx.currentTime, f = rand(140, 220), reps = 1 + Math.floor(Math.random() * 3);
    const p = this.panner(pos.x, pos.y, pos.z, 2, 1); p.connect(this.sfx); const e = new GainNode(ctx, { gain: 0.25 }); p.connect(e); e.connect(this.envIn);
    for (let r = 0; r < reps; r++) {
      const a = t0 + r * 0.32, o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f }), am = new OscillatorNode(ctx, { type: 'square', frequency: rand(28, 40) });
      const amg = new GainNode(ctx, { gain: 0.5 }), g = new GainNode(ctx, { gain: 0 }), bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: f * 3.2, Q: 2.5 });
      am.connect(amg); amg.connect(g.gain); o.connect(bp); bp.connect(g); g.connect(p);
      g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(vol, a + 0.02); g.gain.setTargetAtTime(0, a + 0.16, 0.03);
      o.frequency.setValueAtTime(f * 0.9, a); o.frequency.linearRampToValueAtTime(f * 1.1, a + 0.2);
      o.start(a); am.start(a); o.stop(a + 0.3); am.stop(a + 0.3);
    }
  },
  /** Coruja: "hu… hu-huuu" grave, longe, com eco. */
  owl(pos, vol = 0.6) {
    if (!this.ctx) return; const ctx = this.ctx, t0 = ctx.currentTime, f = rand(330, 390);
    const p = this.panner(pos.x, pos.y, pos.z, 6, 1); p.connect(this.sfx); const e = new GainNode(ctx, { gain: 0.6 }); p.connect(e); e.connect(this.envIn);
    for (const [dt, len, k] of [[0, 0.35, 1], [0.75, 0.16, 0.95], [0.98, 0.6, 1]]) {
      const a = t0 + dt, o = new OscillatorNode(ctx, { type: 'sine', frequency: f * k }), o2 = new OscillatorNode(ctx, { type: 'sine', frequency: f * k * 2 });
      const g = new GainNode(ctx, { gain: 0 }), g2 = new GainNode(ctx, { gain: 0.08 });
      o.connect(g); o2.connect(g2); g2.connect(g); g.connect(p);
      o.frequency.setValueAtTime(f * k * 1.06, a); o.frequency.exponentialRampToValueAtTime(f * k * 0.94, a + len);
      g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(vol, a + 0.06); g.gain.setTargetAtTime(0, a + len - 0.08, 0.05);
      o.start(a); o2.start(a); o.stop(a + len + 0.3); o2.stop(a + len + 0.3);
    }
  },
  /** Respingo de água (peixe pulando, remo). */
  splash(pos, vol = 0.5, size = 1) {
    if (!this.ctx) return; const ctx = this.ctx, t0 = ctx.currentTime;
    const p = this.panner(pos.x, pos.y, pos.z, 2, 1); p.connect(this.sfx);
    const s = new AudioBufferSourceNode(ctx, { buffer: this.noise(), playbackRate: 1.5 + Math.random() }), bp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 1800 / size, Q: 0.8 }), g = new GainNode(ctx, { gain: 0 });
    s.connect(bp); bp.connect(g); g.connect(p);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.25 * size);
    s.start(t0, Math.random() * 6, 0.6 * size);
  },
  /** Estalo de lenha queimando. */
  crackle(pos, vol = 0.4) {
    if (!this.ctx) return; const ctx = this.ctx, t0 = ctx.currentTime;
    const p = this.panner(pos.x, pos.y, pos.z, 1.5, 1.1); p.connect(this.sfx);
    const s = new AudioBufferSourceNode(ctx, { buffer: this.noise(), playbackRate: rand(2, 4) }), hp = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: rand(1500, 5000), Q: 1.2 }), g = new GainNode(ctx, { gain: 0 });
    s.connect(hp); hp.connect(g); g.connect(p);
    const n = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) { const a = t0 + i * rand(0.01, 0.04); g.gain.setValueAtTime(vol * rand(0.4, 1), a); g.gain.exponentialRampToValueAtTime(0.001, a + rand(0.008, 0.03)); }
    s.start(t0, Math.random() * 6, 0.2);
  },
  /** Mistura da acústica conforme o lugar (0..1 cada). */
  setAcoustics({ forest = 0.5, open = 0.2, echo = 0 }) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.fG.gain.setTargetAtTime(forest * 0.9, t, 0.6); this.bG.gain.setTargetAtTime(open * 0.6, t, 0.6); this.eG.gain.setTargetAtTime(echo * 0.5, t, 0.6);
  },
};
