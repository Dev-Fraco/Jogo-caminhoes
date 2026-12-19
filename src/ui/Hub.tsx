import type { GameState } from '../engine/types';
import { marketBadge } from './MarketDeals';
import { pendingCount } from '../engine/inbox';
import { ownsPhone, unreadCount } from '../engine/phone';
import { openDrama } from '../engine/drama';
import type { MenuTarget } from './SideMenu';

interface Tile { id: MenuTarget; icon: string; label: string; sub: string; wide?: boolean }
const TILES: Tile[] = [
  { id: 'lineup', icon: '📋', label: 'Escalação', sub: 'Time e tática', wide: true },
  { id: 'squad', icon: '👕', label: 'Elenco', sub: 'Jogadores' },
  { id: 'youth', icon: '🌱', label: 'Base', sub: 'Categorias' },
  { id: 'transfers', icon: '🔁', label: 'Mercado', sub: 'Compras e vendas', wide: true },
  { id: 'table', icon: '📊', label: 'Tabelas', sub: 'Jogos e classificação' },
  { id: 'calendar', icon: '📅', label: 'Calendário', sub: 'Datas' },
  { id: 'finance', icon: '💰', label: 'Finanças', sub: 'Caixa e patrocínios', wide: true },
  { id: 'stadium', icon: '🏟️', label: 'Estádio', sub: 'Obras' },
  { id: 'world', icon: '🌍', label: 'Mundo', sub: 'Ligas' },
  { id: 'scorers', icon: '⚽', label: 'Artilharia', sub: 'Gols' },
  { id: 'hist', icon: '🏆', label: 'Troféus', sub: 'Campeões' },
  { id: 'profile', icon: '🧑‍💼', label: 'Treinador', sub: 'Carreira' },
  { id: 'phone', icon: '📱', label: 'Celular', sub: 'Redes e mensagens' },
  { id: 'shop', icon: '🛍️', label: 'Loja', sub: 'Compras', wide: true },
];

/** Painel em grade da tela inicial: um bloco grande para cada área do jogo, com avisos de pendências. */
export function Hub({ game, onGo }: { game: GameState; onGo: (t: MenuTarget) => void }) {
  const badge = (id: MenuTarget): number => id === 'transfers' ? marketBadge(game) : id === 'phone' && ownsPhone(game) ? unreadCount(game) + pendingCount(game) : id === 'squad' && openDrama(game) ? 1 : 0;
  return (
    <nav className="hub" aria-label="Painel do jogo">
      {TILES.map((t, i) => (
        <button key={t.id} className={`hub-tile ${t.wide ? 'wide' : ''}`} style={{ animationDelay: `${i * 35}ms` }} onClick={() => onGo(t.id)}>
          <span className="hub-ico" aria-hidden="true">{t.icon}</span>
          <b>{t.label}</b><small>{t.sub}</small>
          {badge(t.id) > 0 && <i className="hub-badge">{badge(t.id)}</i>}
        </button>
      ))}
    </nav>
  );
}
