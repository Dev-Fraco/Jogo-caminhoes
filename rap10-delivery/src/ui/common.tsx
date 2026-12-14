import { parseLatLng } from '../dispatch';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import type { DB, DeliveryRequest, Notice, RequestStatus } from '../types';
import { COLLECT_LABEL, PLATFORM_LABEL, PROBLEM_LABEL, STATUS_LABEL, dateTime, formatPhone, gmapsNavLink, minutesSince, money, time, toCollect, waLink, wazeLink } from '../logic';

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
export function beep(opts: { sound?: boolean; vibrate?: boolean } = {}) {
  const { sound = true, vibrate = true } = opts;
  if (vibrate) navigator.vibrate?.([200, 100, 200]);
  if (!sound) return;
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
  const late = r.status === 'aguardando' && mins >= db.settings.lateMinutes;
  const readyLabel = r.readyAt ? `✅ pronto às ${time(r.readyAt)}` : r.readyInMin ? `pronto às ~${time(r.createdAt + r.readyInMin * 60000)}` : 'pronto p/ retirar';
  const collect = toCollect(r.stops);
  return (
    <article className={`order ${late ? 'late' : ''}`}>
      <header onClick={() => setOpen(!open)}>
        <div>
          <b>#{r.number}</b> {showRestaurant && <span>· {rest?.name ?? '?'}</span>}
          <div className="muted small">
            {time(r.createdAt)} · há {mins} min · {readyLabel}
          </div>
        </div>
        <div className="right">
          <StatusBadge status={r.status} />
          <b>{money(r.fee)}</b>
        </div>
      </header>
      {showRestaurant && <div className="small muted">🏪 Retirar: {rest?.address}</div>}
      {r.arrivedAt && r.status === 'aceita' && <div className="small ok">🛵 Entregador chegou no restaurante às {time(r.arrivedAt)}</div>}
      {r.status === 'aceita' && r.pickup?.courierAt && !r.pickup.restaurantAt && <div className="small warn-t">⏳ Entregador diz que pegou · aguardando o restaurante liberar</div>}
      {r.status === 'aceita' && r.pickup?.restaurantAt && !r.pickup.courierAt && <div className="small ok">✅ Restaurante liberou · aguardando o entregador confirmar</div>}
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
              {s.problem && !s.deliveredAt && (
                <div className="note bad">⚠️ {PROBLEM_LABEL[s.problem.reason]}{s.problem.note && ` — ${s.problem.note}`} ({time(s.problem.at)})</div>
              )}
              {s.deliveredAt ? (
                <div className="small ok">Entregue às {time(s.deliveredAt)}</div>
              ) : s.returnedAt ? (
                <div className="small error">↩ Devolvido ao restaurante às {time(s.returnedAt)}</div>
              ) : (
                stopAction?.(s.id)
              )}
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
      {r.rating && <div className="small">Avaliação: <Stars value={r.rating.stars} />{r.rating.comment && <span className="muted"> — {r.rating.comment}</span>}</div>}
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

/**
 * Salvar um arquivo (backup, planilha). No navegador baixa; no app Android abre o "Compartilhar"
 * (WhatsApp, Drive, e-mail…), porque o app não tem a barra de downloads do navegador.
 */
export async function download(filename: string, content: string, type = 'text/plain') {
  if (Capacitor.isNativePlatform()) {
    try {
      const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
      const { Share } = await import('@capacitor/share');
      const res = await Filesystem.writeFile({ path: filename, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: filename, url: res.uri, dialogTitle: 'Salvar ou enviar arquivo' });
    } catch (e) {
      if (!String(e).includes('cancel')) alert('Não foi possível salvar o arquivo: ' + e);
    }
    return;
  }
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function Stars({ value, onChange }: { value: number; onChange?: (v: number) => void }) {
  return (
    <span className="stars">
      {[1, 2, 3, 4, 5].map((i) =>
        onChange ? (
          <button key={i} type="button" className={i <= value ? 'on' : ''} onClick={() => onChange(i)} aria-label={`${i} estrelas`}>★</button>
        ) : (
          <i key={i} className={i <= Math.round(value) ? 'on' : ''}>★</i>
        ),
      )}
    </span>
  );
}

/** Avisos do Rap10 no topo do app. */
export function NoticeBanner({ notices }: { notices: Notice[] }) {
  if (!notices.length) return null;
  return (
    <div className="notices">
      {notices.map((n) => <div key={n.id} className="notice">📢 {n.text}</div>)}
    </div>
  );
}

/**
 * Localização de uma loja: "usar a localização deste celular" (estando na loja) ou colar o link do Google Maps.
 * Usada para o sistema achar o entregador mais perto.
 */
export function LocationPicker({ value, onChange }: { value: { lat?: number; lng?: number }; onChange: (pos: { lat: number; lng: number } | null) => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const has = typeof value.lat === 'number' && typeof value.lng === 'number';
  const fromDevice = () => {
    if (!('geolocation' in navigator)) return setMsg('Este aparelho não tem GPS.');
    setMsg('Buscando GPS…');
    navigator.geolocation.getCurrentPosition(
      (p) => { onChange({ lat: p.coords.latitude, lng: p.coords.longitude }); setMsg(`Localização salva (precisão de ${Math.round(p.coords.accuracy)} m).`); },
      () => setMsg('Não foi possível pegar o GPS. Ligue a localização do celular e permita o acesso.'),
      { enableHighAccuracy: true, timeout: 20000 },
    );
  };
  return (
    <div className="loc-picker">
      <p className="small">
        {has ? <>📍 <b>Localização salva</b> · <a href={`https://www.google.com/maps?q=${value.lat},${value.lng}`} target="_blank" rel="noreferrer">ver no mapa</a></> : '⚠️ Sem localização: o sistema usa só o bairro para achar o entregador mais perto.'}
      </p>
      <div className="row wrap">
        <button type="button" className="light" onClick={fromDevice}>📍 Usar a localização deste celular</button>
        {has && <button type="button" className="ghost" onClick={() => { onChange(null); setMsg(''); }}>Remover</button>}
      </div>
      <div className="row">
        <input placeholder="ou cole o link do Google Maps / coordenadas" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="button" className="light" onClick={() => { const p = parseLatLng(text); if (!p) return setMsg('Não achei as coordenadas. No Google Maps, toque e segure no local e copie os números (ex.: -4.9708, -39.0153).'); onChange(p); setText(''); setMsg('Localização salva.'); }}>Usar</button>
      </div>
      {msg && <p className="muted small">{msg}</p>}
    </div>
  );
}
