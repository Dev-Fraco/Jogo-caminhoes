import { seededRandom } from '../render/textures.js';

/** Rotações em que o motor é sintetizado; entre elas, o som muda de velocidade e se mistura com o vizinho. */
export const ENGINE_BASES = Object.freeze([4000, 5600, 7400, 9400, 11200, 12800]);
/** Explosões por volta do virabrequim: seis cilindros, quatro tempos. */
export const FIRINGS_PER_REV = 3;
export const firingFrequency = (rpm) => (rpm / 60) * FIRINGS_PER_REV;

/**
 * Laço do ronco numa rotação. Soma harmônicos do ciclo completo (duas voltas): os múltiplos de 6 são as explosões e
 * dominam; os outros vêm das diferenças entre cilindros e dão aspereza. O escape reforça certas faixas de frequência.
 * O laço contém ciclos inteiros, então emenda sem estalo.
 */
export function engineLoop({ rpm, loaded, sampleRate, seconds = 0.5 }) {
  const cycle = rpm / 120; // ciclos por segundo
  const cycles = Math.max(1, Math.round(seconds * cycle));
  const length = Math.round((cycles / cycle) * sampleRate);
  const out = new Float32Array(length);
  const random = seededRandom(rpm + (loaded ? 1 : 0));
  const pipes = [[380, 260, 1], [980, 420, 0.75], [2100, 900, 0.5], [3900, 1600, 0.28]];
  const top = Math.min(9000, sampleRate * 0.42);
  for (let k = 1; k * cycle < top; k += 1) {
    const f = k * cycle;
    const order = k % 6 === 0 ? 1 : k % 3 === 0 ? 0.3 : k % 2 === 0 ? 0.075 : 0.05;
    const resonance = 0.16 + pipes.reduce((sum, [center, width, gain]) => sum + gain / (1 + ((f - center) / width) ** 2), 0);
    // Com carga, a explosão é mais seca: sobram agudos.
    const level = order * resonance * (f / 300) ** (loaded ? -0.55 : -1.05) * (0.8 + 0.4 * random());
    if (level < 0.002) continue;
    // Oscilador por recorrência: uma multiplicação por amostra, em vez de um seno.
    const w = (2 * Math.PI * k * cycles) / length;
    const c = 2 * Math.cos(w);
    const phase = random() * 2 * Math.PI;
    let a = Math.sin(phase - w) * level;
    let b = Math.sin(phase) * level;
    for (let i = 0; i < length; i += 1) {
      out[i] += b;
      [a, b] = [b, c * b - a];
    }
  }
  return normalize(out, 0.5);
}

/** Ruído que emenda: o fim é misturado com o começo. */
export function noiseLoop({ sampleRate, seconds = 2, seed = 5 }) {
  const length = Math.round(sampleRate * seconds);
  const fade = Math.round(sampleRate * 0.1);
  const random = seededRandom(seed);
  const raw = Float32Array.from({ length: length + fade }, () => random() * 2 - 1);
  const out = raw.slice(0, length);
  for (let i = 0; i < fade; i += 1) {
    const t = i / fade;
    out[i] = raw[i] * Math.sqrt(t) + raw[length + i] * Math.sqrt(1 - t);
  }
  return out;
}

function normalize(data, rms) {
  let sum = 0;
  for (const v of data) sum += v * v;
  const k = rms / Math.sqrt(sum / data.length || 1);
  // Compressão suave dos picos, como um escape saturado.
  for (let i = 0; i < data.length; i += 1) data[i] = Math.tanh(data[i] * k * 1.3) / 1.3;
  return data;
}

/** Taxa dos laços prontos: basta para 9 kHz e custa bem menos no celular; o navegador converte ao tocar. */
export const SOUND_RATE = 24000;

/** Gera todos os sons, um por vez, devolvendo o controle entre eles para não travar a tela. */
export async function prepareSounds(pause = () => new Promise((resolve) => { setTimeout(resolve, 0); })) {
  const sounds = { loaded: [], coasting: [], noise: null, road: null, skid: null };
  for (const rpm of ENGINE_BASES) {
    for (const kind of ['loaded', 'coasting']) {
      sounds[kind].push(engineLoop({ rpm, loaded: kind === 'loaded', sampleRate: SOUND_RATE }));
      await pause();
    }
  }
  sounds.noise = noiseLoop({ sampleRate: SOUND_RATE });
  sounds.road = noiseLoop({ sampleRate: SOUND_RATE, seed: 8 });
  sounds.skid = noiseLoop({ sampleRate: SOUND_RATE, seed: 13 });
  return sounds;
}

/** Peso de cada laço numa rotação: dois vizinhos, com potência constante. */
export function engineWeights(rpm, out = new Float32Array(ENGINE_BASES.length)) {
  out.fill(0);
  const last = ENGINE_BASES.length - 1;
  if (rpm <= ENGINE_BASES[0]) out[0] = 1;
  else if (rpm >= ENGINE_BASES[last]) out[last] = 1;
  else {
    const i = ENGINE_BASES.findIndex((b) => b > rpm) - 1;
    const t = (rpm - ENGINE_BASES[i]) / (ENGINE_BASES[i + 1] - ENGINE_BASES[i]);
    out[i] = Math.cos((t * Math.PI) / 2);
    out[i + 1] = Math.sin((t * Math.PI) / 2);
  }
  return out;
}
