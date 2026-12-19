import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { godSimulate, newGodWorld } from '../src/engine/god';
import { simLeagues } from '../src/engine/sim';
import { Cups, Estaduais, Players, Squad, Standings } from '../src/ui/GodExplorer';

const html = (c: unknown, g: unknown) => renderToStaticMarkup(createElement(c as never, { g } as never));

describe('Explorador do Modo Deus', () => {
  it('Brasil: classificação, estaduais, copas, jogadores depois de 1 ano', async () => {
    const g = await godSimulate(newGodWorld('BR', 'brasileirao', 5), 1);
    expect(html(Standings, g)).toContain('Pts');
    const est = html(Estaduais, g);
    expect(est).toContain('Estado');
    expect(html(Cups, g).length).toBeGreaterThan(20);
    expect(html(Players, g)).toContain('jogadores no mundo');
    expect(renderToStaticMarkup(createElement(Squad, { g, id: g.divisions[0].clubIds[0] }))).toContain('god-list');
  }, 120000);
  it('toda liga do jogo abre sem erro (início de temporada)', () => {
    for (const l of simLeagues()) {
      const g = newGodWorld(l.countryId, l.leagueId, 2);
      for (const c of [Standings, Estaduais, Cups, Players]) expect(() => html(c, g), l.label).not.toThrow();
    }
  }, 120000);
});

describe('Campeões do Modo Deus', () => {
  it('mostra só os anos; tabelas de todos os anos ficam guardadas', async () => {
    const { Champions } = await import('../src/ui/GodScreen');
    const g = await godSimulate(newGodWorld('BR', 'brasileirao', 9), 5);
    expect(g.history.every((h) => h.tables && h.tables.length > 0)).toBe(true);
    const out = renderToStaticMarkup(createElement(Champions, { g }));
    expect(out).toContain('god-years');
    expect(out).toContain(String(g.history[0].season));
    expect(out).not.toContain('🏆 '); // nome do campeão não aparece na lista de anos
  }, 180000);
});
