import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { newGodWorld } from '../src/engine/god';
import { GodScreen } from '../src/ui/GodScreen';

const m = new Map<string, string>();
beforeEach(() => {
  m.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) });
});

describe('GodScreen', () => {
  it('sem mundo salvo pede para criar um', () => {
    const html = renderToStaticMarkup(createElement(GodScreen, { onBack: () => {} }));
    expect(html).toContain('Criar mundo');
  });
  it('com mundo salvo mostra as abas e os clubes', () => {
    m.set('vrfc-god-v1', JSON.stringify(newGodWorld('BR', 'brasileirao', 3)));
    const html = renderToStaticMarkup(createElement(GodScreen, { onBack: () => {} }));
    expect(html).toContain('Trazer clube');
    expect(html).toContain('Simular anos');
    expect(html).toContain('god-list');
  });
});
