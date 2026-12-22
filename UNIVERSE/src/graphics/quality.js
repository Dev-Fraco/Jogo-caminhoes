/** Perfis gráficos e resolução dinâmica. */
export const PROFILES = Object.freeze({
  economico: Object.freeze({ id: 'economico', name: 'Econômico', pixelRatio: 1, msaa: 0, bloom: false, shadows: false,
    textureSize: 2048, maskSize: 2048, chunkGrid: 16, chunkDetail: 1.0, maxLevel: 13, reliefBias: -2, colorBias: -1, aerialSteps: 4, atmosphereSteps: 8, noiseOctaves: 2, cloudShadows: false, cloudSteps: 0, cloudLightSteps: 0,
    starLimit: 5.2, memoryBudget: 140e6, minScale: 0.55 }),
  // Só para o modo VR: dois olhos a 72 quadros por segundo. Não aparece na tela inicial.
  vr: Object.freeze({ id: 'vr', name: 'VR', pixelRatio: 1, msaa: 2, bloom: false, shadows: false,
    textureSize: 4096, maskSize: 2048, chunkGrid: 16, chunkDetail: 1.0, maxLevel: 13, reliefBias: -2, colorBias: 0, aerialSteps: 4, atmosphereSteps: 8, noiseOctaves: 2, cloudShadows: false, cloudSteps: 0, cloudLightSteps: 0,
    starLimit: 5.8, memoryBudget: 260e6, minScale: 0.5, targetMs: 13.9 }),
  // Modo compatível: o mínimo de memória e nenhum recurso especial de imagem.
  'vr-compativel': Object.freeze({ id: 'vr-compativel', name: 'VR compatível', pixelRatio: 1, msaa: 0, bloom: false, shadows: false,
    textureSize: 2048, maskSize: 2048, chunkGrid: 16, chunkDetail: 1.0, maxLevel: 13, reliefBias: -2, colorBias: -1, aerialSteps: 4, atmosphereSteps: 8, noiseOctaves: 2, cloudShadows: false, cloudSteps: 0, cloudLightSteps: 0,
    starLimit: 5.2, memoryBudget: 140e6, minScale: 0.4, targetMs: 13.9 }),
  alto: Object.freeze({ id: 'alto', name: 'Alto', pixelRatio: 1.5, msaa: 2, bloom: true, shadows: true,
    textureSize: 4096, maskSize: 2048, chunkGrid: 24, chunkDetail: 1.3, maxLevel: 14, reliefBias: -1, colorBias: 0, aerialSteps: 6, atmosphereSteps: 14, noiseOctaves: 4, cloudShadows: true, cloudSteps: 32, cloudLightSteps: 2, cloudRange: 45, cloudGrowth: 0.105,
    starLimit: 6.1, memoryBudget: 320e6, minScale: 0.6 }),
  ultra: Object.freeze({ id: 'ultra', name: 'Ultra', pixelRatio: 2, msaa: 4, bloom: true, shadows: true,
    textureSize: 4096, maskSize: 2048, chunkGrid: 32, chunkDetail: 1.8, maxLevel: 15, reliefBias: -1, colorBias: 0, aerialSteps: 8, atmosphereSteps: 24, noiseOctaves: 5, cloudShadows: true, cloudSteps: 60, cloudLightSteps: 4, cloudRange: 110, cloudGrowth: 0.066,
    starLimit: 6.1, memoryBudget: 640e6, minScale: 0.75 }),
});

/** Escolha inicial conservadora; a resolução dinâmica e o jogador ajustam depois. */
export function pickProfile({ mobile, maxTextureSize, cores = 4, memoryGB = 4, software = false }) {
  if (software || maxTextureSize < 4096) return 'economico';
  if (mobile) return cores >= 8 && memoryGB >= 6 ? 'alto' : 'economico';
  return 'alto';          // Ultra só por escolha do jogador
}

/**
 * Ajusta a escala de resolução pelo tempo médio de quadro.
 * Reduz rápido e sobe devagar, para não oscilar; troca só a cada `interval` segundos.
 */
export class DynamicResolution {
  constructor({ targetMs = 16.7, min = 0.6, max = 1, interval = 1 } = {}) {
    Object.assign(this, { targetMs, min, max, interval });
    this.scale = max; this.sum = 0; this.n = 0; this.elapsed = 0; this.good = 0;
  }
  /** @returns {boolean} true se a escala mudou */
  sample(frameMs) {
    if (frameMs > 250) return false;           // aba oculta ou pausa do sistema: não é medida válida
    this.sum += frameMs; this.n++; this.elapsed += frameMs / 1000;
    if (this.elapsed < this.interval || this.n < 5) return false;
    const avg = this.sum / this.n, old = this.scale;
    this.sum = this.n = this.elapsed = 0;
    if (avg > this.targetMs * 1.25) { this.scale = Math.max(this.min, this.scale * 0.88); this.good = 0; }
    else if (avg < this.targetMs * 1.08) { if (++this.good >= 4) { this.scale = Math.min(this.max, this.scale * 1.06); this.good = 0; } }
    else this.good = 0;
    return Math.abs(this.scale - old) > 1e-3;
  }
}
