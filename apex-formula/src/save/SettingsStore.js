import { sanitizeSettings } from '../config/settings.js';

const KEY = 'settings';
const VERSION = 1;

/** Configurações vivas do jogador. Emite 'settings:changed' ({ key, value }) e grava sozinho. */
export class SettingsStore {
  constructor(storage, bus) {
    this.storage = storage;
    this.bus = bus;
    this.values = sanitizeSettings(null);
    this.pendingSave = Promise.resolve();
  }

  async load() {
    try {
      this.values = sanitizeSettings(await this.storage.load(KEY, { version: VERSION }));
    } catch (error) {
      console.warn('Configurações não puderam ser lidas; usando o padrão.', error);
    }
  }

  get(key) {
    if (!(key in this.values)) throw new Error(`Configuração desconhecida: ${key}`);
    return this.values[key];
  }

  set(key, value) {
    const next = sanitizeSettings({ ...this.values, [key]: value });
    if (next[key] === this.get(key)) return;
    this.values = next;
    // Encadeado para as gravações nunca se cruzarem fora de ordem.
    this.pendingSave = this.pendingSave
      .then(() => this.storage.save(KEY, VERSION, this.values))
      .catch((error) => console.warn('Configurações não puderam ser salvas.', error));
    // Só depois de agendar a gravação: quem ouve pode esperar `pendingSave` antes de recarregar a página.
    this.bus.emit('settings:changed', { key, value: next[key] });
  }
}
