import { useEffect, useState } from 'react';
import { audio } from '../audio/audio';
import { annualTotal, breakFee, breakSponsor, commercialTier, contractOf, ensureSponsors, signSponsor, SLOTS, sponsorsOf, type SponsorSlot } from '../engine/sponsors';
import { formatBudget } from '../newgame/format';
import type { GameState } from '../engine/types';

const TIER = ['', 'Comércio local', 'Regional', 'Nacional', 'Grande marca', 'Gigante nacional'];

/** Patrocínios do uniforme: master, material esportivo, costas, manga, calção e meião, com propostas e contratos. */
export function Sponsors({ game, onChange }: { game: GameState; onChange: (g: GameState) => void }) {
  const [msg, setMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const [open, setOpen] = useState<SponsorSlot | null>('master');
  useEffect(() => { const g2 = ensureSponsors(game); if (g2 !== game) onChange(g2); }, [game.season, game.userClubId]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = sponsorsOf(game);
  const sign = (id: string) => { const r = signSponsor(game, id); if (!r.ok) { setMsg({ t: r.error, ok: false }); audio.sfx('error'); return; } onChange(r.state); audio.sfx('cash'); setMsg({ t: 'Contrato assinado! As parcelas caem todo mês no caixa do clube.', ok: true }); };
  const brk = (id: string) => { const r = breakSponsor(game, id); if (!r.ok) { setMsg({ t: r.error, ok: false }); audio.sfx('error'); return; } onChange(r.state); setMsg({ t: 'Contrato rescindido (multa paga).', ok: true }); };
  return (
    <section className="card mk-card spn" aria-label="Patrocínios">
      <h3>👕 Patrocínios do uniforme</h3>
      <p className="hint">Porte comercial do clube: <b>{TIER[commercialTier(game)]}</b>. Contratos de 1 a 3 anos, valor fixo pago em 12 parcelas, luvas na assinatura e bônus por título e meta. Cada setor patrocina uma vez só.</p>
      <div className="spn-sum"><span>Contratos: <b>{st.contracts.length}</b>/{SLOTS.length}</span><span>Por ano: <b>{formatBudget(annualTotal(game))}</b></span><span>Já recebido: <b>{formatBudget(st.earned)}</b></span></div>
      {msg && <p className={`shop-msg ${msg.ok ? 'ok' : 'bad'}`} role="status">{msg.t}</p>}
      <ul className="spn-slots">
        {SLOTS.map((s) => {
          const c = contractOf(game, s.id);
          const offers = st.offers.filter((o) => o.slot === s.id);
          return (
            <li key={s.id} className={`spn-slot ${c ? 'has' : ''}`}>
              <button className="spn-head" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id}>
                <span aria-hidden="true">{s.icon}</span><b>{s.label}</b>
                <em>{c ? `${c.brand} · ${formatBudget(c.annual)}/ano` : offers.length ? `${offers.length} propostas` : 'sem propostas'}</em>
              </button>
              {open === s.id && (
                <div className="spn-body">
                  <small>{s.hint}</small>
                  {c ? (
                    <div className="spn-row">
                      <div><b>{c.brand}</b><small>Até a temporada {c.untilSeason} · bônus título {formatBudget(c.bonusTitle)} · bônus meta {formatBudget(c.bonusMeta)}</small></div>
                      <button className="btn" onClick={() => brk(c.id)}>Rescindir ({formatBudget(breakFee(game, c))})</button>
                    </div>
                  ) : offers.length === 0 ? <p className="hint">Nenhuma empresa interessada agora. Novas propostas chegam a cada temporada.</p> : offers.map((o) => (
                    <div key={o.id} className="spn-row">
                      <div><b>{o.brand}</b><small>{formatBudget(o.annual)}/ano · {o.years} {o.years === 1 ? 'ano' : 'anos'}{o.luvas ? ` · luvas ${formatBudget(o.luvas)}` : ''}{o.bonusTitle ? ` · bônus título ${formatBudget(o.bonusTitle)}` : ''}{o.bonusMeta ? ` · meta ${formatBudget(o.bonusMeta)}` : ''}</small></div>
                      <button className="primary" onClick={() => sign(o.id)}>Assinar</button>
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
