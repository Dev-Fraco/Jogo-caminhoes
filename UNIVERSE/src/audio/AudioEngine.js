/** Som sintetizado (WebAudio) e falas do controle de voo. Só liga depois de um gesto do jogador. */
import { mixFor } from './mix.js';

const KEY = 'universe.volume';
const clipUrl = (name) => new URL(`audio/${name}.mp3`, document.baseURI).href;

export class AudioEngine {
  constructor(bus) {
    this.bus = bus; this.clips = new Map();
    this.volume = this.#saved();
    this.muted = false;
    bus.on('audio:voice', ({ clip }) => this.voice(clip));
    bus.on('command:mute-toggle', () => { this.muted = !this.muted; this.#level(); bus.emit('audio:changed', { muted: this.muted, volume: this.volume }); });
    bus.on('command:volume', ({ value }) => { this.volume = value; this.muted = false; try { localStorage.setItem(KEY, String(value)); } catch { /* armazenamento bloqueado */ } this.#level(); bus.emit('audio:changed', { muted: false, volume: value }); });
    for (const e of ['flight:regime-changed', 'flight:assist-changed', 'nav:target-changed']) bus.on(e, () => this.#blip(e === 'nav:target-changed' ? 740 : 520, 0.05));
    bus.on('flight:wormhole', () => this.#sweep(90, 420, 1.6)); bus.on('flight:wormhole-exit', () => this.#sweep(420, 80, 1.1));
    bus.on('flight:floor-contact', () => { this.#blip(330, 0.16); setTimeout(() => this.#blip(262, 0.22), 170); });
  }
  #saved() { try { const v = Number(localStorage.getItem(KEY) ?? NaN); return v >= 0 && v <= 1 ? v : 0.8; } catch { return 0.8; } }

  /** Chamar dentro do clique inicial. */
  start() {
    if (this.ctx) return;
    const Ctx = window.AudioContext ?? window.webkitAudioContext;
    if (!Ctx) return;
    const c = this.ctx = new Ctx();
    c.resume?.().catch(() => {});
    this.master = c.createGain();
    const limiter = c.createDynamicsCompressor(); limiter.threshold.value = -14; limiter.ratio.value = 6;
    this.master.connect(limiter).connect(c.destination);
    this.effects = c.createGain(); this.effects.connect(this.master);
    this.speech = c.createGain(); this.speech.gain.value = 1.1; this.speech.connect(this.master);
    this.#level(0);
    const brown = this.#noise(4, true), white = this.#noise(3, false);
    const chain = (buffer, type, freq, q) => {
      const src = c.createBufferSource(); src.buffer = buffer; src.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = 0;
      src.connect(f).connect(g).connect(this.effects); src.start(0, Math.random());
      return { f, g };
    };
    this.rumble = chain(brown, 'lowpass', 120, 0.6);
    this.roar = chain(white, 'bandpass', 620, 0.5);
    this.wind = chain(white, 'bandpass', 300, 0.8);
    this.cabin = chain(brown, 'bandpass', 170, 0.7);
    // Dois osciladores quase afinados: batimento lento do reator.
    this.toneGain = c.createGain(); this.toneGain.gain.value = 0; this.toneGain.connect(this.effects);
    this.tones = [1, 1.013, 1.502].map((k) => { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = 40 * k; o.connect(this.toneGain); o.start(); return { o, k }; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) c.suspend(); else c.resume(); });
    for (const n of ['pronta', 'ignicao', 'decolagem', 'subida', 'comandos', ...Array.from({ length: 10 }, (_, i) => `n${i + 1}`)]) this.#clip(n);
  }
  #level(ramp = 0.05) { if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, ramp || 0.001); }

  #noise(seconds, brown) {
    const { ctx } = this, n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w * 0.6; }
    // Emenda do laço por fusão cruzada, para não estalar.
    const f = Math.floor(ctx.sampleRate * 0.1);
    for (let i = 0; i < f; i++) d[n - f + i] = d[n - f + i] * (1 - i / f) + d[i] * (i / f);
    return b;
  }

  #clip(name) {
    if (!this.clips.has(name)) {
      this.clips.set(name, fetch(clipUrl(name)).then((r) => { if (!r.ok) throw new Error(`áudio ${r.status}`); return r.arrayBuffer(); })
        .then((b) => this.ctx.decodeAudioData(b)).catch((e) => { this.clips.delete(name); console.warn(`fala ${name}: ${e.message}`); return null; }));
    }
    return this.clips.get(name);
  }
  async voice(name) {
    if (!this.ctx) return;
    const asked = this.ctx.currentTime, buffer = await this.#clip(name);
    if (!buffer || this.ctx.currentTime - asked > 0.7) return;    // fala atrasada confunde mais que ajuda
    try { this.speaking?.stop(); } catch { /* já terminou */ }
    const s = this.ctx.createBufferSource(); s.buffer = buffer; s.connect(this.speech); s.start();
    this.speaking = s;
    // Abaixa os motores sob a fala.
    const g = this.effects.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setTargetAtTime(0.55, t, 0.08); g.setTargetAtTime(1, t + buffer.duration, 0.4);
  }
  #blip(freq, seconds) {
    const { ctx } = this; if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = 'sine'; o.frequency.value = freq; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0005, t + seconds + 0.08);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + seconds + 0.1);
  }

  /** Entrada e saída do túnel: um deslizar de tom sentido pela estrutura. */
  #sweep(from, to, seconds) {
    const { ctx } = this; if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = 'triangle'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + seconds * 0.25); g.gain.exponentialRampToValueAtTime(0.0006, t + seconds);
    o.connect(g).connect(this.effects); o.start(t); o.stop(t + seconds + 0.05);
  }

  /** Passo no piso de borracha: um sopro curto e grave. */
  step(run) {
    const { ctx } = this; if (!ctx) return;
    this.soft ??= this.#noise(0.5, true);
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = this.soft; f.type = 'lowpass'; f.frequency.value = 210 + Math.random() * 90;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(run ? 0.55 : 0.34, t + 0.012); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    s.connect(f).connect(g).connect(this.effects); s.start(t, Math.random() * 0.2); s.stop(t + 0.2);
  }

  update(state) {
    if (!this.ctx) return;
    const m = this.levels = mixFor(state), t = this.ctx.currentTime, set = (p, v, k = 0.09) => p.setTargetAtTime(v, t, k);
    set(this.rumble.g.gain, m.rumble * 1.5); set(this.rumble.f.frequency, m.rumbleCutoff);
    set(this.roar.g.gain, m.roar); set(this.wind.g.gain, m.wind); set(this.wind.f.frequency, m.windPitch, 0.3);
    set(this.cabin.g.gain, m.cabin); set(this.toneGain.gain, m.tone);
    for (const { o, k } of this.tones) set(o.frequency, m.tonePitch * k, 0.4);
  }
}
