import { useState } from 'react';
import { answerDrama, dramaOf, openDrama } from '../engine/drama';
import { audio } from '../audio/audio';
import type { GameState } from '../engine/types';

/** Acontecimento do vestiário: aparece na tela principal e pede uma decisão. */
export function DramaModal({ game, onChange }: { game: GameState; onChange: (g: GameState) => void }) {
  const ev = openDrama(game);
  const [later, setLater] = useState<string>('');
  const [done, setDone] = useState<{ title: string; result: string } | null>(null);
  if (done) {
    return (
      <div className="drama" role="dialog" aria-modal="true" aria-label="Resultado">
        <div className="drama-card">
          <h2>{done.title}</h2>
          <p className="drama-res">{done.result}</p>
          <button className="primary" onClick={() => setDone(null)}>Continuar</button>
        </div>
      </div>
    );
  }
  if (!ev || later === ev.id) return null;
  const choose = (o: string) => {
    const next = answerDrama(game, o);
    audio.sfx('whoosh');
    setDone({ title: ev.title, result: dramaOf(next).log[0]?.result ?? '' });
    onChange(next);
  };
  return (
    <div className="drama" role="dialog" aria-modal="true" aria-label={ev.title}>
      <div className="drama-card">
        <div className="drama-ico" aria-hidden>{ev.emoji}</div>
        <h2>{ev.title}</h2>
        <p>{ev.body}</p>
        <div className="drama-opts">
          {ev.options.map((o) => (
            <button key={o.id} className="drama-opt" onClick={() => choose(o.id)}><b>{o.label}</b><span>{o.hint}</span></button>
          ))}
        </div>
        <button className="btn" onClick={() => setLater(ev.id)}>Decidir depois</button>
      </div>
    </div>
  );
}
