/** As quatro categorias do catálogo. Todo objeto do jogo declara exatamente uma. */
export const Category = Object.freeze({
  CONFIRMED: 'real-confirmado',
  INCOMPLETE: 'real-incompleto',
  PROCEDURAL: 'procedural',
  FICTIONAL: 'ficticio',
});
export const CATEGORY_LABEL = Object.freeze({
  'real-confirmado': 'Objeto real confirmado',
  'real-incompleto': 'Objeto real, dados incompletos',
  procedural: 'Gerado proceduralmente',
  ficticio: 'Fenômeno fictício',
});
export const isReal = (c) => c === Category.CONFIRMED || c === Category.INCOMPLETE;
