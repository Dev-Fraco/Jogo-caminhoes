import { HUD_LAYOUTS } from '../config/hud.js';
import { sanitizeSettings } from '../config/settings.js';

const KEY = 'settings';
export const VERSION = 2;
export const MIGRATIONS = {
  /** A barra horizontal passou a ser o modo normal de virar, e o tamanho dos controles foi para o editor da tela. */
  1: ({ touchScale: size = 1, ...data }) => ({
    ...data,
    steerMode: data.steerMode === 'gyro' ? 'gyro' : 'slide',
    hud: size === 1 ? {} : Object.fromEntries(HUD_LAYOUTS.map((l) => [l, Object.fromEntries(['steer', 'brake', 'gas'].map((id) => [id, { x: 0, y: 0, size, opacity: 1 }]))])),
  }),
};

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
      this.values = sanitizeSettings(await this.storage.load(KEY, { version: VERSION, migrations: MIGRATIONS }));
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
