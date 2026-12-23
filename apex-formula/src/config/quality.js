/**
 * Perfis gráficos. Só mudam o que é desenhado: a física é idêntica em todos os níveis.
 * megapixels: orçamento da imagem; tela pequena usa toda a densidade do aparelho, tela grande nunca fica abaixo de 1 px por ponto;
 * shadowMap: 0 desliga; shadowRange: meia-largura (m) da área com sombra;
 * skySize: lado (px) de cada face do céu pré-calculado.
 */
export const QUALITY = Object.freeze({
  low: { label: 'Baixa', megapixels: 0.9, shadowMap: 0, shadowRange: 0, anisotropy: 4, textureSize: 512, skySize: 512 },
  medium: { label: 'Média', megapixels: 1.6, shadowMap: 1024, shadowRange: 30, anisotropy: 8, textureSize: 1024, skySize: 768 },
  high: { label: 'Alta', megapixels: 3, shadowMap: 2048, shadowRange: 45, anisotropy: 16, textureSize: 1024, skySize: 1024 },
  ultra: { label: 'Ultra', megapixels: 6, shadowMap: 4096, shadowRange: 70, anisotropy: 16, textureSize: 1024, skySize: 1024 },
});

export const QUALITY_ORDER = Object.freeze(['low', 'medium', 'high', 'ultra']);

/** Pixels da imagem por ponto da tela. */
export function pixelRatioFor({ megapixels }, width, height, deviceRatio) {
  return Math.min(deviceRatio, Math.max(1, Math.sqrt((megapixels * 1e6) / (width * height))));
}

/** Palpite inicial do modo automático. A medição em tempo real corrige depois. */
export function guessQuality({ mobile, cores, memoryGb }) {
  if (memoryGb !== undefined && memoryGb <= 3) return 'low';
  if (cores <= 4) return mobile ? 'low' : 'medium';
  return mobile ? 'medium' : 'high';
}
