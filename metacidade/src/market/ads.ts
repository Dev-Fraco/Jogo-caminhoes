/** Regras dos painéis de publicidade do Shopping MetaCidade. */
export const ADS = {
  /** Anúncios por painel (giram um de cada vez). */
  SLOTS: 10,
  /** Valor do espaço por período (em centavos). Use 0 para deixar grátis. */
  PRICE_CENTS: 4990,
  DAYS: 30,
  /** Tempo que cada anúncio fica na tela. */
  SECONDS: 8,
  /** Quantos espaços a mesma pessoa pode ter em um painel (evita que uma marca tome o painel inteiro). */
  PER_USER_PER_PANEL: 1,
  TITLE_MAX: 32,
  SLOGAN_MAX: 60,
};

export interface AdPanelInfo { id: string; name: string }

export const AD_PANELS: AdPanelInfo[] = [
  { id: 'P01', name: 'Totem Praça Sul – Oeste' },
  { id: 'P02', name: 'Totem Praça Sul – Leste' },
  { id: 'P03', name: 'Totem Praça Norte – Oeste' },
  { id: 'P04', name: 'Totem Praça Norte – Leste' },
  { id: 'P05', name: 'Telão da Fachada Sul' },
  { id: 'P06', name: 'Telão da Fachada Norte' },
  { id: 'P07', name: 'Cubo de LED – face Sul' },
  { id: 'P08', name: 'Cubo de LED – face Leste' },
  { id: 'P09', name: 'Cubo de LED – face Norte' },
  { id: 'P10', name: 'Cubo de LED – face Oeste' },
];

/** Cores de fundo que o anunciante pode escolher. */
export const AD_COLORS = [0x6a1b9a, 0x0d47a1, 0x00695c, 0xb71c1c, 0xe65100, 0x263238, 0xad1457, 0x1b5e20];

/** Qual anúncio está na tela agora (cada painel começa num ponto diferente da rotação). */
export function slotShowing(panelIndex: number, t: number) {
  return (Math.floor(t / ADS.SECONDS) + panelIndex * 3) % ADS.SLOTS;
}
