import { HUD_DEFAULT, HUD_ITEMS, placeHudItem } from '../config/hud.js';

/** Aplica tamanho, lugar e transparência escolhidos pelo jogador a cada parte da tela. */
export class HudLayout {
  constructor(settings) {
    this.settings = settings;
    /** Rascunho do editor; null = vale o que está guardado. */
    this.draft = null;
  }

  init(listen) {
    this.elements = HUD_ITEMS.flatMap(({ id, selector, side }) => [...document.querySelectorAll(selector)].map((element) => ({ id, side, element })));
    listen(window, 'resize', () => this.apply());
    // Uma parte que aparece ou muda de tamanho (botão de DRS, painel do cockpit) precisa ser recolocada.
    this.observer = new ResizeObserver(() => this.apply());
    for (const { element } of this.elements) this.observer.observe(element);
    this.apply();
  }

  get layout() {
    return innerWidth >= innerHeight ? 'landscape' : 'portrait';
  }

  itemOf(id) {
    return (this.draft ?? this.settings.get('hud'))[this.layout]?.[id] ?? HUD_DEFAULT;
  }

  /** Mede os lugares originais e aplica as escolhas. */
  apply() {
    if (!this.elements) return;
    for (const { element } of this.elements) element.style.transform = 'none';
    this.shown = this.elements.map(({ id, side, element }) => ({ id, side, element, base: element.getBoundingClientRect() })).filter((e) => e.base.width > 0);
    this.position();
  }

  /** Só reposiciona, com os lugares já medidos: serve para arrastar. */
  position() {
    const view = { width: innerWidth, height: innerHeight };
    for (const { id, side, element, base } of this.shown) {
      const item = this.itemOf(id);
      const { x, y, size } = placeHudItem(base, item, view, side);
      element.style.transform = size === 1 && !x && !y ? '' : `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${size})`;
      element.style.opacity = item.opacity === 1 ? '' : item.opacity;
    }
  }

  dispose() {
    this.observer?.disconnect();
  }
}
