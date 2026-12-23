import { describe, expect, it } from 'vitest';
import { brakeBoardsOf } from '../src/track/brakeBoards.js';
import { layoutWalls } from '../src/track/walls.js';
import { readTrack } from './support/readTrack.js';

describe('placas de freada', () => {
  const track = readTrack();
  const { corners, boards } = brakeBoardsOf(track, layoutWalls(track));

  it('avisam as seis freadas de Interlagos, com o lado certo', () => {
    expect(corners.map((c) => [track.sectionAt(c.apex).name, c.side])).toEqual([
      ['S do Senna', 1], ['Curva do Lago', 1], ['Ferradura', -1], ['Pinheirinho', -1], ['Bico de Pato', -1], ['Junção', 1],
    ]);
  });

  it('ficam a 150, 100 e 50 m, dos dois lados e fora do asfalto', () => {
    expect(boards.filter((b) => b.distance)).toHaveLength(36);
    for (const b of boards) {
      const here = track.project(b.x, b.z);
      expect(here.inside).toBe(false);
      if (b.distance) expect(Math.min(...corners.map((c) => Math.abs(c.at - b.distance - here.s)))).toBeLessThan(4);
    }
  });
});
