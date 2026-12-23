/** Partes da tela de pilotagem que o jogador pode aumentar, mover e deixar transparentes. `side`: borda de onde crescem (0 esquerda, 1 direita). */
export const HUD_ITEMS = Object.freeze([
  { id: 'steer', label: 'Direção', selector: '.turn, .slide', side: 0 },
  { id: 'brake', label: 'Freio', selector: '.pedal.brake', side: 1 },
  { id: 'gas', label: 'Acelerador', selector: '.pedal.gas', side: 1 },
  { id: 'energy', label: 'Bateria', selector: '#energy', side: 1 },
  { id: 'shift', label: 'Marchas', selector: '#shift', side: 1 },
  { id: 'drs', label: 'DRS', selector: '#drs-now', side: 1 },
  { id: 'dash', label: 'Painel', selector: '#dash' },
  { id: 'drive', label: 'Volta e mapa', selector: '#drive' },
  { id: 'nav', label: 'Botões de cima', selector: '#hud nav' },
]);

export const HUD_LIMITS = Object.freeze({ size: [0.5, 2], opacity: [0.1, 1] });
export const HUD_DEFAULT = Object.freeze({ x: 0, y: 0, size: 1, opacity: 1 });
export const HUD_LAYOUTS = Object.freeze(['landscape', 'portrait']);

const within = (v, [min, max], def) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);

/** x e y: deslocamento em fração da largura e da altura da tela. Só o que difere do padrão é guardado. */
export function cleanHud(raw) {
  const out = {};
  for (const layout of HUD_LAYOUTS) {
    const items = {};
    for (const { id } of HUD_ITEMS) {
      const s = raw?.[layout]?.[id];
      if (!s || typeof s !== 'object') continue;
      const item = { x: within(s.x, [-1, 1], 0), y: within(s.y, [-1, 1], 0), size: within(s.size, HUD_LIMITS.size, 1), opacity: within(s.opacity, HUD_LIMITS.opacity, 1) };
      if (Object.keys(HUD_DEFAULT).some((k) => item[k] !== HUD_DEFAULT[k])) items[id] = item;
    }
    if (Object.keys(items).length) out[layout] = items;
  }
  return out;
}

/**
 * Onde a parte fica. Ela cresce a partir da borda da tela mais próxima, para que freio e acelerador, aumentados juntos,
 * não fiquem um sobre o outro. Nunca sai da tela nem fica maior que ela: "Ajustes" precisa continuar ao alcance.
 * @param {{ left: number, top: number, width: number, height: number }} base lugar original
 * @returns {{ x: number, y: number, size: number }} deslocamento do centro, em px, e tamanho que coube
 */
export function placeHudItem(base, item, view, side) {
  const scale = Math.min(item.size, Math.max(1, Math.min(view.width / base.width, view.height / base.height)));
  const along = (start, length, size, shift, edge) => {
    const center = start + length / 2;
    const anchor = edge !== undefined ? edge * size : center < size / 3 ? 0 : center > (size * 2) / 3 ? size : size / 2;
    const half = (length * scale) / 2;
    const wanted = anchor + (center - anchor) * scale + shift * size;
    return (half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, wanted))) - center;
  };
  return { x: along(base.left, base.width, view.width, item.x, side), y: along(base.top, base.height, view.height, item.y), size: scale };
}
