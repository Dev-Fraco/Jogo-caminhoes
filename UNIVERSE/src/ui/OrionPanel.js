/** Conversa com a ORION: painel, sugestões, legenda das falas proativas e voz do próprio aparelho, se houver. */
import { SUGGESTIONS } from '../orion/Orion.js';

const $ = (id) => document.getElementById(id);
export class OrionPanel {
  constructor(bus, orion) {
    this.root = $('orion'); this.log = $('orion-log'); this.input = $('orion-input'); this.orion = orion; this.voice = false;
    bus.on('command:orion-toggle', () => this.toggle());
    bus.on('orion:say', ({ text }) => { this.#line('orion', text); if (this.root.hidden) this.#caption(text); this.#speak(text); });
    $('orion-form').addEventListener('submit', (e) => { e.preventDefault(); this.ask(this.input.value); this.input.value = ''; });
    $('orion-close').addEventListener('click', () => this.toggle(false));
    this.input.addEventListener('keydown', (e) => { if (e.code === 'Escape') this.toggle(false); });
    for (const s of SUGGESTIONS) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: s }); b.addEventListener('click', () => this.ask(s)); $('orion-chips').append(b); }
    const pt = () => globalThis.speechSynthesis?.getVoices().find((v) => /^pt([-_]BR)?/i.test(v.lang));
    const show = () => { this.speaker = pt(); $('orion-voice').hidden = !this.speaker; };
    show(); globalThis.speechSynthesis?.addEventListener?.('voiceschanged', show);
    $('orion-voice').addEventListener('click', () => { this.voice = !this.voice; $('orion-voice').setAttribute('aria-pressed', String(this.voice)); if (!this.voice) speechSynthesis.cancel(); });
    this.#line('orion', 'ORION a postos. Pergunte sobre o voo ou os astros, ou diga aonde quer ir.');
  }
  toggle(on = this.root.hidden) {
    this.root.hidden = !on;
    if (on) { document.exitPointerLock?.(); $('orion-caption').classList.remove('on'); if (!matchMedia('(pointer: coarse)').matches) this.input.focus(); } else this.input.blur();
  }
  ask(text) {
    if (!text.trim()) return;
    this.#line('voce', text.trim());
    const a = this.orion.ask(text); this.#line('orion', a); this.#speak(a);
  }
  #line(who, text) {
    const p = Object.assign(document.createElement('p'), { className: who, textContent: text });
    this.log.append(p); while (this.log.children.length > 40) this.log.firstChild.remove();
    this.log.scrollTop = this.log.scrollHeight;
  }
  #caption(text) {
    const c = $('orion-caption'); c.textContent = text; c.classList.add('on');
    clearTimeout(this.timer); this.timer = setTimeout(() => c.classList.remove('on'), Math.min(14_000, 3500 + text.length * 55));
  }
  #speak(text) {
    if (!this.voice || !this.speaker) return;
    const u = new SpeechSynthesisUtterance(text); u.voice = this.speaker; u.lang = this.speaker.lang; u.rate = 1.05;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
}
