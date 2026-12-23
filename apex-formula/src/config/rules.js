/** Regras de direção de prova e zonas de DRS. Distâncias em metros a partir da linha de chegada. */
export const DRS = Object.freeze({
  /** Diferença máxima (s) para o carro da frente no ponto de detecção. */
  gap: 1,
  /** Voltas completas antes de liberar na corrida. */
  afterLaps: 1,
  /**
   * detect: ponto de detecção; from/to: onde o flap pode ficar aberto. As duas retas são as usadas na vida real em Interlagos;
   * os metros exatos foram escolhidos pela curvatura medida da pista, não vêm de documento oficial.
   */
  zones: { interlagos: [{ name: 'Reta Oposta', detect: 480, from: 830, to: 1330 }, { name: 'Reta dos Boxes', detect: 3200, from: 3780, to: 255 }] },
});

export const FLAGS = Object.freeze({
  /** Setores de fiscalização da volta. */
  posts: 18,
  /** Carro mais lento que isto (m/s) na corrida é perigo: amarela no setor. Some depois de `clear` segundos livre. */
  slow: 9, clear: 2,
  /** Azul: carro com volta de vantagem a menos de `blueGap` segundos atrás; insistência tolerada (s). */
  blueGap: 1.3, blueLimit: 14,
  /** Safety car virtual: duração mínima e sorteio a mais (s), ritmo máximo em relação ao de corrida. */
  vsc: [18, 14], vscPace: 0.62, vscTolerance: 4,
});

export const PENALTIES = Object.freeze({
  /** Avisos de limite de pista antes da punição; s somados no fim da prova. */
  limitWarnings: 3, limits: 5, cut: 10, yellow: 5, vsc: 5, blue: 5,
  /** Batida: variação de velocidade (m/s) a partir da qual há culpa, e a partir da qual a pena dobra. */
  contact: { minor: 2.4, major: 6, minorTime: 5, majorTime: 10 },
  /** Largada: nos primeiros segundos todo toque é acidente de corrida. */
  grace: 14,
  /** Metros ganhos de uma vez para ser considerado corte. */
  cutDistance: 45,
});

/** Desgaste escolhido para a corrida; em provas curtas, acelerar mostra a diferença entre os compostos. */
export const WEAR_OPTIONS = Object.freeze({ 0: 'Desligado', 1: 'Real', 3: 'Três vezes', 8: 'Oito vezes' });
