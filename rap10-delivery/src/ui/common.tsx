import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DB, Order, OrderStatus } from '../types';
import { PAYMENT_LABEL, SOURCE_LABEL, STATUS_LABEL, dateTime, mapsLink, minutesSince, money, orderText, time, waLink, formatPhone } from '../logic';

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

export function StatusBadge({ status }: { status: OrderStatus }) {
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

export function OrderCard({ order: o, db, children, showRestaurant = true, showCustomer = true }: { order: Order; db: DB; children?: ReactNode; showRestaurant?: boolean; showCustomer?: boolean }) {
  const [open, setOpen] = useState(false);
  const r = db.restaurants.find((x) => x.id === o.restaurantId);
  const n = db.neighborhoods.find((x) => x.id === o.neighborhoodId);
  const c = db.couriers.find((x) => x.id === o.courierId);
  const mins = minutesSince(o.createdAt);
  const late = ['novo', 'aceito', 'preparando'].includes(o.status) && r && mins > r.prepMinutes + 10;
  return (
    <article className={`order ${late ? 'late' : ''}`}>
      <header onClick={() => setOpen(!open)}>
        <div>
          <b>#{o.number}</b> {showRestaurant && <span className="muted">· {r?.name ?? '?'}</span>}
          <div className="muted small">
            {time(o.createdAt)} · há {mins} min · {SOURCE_LABEL[o.source]}
          </div>
        </div>
        <div className="right">
          <StatusBadge status={o.status} />
          <b>{money(o.total)}</b>
        </div>
      </header>
      <ul className="items">
        {o.items.map((i, k) => (
          <li key={k}>
            <b>{i.qty}x</b> {i.name}
            {i.note && <em> — {i.note}</em>}
          </li>
        ))}
      </ul>
      {showCustomer && (
        <div className="small">
          👤 {o.customerName} {o.customerPhone && `· ${formatPhone(o.customerPhone)}`}
          <br />📍 {o.address}
          {n && ` — ${n.name}`}
          {o.reference && <span className="muted"> ({o.reference})</span>}
        </div>
      )}
      <div className="small">
        💳 {PAYMENT_LABEL[o.payment]}
        {o.payment === 'dinheiro' && o.changeFor ? ` · troco p/ ${money(o.changeFor)} (levar ${money(o.changeFor - o.total)})` : ''}
        {c && <> · 🛵 {c.name}</>}
      </div>
      {o.notes && <div className="note">Obs: {o.notes}</div>}
      {o.cancelReason && <div className="note bad">Cancelado: {o.cancelReason}</div>}
      {open && (
        <div className="small muted details">
          Produtos {money(o.subtotal)} + entrega {money(o.deliveryFee)}
          {o.history.map((h, k) => (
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

export function MapsButton({ address, city, label = 'Mapa' }: { address: string; city: string; label?: string }) {
  return (
    <a className="btn light" href={mapsLink(address, city)} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}

export function SendOrderToCustomer({ order, db }: { order: Order; db: DB }) {
  return <WhatsButton phone={order.customerPhone} text={orderText(order, db)} label="Enviar ao cliente" />;
}

export function download(filename: string, content: string, type = 'text/plain') {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
