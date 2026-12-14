import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DB, DeliveryRequest, RequestStatus } from '../types';
import { COLLECT_LABEL, PLATFORM_LABEL, STATUS_LABEL, dateTime, formatPhone, gmapsNavLink, minutesSince, money, time, toCollect, waLink, wazeLink } from '../logic';

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string, number?][]; value: T; onChange: (t: T) => void }) {
  return (
    <nav className="tabs">
      {tabs.map(([k, label, badge]) => (
        <button key={k} className={k === value ? 'on' : ''} onClick={() => onChange(k)}>
          {label}
          {badge ? <span className="dot">{badge}</span> : null}
        </button>
      ))}
    </nav>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>{title}</h3>
          <button className="ghost" onClick={onClose} aria-label="Fechar">✕</button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
      <i />
      {label}
    </button>
  );
}

export function StatusBadge({ status }: { status: RequestStatus }) {
  return <span className={`badge st-${status}`}>{STATUS_LABEL[status]}</span>;
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="stat">
      <small>{label}</small>
      <b>{value}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

/** Re-renderiza a cada 30s para atualizar "há X min". */
export function useTick(ms = 30000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

let audioCtx: AudioContext | null = null;
export function beep() {
  try {
    audioCtx ??= new AudioContext();
    const ctx = audioCtx;
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* sem som */
  }
}

/** Toca alerta quando aparecem novos ids na lista (pedido novo, entrega disponível...). */
export function useAlertOnNew(ids: string[]) {
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (seen.current && ids.some((id) => !seen.current!.has(id))) beep();
    seen.current = new Set(ids);
  }, [ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Cartão de uma corrida: restaurante, paradas, valores e entregador. `stopAction` permite um botão por parada. */
export function RequestCard({ req: r, db, children, showRestaurant = true, stopAction }: { req: DeliveryRequest; db: DB; children?: ReactNode; showRestaurant?: boolean; stopAction?: (stopId: string) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const rest = db.restaurants.find((x) => x.id === r.restaurantId);
  const c = db.couriers.find((x) => x.id === r.courierId);
  const mins = minutesSince(r.createdAt);
  const late = r.status === 'aguardando' && mins >= 5;
  const collect = toCollect(r.stops);
  return (
    <article className={`order ${late ? 'late' : ''}`}>
      <header onClick={() => setOpen(!open)}>
        <div>
          <b>#{r.number}</b> {showRestaurant && <span>· {rest?.name ?? '?'}</span>}
          <div className="muted small">
            {time(r.createdAt)} · há {mins} min · {r.readyInMin ? `pronto em ${r.readyInMin} min` : 'pronto p/ retirar'}
          </div>
        </div>
        <div className="right">
          <StatusBadge status={r.status} />
          <b>{money(r.fee)}</b>
        </div>
      </header>
      {showRestaurant && <div className="small muted">🏪 Retirar: {rest?.address}</div>}
      <ol className="stops">
        {r.stops.map((s) => {
          const n = db.neighborhoods.find((x) => x.id === s.neighborhoodId);
          return (
            <li key={s.id} className={s.deliveredAt ? 'done' : ''}>
              <div>
                <b>{s.address}</b>
                {n && ` — ${n.name}`}
                {s.reference && <span className="muted"> ({s.reference})</span>}
              </div>
              <div className="small muted">
                {s.platform !== 'outro' && `${PLATFORM_LABEL[s.platform]} · `}
                {s.orderCode && `pedido #${s.orderCode} · `}
                {s.customerName && `${s.customerName} · `}
                {s.customerPhone && `${formatPhone(s.customerPhone)} · `}entrega {money(s.fee)}
              </div>
              {s.collect !== 'nada' ? (
                <div className="collect">
                  💰 {COLLECT_LABEL[s.collect]}: <b>{money(s.collectAmount)}</b>
                  {s.collect === 'dinheiro' && s.changeFor ? ` · troco p/ ${money(s.changeFor)} (levar ${money(s.changeFor - s.collectAmount)})` : ''}
                </div>
              ) : (
                <div className="small ok">✓ Já pago</div>
              )}
              {s.deliveredAt ? <div className="small ok">Entregue às {time(s.deliveredAt)}</div> : stopAction?.(s.id)}
            </li>
          );
        })}
      </ol>
      <div className="small">
        {c ? <>🛵 {c.name}{c.phone && ` · ${formatPhone(c.phone)}`}</> : <span className="muted">Sem entregador</span>}
        {collect > 0 && <> · cobrar no total {money(collect)}</>}
      </div>
      {r.notes && <div className="note">Obs: {r.notes}</div>}
      {r.cancelReason && <div className="note bad">Cancelada: {r.cancelReason}</div>}
      {open && (
        <div className="small muted details">
          {r.history.map((h, k) => (
            <div key={k}>
              {dateTime(h.at)} — {STATUS_LABEL[h.status]}
            </div>
          ))}
        </div>
      )}
      {children && <div className="actions">{children}</div>}
    </article>
  );
}

export function WhatsButton({ phone, text, label = 'WhatsApp' }: { phone: string; text?: string; label?: string }) {
  if (!phone) return null;
  return (
    <a className="btn wa" href={waLink(phone, text)} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}

/** Abre o endereço direto no app Google Maps ou Waze, já em modo navegação. */
export function NavButtons({ full }: { full: string }) {
  return (
    <>
      <a className="btn nav gmaps" href={gmapsNavLink(full)} target="_blank" rel="noreferrer">📍 Maps</a>
      <a className="btn nav waze" href={wazeLink(full)} target="_blank" rel="noreferrer">🚗 Waze</a>
    </>
  );
}

export function download(filename: string, content: string, type = 'text/plain') {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
