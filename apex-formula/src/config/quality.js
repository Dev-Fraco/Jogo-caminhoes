/**
 * Perfis gráficos. Só mudam o que é desenhado: a física é idêntica em todos os níveis.
 * maxPixelRatio: teto da densidade de pixels; shadowMap: 0 desliga; shadowRange: meia-largura (m) da área com sombra;
 * skySize: lado (px) de cada face do céu pré-calculado.
 */
export const QUALITY = Object.freeze({
  low: { label: 'Baixa', maxPixelRatio: 1, shadowMap: 0, shadowRange: 0, anisotropy: 2, textureSize: 512, skySize: 512 },
  medium: { label: 'Média', maxPixelRatio: 1.5, shadowMap: 1024, shadowRange: 28, anisotropy: 4, textureSize: 512, skySize: 768 },
  high: { label: 'Alta', maxPixelRatio: 2, shadowMap: 2048, shadowRange: 45, anisotropy: 8, textureSize: 1024, skySize: 1024 },
  ultra: { label: 'Ultra', maxPixelRatio: 2, shadowMap: 4096, shadowRange: 70, anisotropy: 16, textureSize: 1024, skySize: 1024 },
});

export const QUALITY_ORDER = Object.freeze(['low', 'medium', 'high', 'ultra']);

/** Palpite inicial do modo automático. A medição em tempo real corrige depois. */
export function guessQuality({ mobile, cores, memoryGb }) {
  if (memoryGb !== undefined && memoryGb <= 3) return 'low';
  if (cores <= 4) return mobile ? 'low' : 'medium';
  return mobile ? 'medium' : 'high';
}
