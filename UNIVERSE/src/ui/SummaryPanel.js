/** Aba "Resumos": acompanha a situação da nave e abre o texto dela; por dentro, dá para consultar qualquer outro assunto. */
import { GROUPS } from '../data/summaries.js';

const $ = (id) => document.getElementById(id), el = (tag, className, textContent = '') => Object.assign(document.createElement(tag), { className, textContent });
const button = (label, act, className = '') => { const b = el('button', className, label); b.type = 'button'; b.addEventListener('click', act); return b; };

export class SummaryPanel {
  constructor(bus, system, summaries) {
    Object.assign(this, { bus, system, summaries, tab: 'agora', shown: null, subject: null, last: 0 });
    this.root = $('summary'); this.body = $('summary-body'); this.handle = $('summary-open');
    bus.on('command:summary', ({ id } = {}) => { if (id) this.open(id); else this.toggle(); });
    this.handle.addEventListener('click', () => { this.handle.blur(); this.toggle(true); });
    $('summary-close').addEventListener('click', () => this.toggle(false));
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && !this.root.hidden) this.toggle(false); });
    this.tabs = [['agora', 'Agora'], ...GROUPS].map(([id, name]) => { const b = button(name, () => (id === 'agora' ? this.now() : this.list(id))); b.dataset.tab = id; $('summary-tabs').append(b); return b; });
  }
  toggle(on = this.root.hidden) { if (on) this.now(); else this.root.hidden = true; }
  now() { const [first, ...more] = this.summaries.situation(); this.#show(first, 'agora', more); }
  open(id) { const t = this.summaries.topic(id); this.#show(id, t.group, t.links); }

  #frame(tab) {
    if (this.root.hidden) { document.exitPointerLock?.(); this.root.hidden = false; }
    this.tab = tab; for (const b of this.tabs) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    this.body.scrollTop = 0; $('summary-tabs').querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
  }
  list(group) {
    this.#frame(group); this.shown = null;
    this.body.replaceChildren(...this.summaries.group(group).flatMap(([title, ids]) => [...(title ? [el('h3', 'dim', title)] : []), this.#links(ids)]));
  }
  #links(ids) { const box = el('div', 'summary-links'); box.append(...ids.map((id) => button(this.summaries.topic(id).title, () => this.open(id)))); return box; }
  #show(id, tab, links) {
    const t = this.summaries.topic(id), { bus, system } = this; this.#frame(tab); this.shown = id;
    if (tab === 'agora') this.handle.classList.remove('fresh');
    this.facts = el('dl', ''); this.#facts(t);
    const go = t.action ? button(t.action[0], () => { bus.emit(t.action[1]); this.open(id); }, 'summary-go') : t.target ? button('Definir como destino', () => { bus.emit('command:target-set', { id: t.target }); this.toggle(false); }, 'summary-go')
      : t.gate ? button(`Apontar a boca estelar para ${t.gate === 'sol' ? 'o Sistema Solar' : system.systemName(t.gate)}`, () => { bus.emit('command:gate-set', { system: t.gate }); bus.emit('command:target-set', { id: system.gates[system.active].id }); this.toggle(false); }, 'summary-go') : null;
    this.body.replaceChildren(el('h2', '', t.title), el('p', 'dim', t.kind), ...(t.image ? [Object.assign(el('img', 'summary-image'), { src: new URL(t.image, document.baseURI).href, alt: t.title, decoding: 'async' })] : []), ...t.text.map((x) => el('p', '', x)), this.facts, ...(t.note ? [el('p', 'summary-note', t.note)] : []), ...(go ? [go] : []),
      ...(links.length ? [el('h3', 'dim', tab === 'agora' ? 'Também nesta situação' : 'Veja também'), this.#links(links)] : []));
  }
  #facts(t) { this.facts.replaceChildren(...t.facts.flatMap(([k, v]) => [el('dt', '', k), el('dd', 'num', v)])); }

  /** Uma vez por segundo: a aba mostra o assunto do momento e os números do texto aberto se renovam. */
  update(now) {
    if (now < this.last + 1) return; this.last = now;
    const id = this.summaries.situation()[0];
    if (id !== this.subject) {
      this.subject = id; $('summary-subject').textContent = this.summaries.topic(id).title;
      this.handle.classList.toggle('fresh', this.root.hidden || this.tab !== 'agora');
    }
    if (!this.root.hidden && this.shown) this.#facts(this.summaries.topic(this.shown));
  }
}
