// Som gerado na hora, sem arquivos: torcida que cresce com o perigo, chute, quique, apito, grito de gol e lamento.
const cl = (x, a, b) => Math.min(b, Math.max(a, x));
export class Som {
  constructor() { this.on = true; this.cx = null; this.pv = [0, 0, 0]; this.perigo = 0; }
  /** precisa de um toque na tela para começar */
  ligar() {
    if (!this.on) return; if (this.cx) { this.cx.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = this.cx = new A(), m = this.m = c.createGain(), k = c.createDynamicsCompressor(); m.gain.value = .8; m.connect(k); k.connect(c.destination);
    const n = c.sampleRate * 4, r = this.ruido = c.createBuffer(2, n, c.sampleRate); for (let q = 0; q < 2; q++) { const d = r.getChannelData(q); let a = 0, b = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; a = a * .985 + w * .10; b = b * .8 + w * .2; d[i] = a * .8 + b * .35; } for (let i = 0; i < 2000; i++) d[i] = d[i] * i / 2000 + d[n - 2000 + i] * (1 - i / 2000); }
    // três camadas: rumor grave, vozes e agudos de empolgação
    this.cam = [[320, .7, .30], [760, 1.1, .20], [1700, .9, .05]].map(([f, q, g], i) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), v = c.createGain(); s.buffer = r; s.loop = true; s.loopEnd = 4 - 2000 / c.sampleRate; s.playbackRate.value = [.8, 1, 1.13][i]; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; v.gain.value = 0; s.connect(b); b.connect(v); v.connect(m); s.start(0, i); return { b, v, g }; });
  }
  ativo() { return this.on && this.cx && this.cx.state === 'running'; }
  calar(x) { if (this.cx) x ? this.cx.suspend() : this.on && this.cx.resume(); }
  _sopro(f, q, g, ata, dur, t = 0) { const c = this.cx, s = c.createBufferSource(), b = c.createBiquadFilter(), v = c.createGain(), a = c.currentTime + t; s.buffer = this.ruido; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; v.gain.setValueAtTime(1e-4, a); v.gain.exponentialRampToValueAtTime(g, a + ata); v.gain.exponentialRampToValueAtTime(1e-4, a + dur); s.connect(b); b.connect(v); v.connect(this.m); s.start(a, Math.random() * 3); s.stop(a + dur); return b; }
  chute(f) { if (!this.ativo()) return; const c = this.cx, t = c.currentTime, o = c.createOscillator(), v = c.createGain(); o.frequency.setValueAtTime(150 + f * 60, t); o.frequency.exponentialRampToValueAtTime(52, t + .09); v.gain.setValueAtTime(.3 + f * 1.3, t); v.gain.exponentialRampToValueAtTime(1e-4, t + .13); o.connect(v); v.connect(this.m); o.start(t); o.stop(t + .14); this._sopro(900 + f * 900, .8, .12 + f * .8, .003, .06); }
  apito(n = 1) { if (!this.ativo()) return; const c = this.cx; let t = c.currentTime; for (let i = 0; i < n; i++) { const d = i === n - 1 ? .55 : .16, v = c.createGain(), l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 38; lg.gain.value = 160; l.connect(lg); for (const f of [2850, 3120]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f; lg.connect(o.frequency); o.connect(v); o.start(t); o.stop(t + d); } l.start(t); l.stop(t + d); v.gain.setValueAtTime(1e-4, t); v.gain.linearRampToValueAtTime(.09, t + .02); v.gain.setValueAtTime(.09, t + d - .05); v.gain.linearRampToValueAtTime(1e-4, t + d); v.connect(this.m); t += d + .1; } }
  gol(nosso) { if (!this.ativo()) return; const g = nosso ? 1 : .5; this._sopro(620, .7, .9 * g, .25, 5.5); this._sopro(1150, .9, .55 * g, .35, 4.5); this._sopro(2100, 1.2, .16 * g, .3, 3.5); this.perigo = 1; }
  uh() { if (!this.ativo()) return; const b = this._sopro(720, 1.4, .5, .12, 1.3), t = this.cx.currentTime; b.frequency.setValueAtTime(820, t); b.frequency.exponentialRampToValueAtTime(430, t + 1.2); }
  lance(t) { if (/^Falta de|Impedimento|Pênalti!|Mão na bola/.test(t)) this.apito(1); else if (/Espalmou|Defesa do goleiro|Tiro de meta/.test(t) && this.perigo > .55) this.uh(); }
  passo(dt, P, jogo) {
    if (!this.ativo()) return; const b = P.b, v = b.vel, p = this.pv, dv = Math.hypot(v.x - p[0], v.y - p[1], v.z - p[2]); if (jogo && dv > 2.4 && !(b.presa && b.presa.tipo === 'mao') && dt < .1) this.chute(cl((dv - 2) / 26, 0, 1)); p[0] = v.x; p[1] = v.y; p[2] = v.z;
    const x = Math.abs(b.pos.x), q = !jogo ? .1 : P.fase === 'gol' ? 1 : cl((x - 14) / 34, 0, 1) * cl(1.25 - Math.abs(b.pos.z) / 40, .4, 1) + (P.chute ? .3 : 0); this.perigo += (q - this.perigo) * Math.min(1, dt * (q > this.perigo ? 1.6 : .5)); this.t = (this.t || 0) + dt; const onda = 1 + .14 * Math.sin(this.t * .7) + .09 * Math.sin(this.t * 1.9 + 1), G = [.5 + this.perigo * .7, .35 + this.perigo * 1.3, .1 + this.perigo * 2.6], a = this.cx.currentTime; this.cam.forEach((L, i) => L.v.gain.setTargetAtTime(L.g * G[i] * onda, a, .12));
  }
}
