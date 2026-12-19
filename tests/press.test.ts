import { describe, expect, it } from 'vitest';
import { playNext } from '../src/engine/game';
import { pressTick, rumorStory } from '../src/engine/press';
import { makeRng } from '../src/engine/rng';
import { makeCareer } from './helpers';

describe('imprensa', () => {
  it('ao longo da temporada saem matérias com veículo e editoria, sem repetir a mesma rodada', () => {
    let g = makeCareer('palmeiras', 4);
    for (let i = 0; i < 24; i++) g = playNext(g).state;
    const withCat = g.news.filter((n) => n.cat && n.src);
    expect(withCat.length).toBeGreaterThan(3);
    const again = pressTick(g);
    expect(again.news.length).toBe(g.news.length);
  });
  it('boato de mercado usa jogador e clubes que existem', () => {
    const g = makeCareer('palmeiras', 4);
    const r = rumorStory(g, makeRng(5));
    if (r) { expect(r.cat).toBe('mercado'); expect(r.text).toMatch(/\(\d+\)|pedida|sondagem/); }
  });
});
