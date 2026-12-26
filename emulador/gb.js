// Núcleo de Game Boy e Game Boy Color.
// Uso: const gb = new GB(bytesDaRom, { sampleRate, onAudio(l, r) }); gb.frame(); gb.fb (Uint32 ABGR, 160x144)
(function (root) {
'use strict';

const DUTY = [0b00000001, 0b10000001, 0b10000111, 0b01111110];
const DIVISOR = [8, 16, 32, 48, 64, 80, 96, 112];
const TIMER_BIT = [512, 8, 32, 128];
// Bits que sempre leem 1 nos registradores de som FF10-FF2F
const APU_OR = [0x80,0x3f,0,0xff,0xbf, 0xff,0x3f,0,0xff,0xbf, 0x7f,0xff,0x9f,0xff,0xbf, 0xff,0xff,0,0,0xbf, 0,0,0x70,
  0xff,0xff,0xff,0xff,0xff,0xff,0xff,0xff,0xff];
const RAM_SIZE = [0, 0x2000, 0x2000, 0x8000, 0x20000, 0x10000];
const SKIP_STATE = new Set(['rom', 'opts', 'fb', 'romMask', 'ramMask', 'serialText', 'frameDone']);

const rgba = (r, g, b) => (255 << 24 | b << 16 | g << 8 | r) >>> 0;
const channel = () => ({ on: 0, dac: 0, len: 0, le: 0, timer: 0, freq: 0, pos: 0, vol: 0, env: 0, acc: 0, duty: 0 });

class GB {
  constructor(rom, opts = {}) {
    if (rom.length < 0x150) throw new Error('Arquivo pequeno demais para ser um jogo de Game Boy.');
    let size = 0x8000;
    while (size < rom.length) size *= 2;
    this.rom = new Uint8Array(size).fill(0xff);
    this.rom.set(rom);
    this.romMask = size / 0x4000 - 1;
    this.opts = { sampleRate: 48000, onAudio: null, correctColors: true, shades: [0xe8f0d0, 0xa0b878, 0x506848, 0x182820], ...opts };
    this.fb = new Uint32Array(160 * 144);
    this.serialText = '';
    this.reset();
  }

  static isCartridge(d) { // confere o checksum do cabeçalho
    if (d.length < 0x150) return false;
    let x = 0;
    for (let i = 0x134; i <= 0x14c; i++) x = (x - d[i] - 1) & 255;
    return x === d[0x14d];
  }

  reset() {
    const rom = this.rom, type = rom[0x147];
    this.cgb = rom[0x143] & 0x80 ? 1 : 0;
    this.mbc = type === 0 || type === 8 || type === 9 ? 0 : type <= 3 ? 1 : type <= 6 ? 2 :
      type >= 0x0f && type <= 0x13 ? 3 : type >= 0x19 && type <= 0x1e ? 5 : -1;
    if (this.mbc < 0) throw new Error('Este cartucho usa um chip que ainda não é suportado (tipo ' + type.toString(16) + ').');
    this.hasRtc = type === 0x0f || type === 0x10 ? 1 : 0;
    this.battery = [3, 6, 9, 0x0f, 0x10, 0x13, 0x1b, 0x1e].includes(type) ? 1 : 0;
    this.rumble = type >= 0x1c ? 1 : 0;
    const ramSize = this.mbc === 2 ? 512 : RAM_SIZE[rom[0x149]] || 0;
    this.cram = new Uint8Array(ramSize);
    this.ramMask = Math.max(0, ramSize / 0x2000 - 1);
    this.ramOn = 0; this.romBank = 1; this.bankHi = 0; this.bankMode = 0; this.ramBank = 0;
    this.rtcBase = Date.now(); this.rtcHalt = 0; this.rtcStop = 0; this.rtcCarry = 0;
    this.rtc = new Uint8Array(5); this.rtcLatch = 0xff;

    this.vram = new Uint8Array(0x4000); this.wram = new Uint8Array(0x8000);
    this.oam = new Uint8Array(160); this.hram = new Uint8Array(127); this.io = new Uint8Array(128);
    this.vbk = 0; this.svbk = 1; this.ds = 0; this.key1 = 0;
    this.bgPal = new Uint8Array(64).fill(0xff); this.obPal = new Uint8Array(64).fill(0xff);
    this.bgCol = new Uint32Array(32).fill(0xffffffff); this.obCol = new Uint32Array(32).fill(0xffffffff);
    this.bcps = 0; this.ocps = 0;
    this.hdmaSrc = 0; this.hdmaDst = 0; this.hdmaLen = 0; this.hdmaOn = 0; this.hdmaReq = 0;

    const c = this.cgb;
    this.a = c ? 0x11 : 1; this.fz = 1; this.fn = 0; this.fh = c ? 0 : 1; this.fc = c ? 0 : 1;
    this.b = 0; this.c = c ? 0 : 0x13; this.d = c ? 0xff : 0; this.e = c ? 0x56 : 0xd8;
    this.h = c ? 0 : 1; this.l = c ? 0x0d : 0x4d; this.sp = 0xfffe; this.pc = 0x100;
    this.ime = 0; this.ei = 0; this.halted = 0; this.haltBug = 0; this.ie = 0; this.if = 1;

    this.div = 0xabcc; this.tima = 0; this.tma = 0; this.tac = 0; this.timaReload = 0;
    this.joyp = 0x30; this.keys = 0; // bits: direita, esquerda, cima, baixo, A, B, select, start
    this.sb = 0; this.sc = 0; this.serial = 0;
    this.dmaSrc = 0; this.dmaPos = 160; this.dmaReg = 0xff;

    this.lcdc = 0x91; this.stat = 0; this.scy = 0; this.scx = 0; this.ly = 0; this.lyc = 0;
    this.bgp = 0xfc; this.obp0 = 0xff; this.obp1 = 0xff; this.wy = 0; this.wx = 0;
    this.mode = 2; this.dot = 0; this.nextDot = 80; this.statLine = 0; this.wly = 0; this.wyHit = 0;
    this.bgIdx = new Uint8Array(160); this.taken = new Uint8Array(160); this.cyc = 0; this.frameDone = false;

    this.apuOn = 1; this.nr = new Uint8Array(0x20); this.wave = new Uint8Array(16);
    this.ch1 = channel(); this.ch2 = channel(); this.ch3 = channel(); this.ch4 = channel();
    this.ch4.lfsr = 0x7fff;
    this.sweep = { on: 0, timer: 0, shadow: 0, neg: 0 };
    this.seq = 0; this.apuPend = 0; this.apuSpan = 0; this.sampleErr = 0;
    this.period = 4194304 / this.opts.sampleRate; this.nextSample = this.period;
    this.capL = 0; this.capR = 0; this.capK = Math.pow(0.999958, this.period);
    this.nr[0x14] = 0x77; this.nr[0x15] = 0xf3;
    this.fb.fill(0xffffffff);
  }

  // ---------- estado e bateria ----------
  saveState() {
    const s = {};
    for (const k of Object.keys(this)) {
      if (SKIP_STATE.has(k)) continue;
      const v = this[k];
      s[k] = ArrayBuffer.isView(v) ? v.slice() : typeof v === 'object' ? { ...v } : v;
    }
    return s;
  }
  loadState(s) {
    const { period, capK } = this;
    for (const k of Object.keys(s)) {
      const v = s[k];
      if (ArrayBuffer.isView(v)) this[k].set(v);
      else if (typeof v === 'object') Object.assign(this[k], v);
      else this[k] = v;
    }
    this.period = period; this.capK = capK; this.nextSample = period;
  }
  getBattery() {
    if (!this.battery) return null;
    if (!this.hasRtc) return this.cram.slice();
    const out = new Uint8Array(this.cram.length + 24);
    out.set(this.cram);
    new Float64Array(out.buffer, this.cram.length, 3).set([this.rtcBase, this.rtcHalt, this.rtcStop]);
    return out;
  }
  setBattery(d) {
    const n = this.cram.length;
    this.cram.set(d.subarray(0, n));
    if (this.hasRtc && d.length === n + 24) {
      const v = new Float64Array(d.slice(n).buffer);
      this.rtcBase = v[0]; this.rtcHalt = v[1]; this.rtcStop = v[2];
    }
  }

  setKey(bit, down) {
    const old = this.keys;
    this.keys = down ? old | 1 << bit : old & ~(1 << bit);
    if (this.keys & ~old) this.if |= 16;
  }

  frame() {
    this.frameDone = false;
    this.cyc = 0;
    const limit = this.lcdc & 128 ? 70400 : 70224;
    while (!this.frameDone && this.cyc < limit) this.step();
  }

  // ---------- relógio: 1 ciclo de máquina (4 clocks da CPU) ----------
  tick() {
    if (this.timaReload) { this.timaReload = 0; this.tima = this.tma; this.if |= 4; }
    const old = this.div, div = this.div = old + 4 & 0xffff, fell = old & ~div;
    if (this.tac & 4 && fell & TIMER_BIT[this.tac & 3]) this.incTima();
    if (fell & (this.ds ? 0x2000 : 0x1000) && this.apuOn) { this.apuSync(); this.apuSeq(); }
    if (this.dmaPos < 160) { this.oam[this.dmaPos] = this.read(this.dmaSrc + this.dmaPos); this.dmaPos++; }
    if (this.serial && (this.serial -= 4) <= 0) { this.serial = 0; this.sb = 0xff; this.sc &= 0x7f; this.if |= 8; }
    const n = this.ds ? 2 : 4;
    this.cyc += n;
    if (this.lcdc & 128 && (this.dot += n) >= this.nextDot) this.ppuEvent();
    if ((this.apuPend += n) + this.apuSpan >= this.nextSample) this.apuSample();
  }
  incTima() {
    if (++this.tima > 255) { this.tima = 0; this.timaReload = 1; }
  }

  // ---------- memória ----------
  rd(a) { this.tick(); return this.read(a); }
  wr(a, v) { this.tick(); this.write(a, v); }

  read(a) {
    switch (a >> 12) {
      case 0: case 1: case 2: case 3:
        if (this.mbc === 1 && this.bankMode) return this.rom[(this.bankHi << 5 & this.romMask) * 0x4000 + a];
        return this.rom[a];
      case 4: case 5: case 6: case 7: {
        const bank = this.mbc === 1 ? this.bankHi << 5 | this.romBank : this.romBank;
        return this.rom[(bank & this.romMask) * 0x4000 + (a & 0x3fff)];
      }
      case 8: case 9: return this.vram[this.vbk * 0x2000 + (a & 0x1fff)];
      case 10: case 11: return this.readCart(a & 0x1fff);
      case 12: case 14: return this.wram[a & 0xfff];
      case 13: return this.wram[this.svbk * 0x1000 + (a & 0xfff)];
      default:
        if (a < 0xfe00) return this.wram[this.svbk * 0x1000 + (a & 0xfff)];
        if (a < 0xfea0) return this.dmaPos < 160 ? 0xff : this.oam[a - 0xfe00];
        if (a < 0xff00) return 0;
        if (a < 0xff80) return this.readIO(a & 0x7f);
        if (a < 0xffff) return this.hram[a - 0xff80];
        return this.ie;
    }
  }
  write(a, v) {
    switch (a >> 12) {
      case 0: case 1: case 2: case 3: case 4: case 5: case 6: case 7: this.writeMbc(a, v); break;
      case 8: case 9: this.vram[this.vbk * 0x2000 + (a & 0x1fff)] = v; break;
      case 10: case 11: this.writeCart(a & 0x1fff, v); break;
      case 12: case 14: this.wram[a & 0xfff] = v; break;
      case 13: this.wram[this.svbk * 0x1000 + (a & 0xfff)] = v; break;
      default:
        if (a < 0xfe00) this.wram[this.svbk * 0x1000 + (a & 0xfff)] = v;
        else if (a < 0xfea0) { if (this.dmaPos >= 160) this.oam[a - 0xfe00] = v; }
        else if (a < 0xff00) return;
        else if (a < 0xff80) this.writeIO(a & 0x7f, v);
        else if (a < 0xffff) this.hram[a - 0xff80] = v;
        else this.ie = v;
    }
  }

  cartAddr(a) {
    const bank = this.mbc === 1 ? (this.bankMode ? this.bankHi : 0) : this.mbc === 5 && this.rumble ? this.ramBank & 7 : this.ramBank;
    return (bank & this.ramMask) * 0x2000 + a;
  }
  readCart(a) {
    if (!this.ramOn && this.mbc) return 0xff;
    if (this.mbc === 2) return this.cram[a & 511] | 0xf0;
    if (this.mbc === 3 && this.ramBank >= 8) return this.hasRtc && this.ramBank < 13 ? this.rtc[this.ramBank - 8] : 0xff;
    return this.cram.length ? this.cram[this.cartAddr(a)] : 0xff;
  }
  writeCart(a, v) {
    if (!this.ramOn && this.mbc) return;
    if (this.mbc === 2) this.cram[a & 511] = v & 15;
    else if (this.mbc === 3 && this.ramBank >= 8) { if (this.hasRtc && this.ramBank < 13) this.writeRtc(this.ramBank - 8, v); }
    else if (this.cram.length) this.cram[this.cartAddr(a)] = v;
  }
  writeMbc(a, v) {
    const zone = a >> 13;
    if (this.mbc === 1) {
      if (zone === 0) this.ramOn = (v & 15) === 10 ? 1 : 0;
      else if (zone === 1) this.romBank = v & 31 || 1;
      else if (zone === 2) this.bankHi = v & 3;
      else this.bankMode = v & 1;
    } else if (this.mbc === 2) {
      if (zone > 1) return;
      if (a & 0x100) this.romBank = v & 15 || 1;
      else this.ramOn = (v & 15) === 10 ? 1 : 0;
    } else if (this.mbc === 3) {
      if (zone === 0) this.ramOn = (v & 15) === 10 ? 1 : 0;
      else if (zone === 1) this.romBank = v || 1;
      else if (zone === 2) this.ramBank = v & 15;
      else { if (this.rtcLatch === 0 && v === 1) this.latchRtc(); this.rtcLatch = v; }
    } else if (this.mbc === 5) {
      if (zone === 0) this.ramOn = (v & 15) === 10 ? 1 : 0;
      else if (a < 0x3000) this.romBank = this.romBank & 0x100 | v;
      else if (a < 0x4000) this.romBank = this.romBank & 0xff | (v & 1) << 8;
      else if (zone === 2) this.ramBank = v & 15;
    }
  }
  // Relógio do cartucho (MBC3): segue o relógio real do celular
  rtcSeconds() { return this.rtcStop ? this.rtcHalt : Math.max(0, Math.floor((Date.now() - this.rtcBase) / 1000)); }
  latchRtc() {
    const s = this.rtcSeconds(), days = Math.floor(s / 86400);
    this.rtc.set([s % 60, Math.floor(s / 60) % 60, Math.floor(s / 3600) % 24, days & 255,
      days >> 8 & 1 | (this.rtcStop ? 0x40 : 0) | (days > 511 ? 0x80 : 0)]);
  }
  writeRtc(i, v) {
    this.latchRtc();
    this.rtc[i] = v;
    const r = this.rtc;
    const total = r[0] + r[1] * 60 + r[2] * 3600 + (r[3] + (r[4] & 1) * 256) * 86400;
    this.rtcStop = r[4] >> 6 & 1; this.rtcHalt = total; this.rtcBase = Date.now() - total * 1000;
  }

  readIO(r) {
    if (r >= 0x10 && r < 0x30) {
      if (r !== 0x26) return this.nr[r - 0x10] | APU_OR[r - 0x10];
      this.apuSync();
      return this.apuOn << 7 | 0x70 | this.ch4.on << 3 | this.ch3.on << 2 | this.ch2.on << 1 | this.ch1.on;
    }
    if (r >= 0x30 && r < 0x40) {
      if (!this.ch3.on) return this.wave[r - 0x30];
      this.apuSync(); return this.wave[this.ch3.pos >> 1];
    }
    switch (r) {
      case 0x00: {
        let k = 15;
        if (!(this.joyp & 16)) k &= ~this.keys;
        if (!(this.joyp & 32)) k &= ~(this.keys >> 4);
        return 0xc0 | this.joyp | k & 15;
      }
      case 0x01: return this.sb;
      case 0x02: return this.sc | 0x7e;
      case 0x04: return this.div >> 8;
      case 0x05: return this.tima;
      case 0x06: return this.tma;
      case 0x07: return this.tac | 0xf8;
      case 0x0f: return this.if | 0xe0;
      case 0x40: return this.lcdc;
      case 0x41: return 0x80 | this.stat | (this.ly === this.lyc ? 4 : 0) | this.mode;
      case 0x42: return this.scy;
      case 0x43: return this.scx;
      case 0x44: return this.ly;
      case 0x45: return this.lyc;
      case 0x46: return this.dmaReg;
      case 0x47: return this.bgp;
      case 0x48: return this.obp0;
      case 0x49: return this.obp1;
      case 0x4a: return this.wy;
      case 0x4b: return this.wx;
    }
    if (!this.cgb) return 0xff;
    switch (r) {
      case 0x4d: return this.ds << 7 | 0x7e | this.key1;
      case 0x4f: return 0xfe | this.vbk;
      case 0x55: return this.hdmaOn ? this.hdmaLen - 1 & 0x7f : this.hdmaLen ? 0x80 | this.hdmaLen - 1 : 0xff;
      case 0x68: return this.bcps | 0x40;
      case 0x69: return this.bgPal[this.bcps & 63];
      case 0x6a: return this.ocps | 0x40;
      case 0x6b: return this.obPal[this.ocps & 63];
      case 0x70: return 0xf8 | this.svbk;
      case 0x6c: case 0x72: case 0x73: case 0x74: return this.io[r];
      case 0x56: return 0x3e | this.io[r];
    }
    return 0xff;
  }

  writeIO(r, v) {
    if (r >= 0x10 && r < 0x40) { this.apuSync(); this.writeApu(r, v); return; }
    switch (r) {
      case 0x00: this.joyp = v & 0x30; return;
      case 0x01: this.sb = v; return;
      case 0x02:
        this.sc = v & 0x83;
        if ((v & 0x81) === 0x81) { this.serialText += String.fromCharCode(this.sb); this.serial = 4096; }
        return;
      case 0x04: {
        const old = this.div;
        this.div = 0;
        if (this.tac & 4 && old & TIMER_BIT[this.tac & 3]) this.incTima();
        if (old & (this.ds ? 0x2000 : 0x1000) && this.apuOn) { this.apuSync(); this.apuSeq(); }
        return;
      }
      case 0x05: this.tima = v; this.timaReload = 0; return;
      case 0x06: this.tma = v; return;
      case 0x07: {
        const before = this.tac & 4 && this.div & TIMER_BIT[this.tac & 3];
        this.tac = v & 7;
        if (before && !(this.tac & 4 && this.div & TIMER_BIT[this.tac & 3])) this.incTima();
        return;
      }
      case 0x0f: this.if = v & 31; return;
      case 0x40: {
        const was = this.lcdc & 128;
        this.lcdc = v;
        if (was && !(v & 128)) { this.ly = 0; this.dot = 0; this.mode = 0; this.statLine = 0; this.wly = 0; this.fb.fill(this.cgb ? 0xffffffff : this.shade(0)); }
        else if (!was && v & 128) { this.dot = 4; this.nextDot = 80; this.mode = 2; this.wly = 0; this.wyHit = this.wy === 0 ? 1 : 0; this.checkStat(); }
        return;
      }
      case 0x41: this.stat = v & 0x78; if (this.lcdc & 128) this.checkStat(); return;
      case 0x42: this.scy = v; return;
      case 0x43: this.scx = v; return;
      case 0x45: this.lyc = v; if (this.lcdc & 128) this.checkStat(); return;
      case 0x46: this.dmaReg = v; this.dmaSrc = (v >= 0xe0 ? v - 0x20 : v) << 8; this.dmaPos = 0; return;
      case 0x47: this.bgp = v; return;
      case 0x48: this.obp0 = v; return;
      case 0x49: this.obp1 = v; return;
      case 0x4a: this.wy = v; return;
      case 0x4b: this.wx = v; return;
    }
    if (!this.cgb) return;
    switch (r) {
      case 0x4d: this.key1 = v & 1; return;
      case 0x4f: this.vbk = v & 1; return;
      case 0x51: this.hdmaSrc = this.hdmaSrc & 0xff | v << 8; return;
      case 0x52: this.hdmaSrc = this.hdmaSrc & 0xff00 | v & 0xf0; return;
      case 0x53: this.hdmaDst = this.hdmaDst & 0xff | (v & 0x1f) << 8; return;
      case 0x54: this.hdmaDst = this.hdmaDst & 0xff00 | v & 0xf0; return;
      case 0x55:
        if (this.hdmaOn && !(v & 128)) { this.hdmaOn = 0; return; }
        this.hdmaLen = (v & 127) + 1;
        if (v & 128) { this.hdmaOn = 1; if (this.mode === 0) this.hdmaReq = 1; }
        else while (this.hdmaLen) this.hdmaBlock();
        return;
      case 0x68: this.bcps = v & 0xbf; return;
      case 0x69: this.setPal(this.bgPal, this.bgCol, this.bcps, v); if (this.bcps & 128) this.bcps = 128 | this.bcps + 1 & 63; return;
      case 0x6a: this.ocps = v & 0xbf; return;
      case 0x6b: this.setPal(this.obPal, this.obCol, this.ocps, v); if (this.ocps & 128) this.ocps = 128 | this.ocps + 1 & 63; return;
      case 0x70: this.svbk = v & 7 || 1; return;
      case 0x6c: case 0x56: case 0x72: case 0x73: case 0x74: this.io[r] = v;
    }
  }
  hdmaBlock() {
    for (let i = 0; i < 16; i++) {
      this.vram[this.vbk * 0x2000 + this.hdmaDst] = this.read(this.hdmaSrc);
      this.hdmaSrc = this.hdmaSrc + 1 & 0xffff; this.hdmaDst = this.hdmaDst + 1 & 0x1fff;
    }
    this.hdmaLen--;
    for (let i = this.ds ? 16 : 8; i; i--) this.tick();
  }
  setPal(ram, colors, index, v) {
    const i = index & 63;
    ram[i] = v;
    const w = ram[i & 62] | ram[i | 1] << 8, r = w & 31, g = w >> 5 & 31, b = w >> 10 & 31;
    colors[i >> 1] = this.opts.correctColors
      ? rgba(Math.min(255, r * 26 + g * 4 + b * 2 >> 2) * 1.02 | 0, Math.min(255, g * 24 + b * 8 >> 2), Math.min(255, r * 6 + g * 4 + b * 22 >> 2))
      : rgba(r << 3 | r >> 2, g << 3 | g >> 2, b << 3 | b >> 2);
  }

  // ---------- vídeo ----------
  checkStat() {
    const s = this.stat, m = this.mode;
    const on = s & 64 && this.ly === this.lyc || s & 8 && m === 0 || s & 16 && m === 1 || s & 32 && m === 2 ? 1 : 0;
    if (on && !this.statLine) this.if |= 2;
    this.statLine = on;
  }
  ppuEvent() {
    if (this.mode === 2) { this.mode = 3; this.nextDot = 252 + (this.scx & 7); }
    else if (this.mode === 3) {
      this.renderLine();
      this.mode = 0; this.nextDot = 456;
      if (this.hdmaOn) this.hdmaReq = 1;
    } else {
      this.dot -= 456;
      this.ly++;
      if (this.ly === 154) { this.ly = 0; this.wly = 0; this.wyHit = 0; }
      if (this.ly < 144) {
        this.mode = 2; this.nextDot = 80;
        if (this.ly === this.wy) this.wyHit = 1;
      } else {
        this.nextDot = 456;
        if (this.ly === 144) { this.mode = 1; this.if |= 1; this.frameDone = true; }
      }
    }
    this.checkStat();
  }
  shade(i) { const c = this.opts.shades[i]; return rgba(c >> 16, c >> 8 & 255, c & 255); }

  renderLine() {
    const { vram, cgb, lcdc, ly, bgIdx, fb } = this, out = ly * 160;
    const dmgPal = p => [0, 2, 4, 6].map(s => this.shade(p >> s & 3));
    const bgp = cgb ? null : dmgPal(this.bgp);
    // Fundo e janela. bgIdx guarda a cor (bits 0-1) e a prioridade do tile (bit 2).
    const strip = (map, tx, row, x) => {
      let px = tx & 7, col = tx >> 3;
      while (x < 160) {
        const at = map + (row >> 3) * 32 + (col & 31), tile = vram[at], attr = cgb ? vram[0x2000 + at] : 0;
        const y = attr & 0x40 ? 7 - (row & 7) : row & 7;
        const addr = (lcdc & 16 ? tile * 16 : 0x1000 + (tile << 24 >> 24) * 16) + y * 2 + (attr & 8 ? 0x2000 : 0);
        const lo = vram[addr], hi = vram[addr + 1], pal = (attr & 7) * 4, pri = attr >> 5 & 4;
        for (; px < 8 && x < 160; px++, x++) {
          if (x < 0) continue;
          const bit = attr & 0x20 ? px : 7 - px, c = lo >> bit & 1 | (hi >> bit & 1) << 1;
          bgIdx[x] = c | pri;
          fb[out + x] = cgb ? this.bgCol[pal + c] : bgp[c];
        }
        px = 0; col++;
      }
    };
    if (cgb || lcdc & 1) {
      strip(lcdc & 8 ? 0x1c00 : 0x1800, this.scx, this.scy + ly & 255, 0);
      if (lcdc & 32 && this.wyHit && this.wx < 167) {
        const x = this.wx - 7;
        strip(lcdc & 64 ? 0x1c00 : 0x1800, 0, this.wly++, x);
      }
    } else { bgIdx.fill(0); fb.fill(this.shade(0), out, out + 160); }

    if (!(lcdc & 2)) return;
    const { oam } = this, tall = lcdc & 4 ? 16 : 8, list = [];
    for (let i = 0; i < 160 && list.length < 10; i += 4) {
      const y = ly - oam[i] + 16;
      if (y >= 0 && y < tall) list.push(i);
    }
    if (!cgb) list.sort((p, q) => oam[p + 1] - oam[q + 1] || p - q);
    const obp = cgb ? null : [dmgPal(this.obp0), dmgPal(this.obp1)];
    this.taken.fill(0); // o primeiro sprite opaco fica com o pixel
    for (const i of list) {
      const at = oam[i + 3], sx = oam[i + 1] - 8;
      let y = ly - oam[i] + 16;
      if (at & 0x40) y = tall - 1 - y;
      const tile = tall === 16 ? oam[i + 2] & 0xfe : oam[i + 2];
      const addr = tile * 16 + y * 2 + (cgb && at & 8 ? 0x2000 : 0), lo = vram[addr], hi = vram[addr + 1];
      for (let px = 0; px < 8; px++) {
        const x = sx + px;
        if (x < 0 || x > 159 || this.taken[x]) continue;
        const bit = at & 0x20 ? px : 7 - px, c = lo >> bit & 1 | (hi >> bit & 1) << 1;
        if (!c) continue;
        this.taken[x] = 1;
        const bg = bgIdx[x];
        if (bg & 3 && (!cgb || lcdc & 1) && (at & 128 || bg & 4)) continue;
        fb[out + x] = cgb ? this.obCol[(at & 7) * 4 + c] : obp[at >> 4 & 1][c];
      }
    }
  }

  // ---------- som ----------
  writeApu(r, v) {
    if (r >= 0x30) {
      if (!this.ch3.on) this.wave[r - 0x30] = v; else this.wave[this.ch3.pos >> 1] = v;
      return;
    }
    if (r === 0x26) {
      const on = v >> 7;
      if (this.apuOn && !on) {
        for (const c of [this.ch1, this.ch2, this.ch3, this.ch4]) { c.on = c.dac = c.le = c.vol = c.env = c.freq = c.duty = 0; if (this.cgb) c.len = 0; }
        this.nr.fill(0); this.sweep.on = 0;
      } else if (!this.apuOn && on) { this.seq = 0; this.ch1.pos = this.ch2.pos = this.ch3.pos = 0; }
      this.apuOn = on;
      return;
    }
    const lenReg = r === 0x11 || r === 0x16 || r === 0x1b || r === 0x20;
    if (!this.apuOn && !(lenReg && !this.cgb)) return;
    if (this.apuOn) this.nr[r - 0x10] = v;
    const { ch1, ch2, ch3, ch4, sweep } = this;
    const dac = (c, on) => { c.dac = on ? 1 : 0; if (!on) c.on = 0; };
    switch (r) {
      case 0x10: if (sweep.neg && !(v & 8)) ch1.on = 0; break;
      case 0x11: if (this.apuOn) ch1.duty = v >> 6; ch1.len = 64 - (v & 63); break;
      case 0x12: dac(ch1, v & 0xf8); break;
      case 0x13: ch1.freq = ch1.freq & 0x700 | v; break;
      case 0x14:
        ch1.freq = ch1.freq & 0xff | (v & 7) << 8;
        if (this.lengthTrigger(ch1, v, 64)) {
          this.startEnv(ch1, this.nr[2]); ch1.timer = (2048 - ch1.freq) * 4;
          const p = this.nr[0] >> 4 & 7, s = this.nr[0] & 7;
          sweep.shadow = ch1.freq; sweep.timer = p || 8; sweep.on = p || s ? 1 : 0; sweep.neg = 0;
          if (s) this.sweepCalc();
        }
        break;
      case 0x16: if (this.apuOn) ch2.duty = v >> 6; ch2.len = 64 - (v & 63); break;
      case 0x17: dac(ch2, v & 0xf8); break;
      case 0x18: ch2.freq = ch2.freq & 0x700 | v; break;
      case 0x19:
        ch2.freq = ch2.freq & 0xff | (v & 7) << 8;
        if (this.lengthTrigger(ch2, v, 64)) { this.startEnv(ch2, this.nr[7]); ch2.timer = (2048 - ch2.freq) * 4; }
        break;
      case 0x1a: dac(ch3, v & 128); break;
      case 0x1b: ch3.len = 256 - v; break;
      case 0x1d: ch3.freq = ch3.freq & 0x700 | v; break;
      case 0x1e:
        ch3.freq = ch3.freq & 0xff | (v & 7) << 8;
        if (this.lengthTrigger(ch3, v, 256)) { ch3.timer = (2048 - ch3.freq) * 2 + 6; ch3.pos = 0; }
        break;
      case 0x20: ch4.len = 64 - (v & 63); break;
      case 0x21: dac(ch4, v & 0xf8); break;
      case 0x23:
        if (this.lengthTrigger(ch4, v, 64)) { this.startEnv(ch4, this.nr[0x11]); ch4.lfsr = 0x7fff; ch4.timer = this.noisePeriod(); }
        break;
    }
  }
  lengthTrigger(c, v, max) {
    const was = c.le, extra = this.seq & 1;
    c.le = v >> 6 & 1;
    if (extra && !was && c.le && c.len && !--c.len && !(v & 128)) c.on = 0;
    if (!(v & 128)) return false;
    if (!c.len) c.len = max - (extra && c.le ? 1 : 0);
    c.on = c.dac;
    return true;
  }
  startEnv(c, reg) { c.vol = reg >> 4; c.env = reg & 7 || 8; }
  noisePeriod() { return DIVISOR[this.nr[0x12] & 7] << (this.nr[0x12] >> 4); }
  sweepCalc() {
    const n = this.nr[0], s = this.sweep, d = s.shadow >> (n & 7);
    if (n & 8) s.neg = 1;
    const f = n & 8 ? s.shadow - d : s.shadow + d;
    if (f > 2047) this.ch1.on = 0;
    return f;
  }
  apuSeq() {
    const step = this.seq;
    this.seq = step + 1 & 7;
    const { ch1, ch2, ch3, ch4 } = this;
    if (!(step & 1)) for (const c of [ch1, ch2, ch3, ch4]) if (c.le && c.len && !--c.len) c.on = 0;
    if (step === 2 || step === 6) {
      const s = this.sweep, n = this.nr[0];
      if (--s.timer <= 0) {
        s.timer = n >> 4 & 7 || 8;
        if (s.on && n >> 4 & 7) {
          const f = this.sweepCalc();
          if (f <= 2047 && n & 7) { s.shadow = this.ch1.freq = f; this.sweepCalc(); }
        }
      }
    }
    if (step === 7) for (const [c, reg] of [[ch1, this.nr[2]], [ch2, this.nr[7]], [ch4, this.nr[0x11]]]) {
      if (reg & 7 && --c.env <= 0) {
        c.env = reg & 7;
        if (reg & 8) { if (c.vol < 15) c.vol++; } else if (c.vol) c.vol--;
      }
    }
  }
  // Avança os canais até agora, integrando a saída (evita chiado de aliasing)
  apuSync() {
    const n = this.apuPend;
    if (!n) return;
    this.apuPend = 0; this.apuSpan += n;
    if (!this.apuOn) return;
    for (const c of [this.ch1, this.ch2]) {
      if (!c.on) continue;
      const wave = DUTY[c.duty], per = (2048 - c.freq) * 4;
      let left = n;
      while (left > 0) {
        const t = c.timer < left ? c.timer : left;
        if (wave >> (7 - c.pos) & 1) c.acc += c.vol * t;
        left -= t;
        if (!(c.timer -= t)) { c.timer = per; c.pos = c.pos + 1 & 7; }
      }
    }
    const w = this.ch3;
    if (w.on) {
      const sh = [4, 0, 1, 2][this.nr[0x0c] >> 5 & 3], per = (2048 - w.freq) * 2;
      let left = n;
      while (left > 0) {
        const t = w.timer < left ? w.timer : left, b = this.wave[w.pos >> 1];
        w.acc += ((w.pos & 1 ? b & 15 : b >> 4) >> sh) * t;
        left -= t;
        if (!(w.timer -= t)) { w.timer = per; w.pos = w.pos + 1 & 31; }
      }
    }
    const z = this.ch4;
    if (z.on) {
      const per = this.noisePeriod(), short = this.nr[0x12] & 8;
      let left = n;
      while (left > 0) {
        const t = z.timer < left ? z.timer : left;
        if (!(z.lfsr & 1)) z.acc += z.vol * t;
        left -= t;
        if (!(z.timer -= t)) {
          z.timer = per;
          const x = (z.lfsr ^ z.lfsr >> 1) & 1;
          z.lfsr = z.lfsr >> 1 | x << 14;
          if (short) z.lfsr = z.lfsr & ~64 | x << 6;
        }
      }
    }
  }
  apuSample() {
    this.apuSync();
    const span = this.apuSpan, pan = this.nr[0x15], vol = this.nr[0x14];
    let l = 0, r = 0, i = 0, anyDac = 0;
    for (const c of [this.ch1, this.ch2, this.ch3, this.ch4]) {
      if (c.dac) {
        const s = 1 - c.acc / span / 7.5;
        anyDac = 1;
        if (pan >> 4 + i & 1) l += s;
        if (pan >> i & 1) r += s;
      }
      c.acc = 0; i++;
    }
    this.nextSample += this.period - span;
    this.apuSpan = 0;
    if (!this.opts.onAudio) return;
    l *= ((vol >> 4 & 7) + 1) / 32; r *= ((vol & 7) + 1) / 32;
    let ol = 0, or = 0;
    if (anyDac) { ol = l - this.capL; or = r - this.capR; this.capL = l - ol * this.capK; this.capR = r - or * this.capK; }
    this.opts.onAudio(ol * 0.7, or * 0.7);
  }

  // ---------- CPU ----------
  next() { const v = this.rd(this.pc); this.pc = this.pc + 1 & 0xffff; return v; }
  next16() { const l = this.next(); return l | this.next() << 8; }
  push(v) { this.sp = this.sp - 1 & 0xffff; this.wr(this.sp, v >> 8); this.sp = this.sp - 1 & 0xffff; this.wr(this.sp, v & 255); }
  pop() { const l = this.rd(this.sp); this.sp = this.sp + 1 & 0xffff; const h = this.rd(this.sp); this.sp = this.sp + 1 & 0xffff; return l | h << 8; }
  get r8f() { return this.fz << 7 | this.fn << 6 | this.fh << 5 | this.fc << 4; }

  getR(i) {
    switch (i) {
      case 0: return this.b; case 1: return this.c; case 2: return this.d; case 3: return this.e;
      case 4: return this.h; case 5: return this.l; case 6: return this.rd(this.h << 8 | this.l);
      default: return this.a;
    }
  }
  setR(i, v) {
    switch (i) {
      case 0: this.b = v; break; case 1: this.c = v; break; case 2: this.d = v; break; case 3: this.e = v; break;
      case 4: this.h = v; break; case 5: this.l = v; break; case 6: this.wr(this.h << 8 | this.l, v); break;
      default: this.a = v;
    }
  }
  getRR(i) { return i === 0 ? this.b << 8 | this.c : i === 1 ? this.d << 8 | this.e : i === 2 ? this.h << 8 | this.l : this.sp; }
  setRR(i, v) {
    if (i === 0) { this.b = v >> 8; this.c = v & 255; } else if (i === 1) { this.d = v >> 8; this.e = v & 255; }
    else if (i === 2) { this.h = v >> 8; this.l = v & 255; } else this.sp = v;
  }
  cond(y) { return y === 0 ? !this.fz : y === 1 ? this.fz : y === 2 ? !this.fc : this.fc; }

  alu(op, v) {
    const a = this.a;
    let r, c;
    switch (op) {
      case 0: case 1:
        c = op ? this.fc : 0; r = a + v + c;
        this.fh = (a & 15) + (v & 15) + c > 15 ? 1 : 0; this.fc = r > 255 ? 1 : 0; this.fn = 0; this.a = r & 255; break;
      case 2: case 3: case 7:
        c = op === 3 ? this.fc : 0; r = a - v - c;
        this.fh = (a & 15) - (v & 15) - c < 0 ? 1 : 0; this.fc = r < 0 ? 1 : 0; this.fn = 1; r &= 255;
        if (op !== 7) this.a = r;
        this.fz = r ? 0 : 1; return;
      case 4: this.a = a & v; this.fn = this.fc = 0; this.fh = 1; break;
      case 5: this.a = a ^ v; this.fn = this.fc = this.fh = 0; break;
      case 6: this.a = a | v; this.fn = this.fc = this.fh = 0; break;
    }
    this.fz = this.a ? 0 : 1;
  }
  rot(op, v) {
    let r, c;
    switch (op) {
      case 0: c = v >> 7; r = v << 1 & 255 | c; break;
      case 1: c = v & 1; r = v >> 1 | c << 7; break;
      case 2: c = v >> 7; r = v << 1 & 255 | this.fc; break;
      case 3: c = v & 1; r = v >> 1 | this.fc << 7; break;
      case 4: c = v >> 7; r = v << 1 & 255; break;
      case 5: c = v & 1; r = v >> 1 | v & 128; break;
      case 6: c = 0; r = v >> 4 | v << 4 & 255; break;
      default: c = v & 1; r = v >> 1;
    }
    this.fz = r ? 0 : 1; this.fn = this.fh = 0; this.fc = c;
    return r;
  }
  spOffset() {
    const e = this.next(), sp = this.sp;
    this.fz = this.fn = 0; this.fh = (sp & 15) + (e & 15) > 15 ? 1 : 0; this.fc = (sp & 255) + e > 255 ? 1 : 0;
    this.tick();
    return sp + (e << 24 >> 24) & 0xffff;
  }

  step() {
    if (this.hdmaReq) {
      this.hdmaReq = 0;
      if (this.hdmaOn) { this.hdmaBlock(); if (!this.hdmaLen) this.hdmaOn = 0; }
    }
    if (this.ei && !--this.ei) this.ime = 1;
    const pend = this.ie & this.if & 31;
    if (this.halted) { if (!pend) { this.tick(); return; } this.halted = 0; }
    if (pend && this.ime) {
      this.ime = 0;
      this.tick(); this.tick(); this.push(this.pc); this.tick();
      let n = 0;
      while (!(pend >> n & 1)) n++;
      this.if &= ~(1 << n); this.pc = 0x40 + n * 8;
      return;
    }
    const op = this.rd(this.pc);
    if (this.haltBug) this.haltBug = 0; else this.pc = this.pc + 1 & 0xffff;
    const y = op >> 3 & 7, z = op & 7;
    switch (op >> 6) {
      case 1:
        if (op !== 0x76) this.setR(y, this.getR(z));
        else if (!this.ime && !this.ei && this.ie & this.if & 31) this.haltBug = 1;
        else this.halted = 1;
        return;
      case 2: this.alu(y, this.getR(z)); return;
      case 0: this.group0(y, z); return;
      default: this.group3(y, z);
    }
  }

  group0(y, z) {
    const p = y >> 1;
    switch (z) {
      case 0:
        if (y === 0) return;
        if (y === 1) { const a = this.next16(); this.wr(a, this.sp & 255); this.wr(a + 1 & 0xffff, this.sp >> 8); return; }
        if (y === 2) {
          this.pc = this.pc + 1 & 0xffff;
          if (this.key1) { this.ds ^= 1; this.key1 = 0; this.div = 0; }
          return;
        }
        { const e = this.next() << 24 >> 24; if (y === 3 || this.cond(y - 4)) { this.tick(); this.pc = this.pc + e & 0xffff; } }
        return;
      case 1:
        if (!(y & 1)) { this.setRR(p, this.next16()); return; }
        {
          const hl = this.h << 8 | this.l, v = this.getRR(p), r = hl + v;
          this.fn = 0; this.fh = (hl & 0xfff) + (v & 0xfff) > 0xfff ? 1 : 0; this.fc = r > 0xffff ? 1 : 0;
          this.setRR(2, r & 0xffff); this.tick();
        }
        return;
      case 2: {
        const a = p < 2 ? this.getRR(p) : this.h << 8 | this.l;
        if (y & 1) this.a = this.rd(a); else this.wr(a, this.a);
        if (p === 2) this.setRR(2, a + 1 & 0xffff); else if (p === 3) this.setRR(2, a - 1 & 0xffff);
        return;
      }
      case 3: this.setRR(p, this.getRR(p) + (y & 1 ? -1 : 1) & 0xffff); this.tick(); return;
      case 4: { const v = this.getR(y) + 1 & 255; this.fz = v ? 0 : 1; this.fn = 0; this.fh = v & 15 ? 0 : 1; this.setR(y, v); return; }
      case 5: { const v = this.getR(y) - 1 & 255; this.fz = v ? 0 : 1; this.fn = 1; this.fh = (v & 15) === 15 ? 1 : 0; this.setR(y, v); return; }
      case 6: this.setR(y, this.next()); return;
    }
    if (y < 4) { this.a = this.rot(y, this.a); this.fz = 0; }
    else if (y === 4) {
      let a = this.a;
      if (this.fn) { if (this.fc) a -= 0x60; if (this.fh) a -= 6; }
      else {
        const adj = (this.fh || (a & 15) > 9 ? 6 : 0) + (this.fc || a > 0x99 ? 0x60 : 0);
        if (this.fc || a > 0x99) this.fc = 1;
        a += adj;
      }
      this.a = a & 255; this.fz = this.a ? 0 : 1; this.fh = 0;
    } else if (y === 5) { this.a ^= 255; this.fn = this.fh = 1; }
    else { this.fc = y === 6 ? 1 : this.fc ^ 1; this.fn = this.fh = 0; }
  }

  group3(y, z) {
    switch (z) {
      case 0:
        if (y < 4) { this.tick(); if (this.cond(y)) { this.pc = this.pop(); this.tick(); } return; }
        if (y === 4) { this.wr(0xff00 | this.next(), this.a); return; }
        if (y === 6) { this.a = this.rd(0xff00 | this.next()); return; }
        if (y === 5) { this.sp = this.spOffset(); this.tick(); } else this.setRR(2, this.spOffset());
        return;
      case 1:
        if (!(y & 1)) {
          const v = this.pop();
          if (y < 6) this.setRR(y >> 1, v);
          else { this.a = v >> 8; this.fz = v >> 7 & 1; this.fn = v >> 6 & 1; this.fh = v >> 5 & 1; this.fc = v >> 4 & 1; }
        } else if (y < 4) { this.pc = this.pop(); this.tick(); if (y === 3) this.ime = 1; }
        else if (y === 5) this.pc = this.h << 8 | this.l;
        else { this.sp = this.h << 8 | this.l; this.tick(); }
        return;
      case 2:
        if (y < 4) { const a = this.next16(); if (this.cond(y)) { this.tick(); this.pc = a; } }
        else if (y === 4) this.wr(0xff00 | this.c, this.a);
        else if (y === 5) this.wr(this.next16(), this.a);
        else if (y === 6) this.a = this.rd(0xff00 | this.c);
        else this.a = this.rd(this.next16());
        return;
      case 3:
        if (y === 0) { const a = this.next16(); this.tick(); this.pc = a; return; }
        if (y === 1) {
          const op = this.next(), i = op & 7, b = op >> 3 & 7, v = this.getR(i);
          switch (op >> 6) {
            case 0: this.setR(i, this.rot(b, v)); break;
            case 1: this.fz = v >> b & 1 ^ 1; this.fn = 0; this.fh = 1; break;
            case 2: this.setR(i, v & ~(1 << b)); break;
            default: this.setR(i, v | 1 << b);
          }
          return;
        }
        if (y === 6) { this.ime = 0; this.ei = 0; return; }
        if (y === 7) { if (!this.ime && !this.ei) this.ei = 2; return; }
        break;
      case 4:
        if (y < 4) { const a = this.next16(); if (this.cond(y)) { this.tick(); this.push(this.pc); this.pc = a; } return; }
        break;
      case 5:
        if (!(y & 1)) { this.tick(); this.push(y < 6 ? this.getRR(y >> 1) : this.a << 8 | this.r8f); return; }
        if (y === 1) { const a = this.next16(); this.tick(); this.push(this.pc); this.pc = a; return; }
        break;
      case 6: this.alu(y, this.next()); return;
      case 7: this.tick(); this.push(this.pc); this.pc = y * 8; return;
    }
    // Opcode inexistente: o console real trava
    this.pc = this.pc - 1 & 0xffff;
  }
}

root.GB = GB;
if (typeof module !== 'undefined') module.exports = GB;
})(typeof self !== 'undefined' ? self : globalThis);
