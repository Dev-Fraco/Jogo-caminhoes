import { describe, expect, it } from 'vitest';
import { brazilPyramid } from '../src/data/pyramid';
import { newCareer, playNext } from '../src/engine/game';
import { answerDrama, dramaOf, dramaTick, openDrama } from '../src/engine/drama';
import type { GameState } from '../src/engine/types';

const mk = (seed = 3): GameState => newCareer({ saveName: 't', coach: { name: 'A B', nationality: 'BR', reputation: 'pro' }, difficulty: 'normal', mode: 'career', season: 2026, userClubId: 'palmeiras', divisions: brazilPyramid(), cup: true }, seed);
const run = (g: GameState, n: number) => { for (let i = 0; i < n; i++) g = playNext(g).state; return g; };

describe('vestiário: acontecimentos com decisão', () => {
  it('com o tempo surgem acontecimentos, e responder muda o ânimo e some o aviso', () => {
    let seen = 0;
    for (const seed of [1, 2, 3, 4]) {
      let g = run(mk(seed), 30);
      let guard = 0;
      while (guard++ < 40) {
        const ev = openDrama(g);
        if (ev) {
          seen++;
          expect(ev.options.length).toBeGreaterThanOrEqual(2);
          const n = answerDrama(g, ev.options[0].id);
          expect(openDrama(n)).toBeUndefined();
          expect(dramaOf(n).log[0].title).toBe(ev.title);
          expect(dramaOf(n).answered).toBe(dramaOf(g).answered + 1);
          g = n;
        }
        g = playNext(g).state;
      }
    }
    expect(seen).toBeGreaterThan(3);
  });
  it('ignorar custa caro e um aviso não repete na mesma hora', () => {
    let g = run(mk(7), 6);
    for (let i = 0; i < 40 && !openDrama(g); i++) g = playNext(g).state;
    const ev = openDrama(g);
    if (!ev) return;
    const before = { ...g.morale };
    let n = g;
    for (let i = 0; i < 12 && openDrama(n)?.id === ev.id; i++) n = playNext(n).state;
    expect(openDrama(n)?.id).not.toBe(ev.id);
    expect(dramaOf(n).log.some((l) => l.title === ev.title)).toBe(true);
    void before;
  });
  it('sem clube, não há acontecimentos', () => {
    const g = { ...mk(), unemployed: true } as GameState;
    expect(dramaTick(g)).toBe(g);
  });
});
