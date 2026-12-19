import { ClubBadge } from './ClubBadge';
import type { ClubInfo } from '../engine/types';

export type MatchMode = 'sim' | 'fast';

/** Antes de cada partida do seu clube: simulação rápida (vai direto ao resultado) ou simular com os detalhes escritos (mesmo resultado). */
export function MatchChoice({ home, away, divisionName, stadium, onChoose }: { home: ClubInfo; away: ClubInfo; divisionName: string; stadium: string; onChoose: (m: MatchMode) => void }) {
  return (
    <section className="mc" aria-label="Como você quer jogar esta partida?">
      <small className="mc-div">{divisionName}</small>
      <div className="mc-vs">
        <div className="mc-team"><ClubBadge club={home} size={72} /><strong>{home.name}</strong></div>
        <span className="mc-x">X</span>
        <div className="mc-team"><ClubBadge club={away} size={72} /><strong>{away.name}</strong></div>
      </div>
      <p className="mc-std">🏟️ {stadium}</p>
      <button className="mc-opt" onClick={() => onChoose('fast')}>
        <b>⏩ Simulação rápida</b>
        <span>Pula direto para o resultado final.</span>
      </button>
      <button className="mc-opt" onClick={() => onChoose('sim')}>
        <b>📝 Simular com detalhes</b>
        <span>Acompanhe os lances, gols e estatísticas por escrito. O resultado é o mesmo da simulação rápida.</span>
      </button>
    </section>
  );
}
