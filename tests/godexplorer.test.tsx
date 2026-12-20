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


describe('Tabela do Modo Deus — o ano escolhido fica', () => {
  it('mostra a tabela do ano escolhido e avisa quando a liga não tem esse ano (sem trocar sozinho)', async () => {
    const g = await godSimulate(newGodWorld('PY', simLeagues().find((l) => l.countryId === 'PY')!.leagueId, 4), 2);
    const y = g.history[0].season;
    const out = renderToStaticMarkup(createElement(Standings, { g, year: y, onYear: () => {} }));
    expect(out).toContain(`value="${y}" selected`);
    expect(out).toContain('god-tb');
    const miss = renderToStaticMarkup(createElement(Standings, { g, year: 2090, onYear: () => {} }));
    expect(miss).toContain('2090');
    expect(miss).toContain('não tem a tabela');
  }, 120000);
});
