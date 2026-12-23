import { Vector3 } from 'three';
import { ONBOARD } from '../world/drive/driveCameras.js';
import { CarSound } from './CarSound.js';
import { prepareSounds } from './synth.js';

const SOUND_SPEED = 343;

/** Som do jogo. O navegador só libera áudio depois de um toque ou tecla, então o contexto nasce nesse momento. */
export class AudioSystem {
  name = 'audio';

  constructor({ world, graphics, settings, bus }) {
    Object.assign(this, { world, graphics, settings, bus });
    this.context = null;
    this.away = new Vector3();
    this.previous = null;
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
    this.panner = this.context.createStereoPanner();
    this.distance = this.context.createGain();
    this.distance.connect(this.panner).connect(this.master);
    this.#volume();
    this.context.resume();
    this.sounds.then((sounds) => { if (this.context.state !== 'closed') this.car = new CarSound(this.context, this.distance, sounds); });
  }

  #volume() {
    this.master?.gain.setTargetAtTime(this.settings.get('volume') ** 1.6, this.context.currentTime, 0.03);
  }

  update(dt) {
    if (!this.car || this.context.state !== 'running') return;
    const { state, replay } = this.world;
    const { camera } = this.graphics;
    const onboard = ONBOARD.has(this.settings.get(this.world.cameraSetting));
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
    this.distance.gain.setTargetAtTime(onboard ? 1 : Math.min(1.1, 9 / Math.max(6, distance)) + 0.03, now, 0.04);
    const e = camera.matrixWorld.elements;
    const pan = onboard ? 0 : (this.away.x * e[0] + this.away.y * e[1] + this.away.z * e[2]) / Math.max(4, distance);
    this.panner.pan.setTargetAtTime(Math.max(-0.8, Math.min(0.8, pan)), now, 0.04);
    this.car.update(state, { onboard, doppler, muted: Boolean(replay && !replay.playing) });
  }

  dispose() {
    for (const type of ['pointerdown', 'keydown', 'touchend']) removeEventListener(type, this.wake);
    document.removeEventListener('visibilitychange', this.hide);
    for (const off of this.off ?? []) off();
    this.context?.close();
  }
}
