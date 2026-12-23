import { Vector3 } from 'three';
import { ONBOARD } from '../world/drive/driveCameras.js';
import { CarSound } from './CarSound.js';
import { SOUND_RATE, prepareSounds } from './synth.js';

const SOUND_SPEED = 343;

const HEARD = 140; // m

/** Um carro ouvido no espaço: distância, lado e efeito Doppler em relação à câmera. */
class Voice {
  constructor(context, output, sounds) {
    this.context = context;
    this.panner = context.createStereoPanner();
    this.distance = context.createGain();
    this.distance.gain.value = 0;
    this.distance.connect(this.panner).connect(output);
    this.sound = new CarSound(context, this.distance, sounds);
    this.away = new Vector3();
    this.previous = null;
    this.level = 0;
  }

  hit(force) {
    this.sound.hit(force);
  }

  silence() {
    if (this.level === 0) return;
    this.level = 0;
    this.distance.gain.setTargetAtTime(0, this.context.currentTime, 0.04);
  }

  update(dt, state, camera, { onboard, muted, gain = 1 }) {
    this.away.subVectors(state.position, camera.position);
    const distance = this.away.length();
    let doppler = 1;
    if (!onboard && this.previous !== null && dt > 0) {
      const closing = (this.previous - distance) / dt; // m/s, positivo chegando
      // Troca de câmera muda a distância de repente: isso não é velocidade.
      if (Math.abs(closing) < 110) this.closing = (this.closing ?? 0) + (closing - (this.closing ?? 0)) * Math.min(1, dt * 12);
      doppler = SOUND_SPEED / (SOUND_SPEED - (this.closing ?? 0));
    } else this.closing = 0;
    this.previous = distance;
    const now = this.context.currentTime;
    const target = gain * (onboard ? 1 : Math.min(1.1, 9 / Math.max(6, distance)) + 0.03);
    this.level += (target - this.level) * Math.min(1, dt / 0.06);
    this.distance.gain.setTargetAtTime(this.level, now, 0.02);
    const e = camera.matrixWorld.elements;
    const pan = onboard ? 0 : (this.away.x * e[0] + this.away.y * e[1] + this.away.z * e[2]) / Math.max(4, distance);
    this.panner.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, pan)), now, 0.04);
    this.sound.update(state, { onboard, doppler, muted });
  }
}

/** Chuva: chiado das gotas e, com o carro andando, a água jogada pelos pneus. */
class RainSound {
  constructor(context, output, noise, rate) {
    this.context = context;
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, noise.length, rate);
    source.buffer.copyToChannel(noise, 0);
    source.loop = true;
    this.drops = this.#band(source, 'highpass', 2600, output);
    this.spray = this.#band(source, 'bandpass', 1300, output);
    source.start();
  }

  #band(source, type, frequency, output) {
    const filter = this.context.createBiquadFilter();
    Object.assign(filter, { type });
    filter.frequency.value = frequency;
    const gain = this.context.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(output);
    return gain.gain;
  }

  update({ rain, water }, speed, muted) {
    const now = this.context.currentTime;
    this.drops.setTargetAtTime(muted ? 0 : 0.16 * Math.sqrt(Math.min(1, rain / 16)), now, 0.3);
    this.spray.setTargetAtTime(muted ? 0 : 0.3 * Math.min(1, water) * Math.min(1, speed / 60) ** 1.5, now, 0.1);
  }
}

/** Som do jogo. O navegador só libera áudio depois de um toque ou tecla, então o contexto nasce nesse momento. */
export class AudioSystem {
  name = 'audio';

  constructor({ world, graphics, settings, bus }) {
    Object.assign(this, { world, graphics, settings, bus });
    this.context = null;
  }

  init() {
    if (!this.world.state) return; // cenário sem carro
    this.sounds = prepareSounds();
    this.wake = () => this.#start();
    for (const type of ['pointerdown', 'keydown', 'touchend']) addEventListener(type, this.wake);
    this.hide = () => {
      if (!this.context) return;
      if (document.hidden) this.context.suspend();
      else this.context.resume();
    };
    document.addEventListener('visibilitychange', this.hide);
    this.off = [
      this.bus.on('settings:changed', ({ key }) => key === 'volume' && this.#volume()),
      this.bus.on('physics:impact', ({ a, b, force }) => {
        // Só o que acontece com o carro do jogador; os outros estão longe ou serão ouvidos pelo contato com ele.
        if (![a?.car, b?.car].includes(this.world.vehicle)) return;
        const now = this.context?.currentTime ?? 0;
        if (!this.car || now - (this.lastHit ?? -1) < 0.12) return;
        this.lastHit = now;
        this.car.hit(force);
      }),
    ];
  }

  #start() {
    if (this.context) {
      if (this.context.state === 'suspended' && !document.hidden) this.context.resume();
      return;
    }
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context) return;
    this.context = new Context({ latencyHint: 'interactive' });
    // Limitador no fim: motor, zebra e batida juntos não distorcem o alto-falante.
    const limiter = this.context.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.ratio.value = 12;
    limiter.connect(this.context.destination);
    this.master = this.context.createGain();
    this.master.connect(limiter);
    this.#volume();
    this.context.resume();
    this.sounds.then((sounds) => {
      if (this.context.state === 'closed') return;
      this.car = new Voice(this.context, this.master, sounds);
      this.loaded = sounds;
    });
  }

  #volume() {
    this.master?.gain.setTargetAtTime(this.settings.get('volume') ** 1.6, this.context.currentTime, 0.03);
  }

  update(dt) {
    if (!this.car || this.context.state !== 'running') return;
    const { state, replay } = this.world;
    const { camera } = this.graphics;
    const onboard = ONBOARD.has(this.settings.get(this.world.cameraSetting));
    const muted = Boolean((replay && !replay.playing) || this.world.resting);
    this.car.update(dt, state, camera, { onboard, muted });
    this.#rivals(dt, camera, muted);
    const { weather } = this.world;
    if (weather?.water > 0 || weather?.rain > 0 || this.rain) {
      this.rain ??= new RainSound(this.context, this.master, this.loaded.road, SOUND_RATE);
      this.rain.update(weather, Math.abs(state.telemetry?.speed ?? 0), muted);
    }
  }

  /** Só os dois adversários mais próximos têm som próprio: os outros ficam encobertos e custariam bateria. */
  #rivals(dt, camera, muted) {
    const cars = this.world.race?.cars ?? [];
    if (!cars.length && !this.others) return;
    this.others ??= [0, 1].map(() => ({ voice: new Voice(this.context, this.master, this.loaded), car: null }));
    const away = (c) => c.state.position.distanceTo(camera.position);
    const near = cars.filter((c) => !c.hidden && away(c) < HEARD).sort((a, b) => away(a) - away(b)).slice(0, 2);
    for (const slot of this.others) {
      // Fica com o mesmo carro enquanto ele estiver entre os próximos; a troca acontece com o volume no zero.
      if (slot.car && near.includes(slot.car)) near.splice(near.indexOf(slot.car), 1);
      else slot.leaving = true;
    }
    for (const slot of this.others) {
      if (slot.leaving && (slot.voice.level < 0.03 || !slot.car)) {
        slot.car = near.shift() ?? null;
        slot.voice.previous = null;
        slot.leaving = !slot.car;
      }
      if (slot.car) slot.voice.update(dt, slot.car.state, camera, { onboard: false, muted, gain: slot.leaving ? 0 : 0.8 });
      else slot.voice.silence();
    }
  }

  dispose() {
    for (const type of ['pointerdown', 'keydown', 'touchend']) removeEventListener(type, this.wake);
    document.removeEventListener('visibilitychange', this.hide);
    for (const off of this.off ?? []) off();
    this.context?.close();
  }
}
