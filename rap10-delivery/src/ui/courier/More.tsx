/** Telas extras do app do entregador: preferências, dados, pausa, turno, emergência, ajuda e detalhes. */
import { useEffect, useState, type ReactNode } from 'react';
import type { Courier, DB, DeliveryRequest, Vehicle } from '../../types';
import {
  COLLECT_LABEL, PLATFORM_LABEL, PROBLEM_LABEL, STATUS_LABEL, VEHICLE_LABEL, balances, buildReport, dateTime, money, noticesFor,
  parseMoney, stopDone, time, waLink,
} from '../../logic';
import { changeOwnPin, pauseCourier, setCourierOnline, updateCourierSelf } from '../../store';
import { beep } from '../common';
import { Icon } from './icons';

// ---------------------------------------------------------------- preferências do aparelho

export interface Prefs {
  navApp: 'gmaps' | 'waze';
  sound: boolean;
  vibrate: boolean;
  keepAwake: boolean;
}
const DEFAULT_PREFS: Prefs = { navApp: 'gmaps', sound: true, vibrate: true, keepAwake: true };

/** Preferências que ficam só neste celular (app de navegação, som, vibração, tela ligada). */
export function usePrefs(courierId: string): [Prefs, (p: Partial<Prefs>) => void] {
  const key = `rap10.prefs.${courierId}`;
  const [prefs, setPrefs] = useState<Prefs>(() => {
    try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return DEFAULT_PREFS; }
  });
  const set = (p: Partial<Prefs>) => setPrefs((old) => {
    const next = { ...old, ...p };
    localStorage.setItem(key, JSON.stringify(next));
    return next;
  });
  return [prefs, set];
}

/** Mantém a tela acesa (durante a corrida), quando o celular deixa. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let alive = true;
    const ask = () => {
      (navigator as unknown as { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
        .request('screen').then((l) => { if (alive) lock = l; else l.release(); }).catch(() => {});
    };
    ask();
    const vis = () => { if (document.visibilityState === 'visible') ask(); };
    document.addEventListener('visibilitychange', vis);
    return () => { alive = false; document.removeEventListener('visibilitychange', vis); lock?.release().catch(() => {}); };
  }, [on]);
}

// ---------------------------------------------------------------- peças comuns

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="cx-offer-bg" onClick={onClose}>
      <div className="cx-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="cx-sheet-head"><h3>{title}</h3><button className="cx-x" onClick={onClose} aria-label="Fechar"><Icon.x /></button></div>
        {children}
      </div>
    </div>
  );
}

function Tg({ on, onChange, label, sub, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; sub?: string; disabled?: boolean }) {
  return (
    <button className={`cx-tg ${on ? 'on' : ''}`} disabled={disabled} onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      <span><b>{label}</b>{sub && <small>{sub}</small>}</span>
      <i />
    </button>
  );
}

function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="cx-seg">
      {options.map(([k, l]) => <button key={String(k)} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>{l}</button>)}
    </div>
  );
}

const Label = ({ children }: { children: ReactNode }) => <small className="cx-label">{children}</small>;

export function MenuRow({ icon, title, sub, onClick, tone, right }: { icon: ReactNode; title: string; sub?: string; onClick: () => void; tone?: string; right?: ReactNode }) {
  return (
    <button className="cx-row" onClick={onClick}>
      <div className={`cx-row-ic ${tone ?? ''}`}>{icon}</div>
      <div className="cx-row-main"><b>{title}</b>{sub && <small>{sub}</small>}</div>
      {right ?? <Icon.chevron />}
    </button>
  );
}

const durationText = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m} min`;
};

// ---------------------------------------------------------------- Meus dados

export function DataSheet({ c, userId, onClose }: { c: Courier; userId: string; onClose: () => void }) {
  const [phone, setPhone] = useState(c.phone);
  const [vehicle, setVehicle] = useState<Vehicle>(c.vehicle);
  const [plate, setPlate] = useState(c.plate);
  const [pix, setPix] = useState(c.pix ?? '');
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [msg, setMsg] = useState('');
  const save = () => {
    updateCourierSelf(c.id, { phone: phone.trim(), vehicle, plate: plate.trim().toUpperCase(), pix: pix.trim() });
    if (newPin || oldPin) {
      const err = changeOwnPin(userId, oldPin, newPin);
      if (err) return setMsg(err);
    }
    onClose();
  };
  return (
    <Sheet title="Meus dados" onClose={onClose}>
      <Label>Telefone / WhatsApp</Label>
      <input className="cx-input" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      <Label>Veículo</Label>
      <Seg value={vehicle} options={(Object.keys(VEHICLE_LABEL) as Vehicle[]).map((v) => [v, VEHICLE_LABEL[v]])} onChange={setVehicle} />
      {vehicle !== 'bike' && <><Label>Placa</Label><input className="cx-input" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="ABC1D23" /></>}
      <Label>Chave Pix (para receber os acertos)</Label>
      <input className="cx-input" value={pix} onChange={(e) => setPix(e.target.value)} placeholder="CPF, telefone, e-mail ou chave aleatória" />
      <Label>Trocar senha (opcional)</Label>
      <div className="cx-row-btns">
        <input className="cx-input" type="password" inputMode="numeric" placeholder="Senha atual" value={oldPin} onChange={(e) => setOldPin(e.target.value)} />
        <input className="cx-input" type="password" inputMode="numeric" placeholder="Nova senha" value={newPin} onChange={(e) => setNewPin(e.target.value)} />
      </div>
      {msg && <p className="cx-err">{msg}</p>}
      <button className="cx-btn hot" onClick={save}>Salvar</button>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Preferências de corrida

export function RidePrefsSheet({ db, c, onClose }: { db: DB; c: Courier; onClose: () => void }) {
  const [goal, setGoal] = useState(c.dailyGoal ? money(c.dailyGoal).replace('R$', '').trim() : '');
  const comboAllowed = db.settings.comboEnabled && db.settings.maxActivePerCourier !== 1;
  return (
    <Sheet title="Preferências de corrida" onClose={onClose}>
      <Tg on={comboAllowed && !c.noCombo} disabled={!comboAllowed} onChange={(v) => updateCourierSelf(c.id, { noCombo: !v })}
        label="Aceitar 2 corridas juntas" sub={comboAllowed ? 'Só quando o restaurante e a rota combinam' : 'Desligado pelo Rap10'} />
      <Label>Distância máxima até o restaurante</Label>
      <Seg value={c.maxKm ?? 0} options={[[0, 'Sem limite'], [2, '2 km'], [3, '3 km'], [5, '5 km'], [8, '8 km']]} onChange={(v) => updateCourierSelf(c.id, { maxKm: v || undefined })} />
      <p className="cx-muted small">Vale quando o seu GPS e a localização da loja são conhecidos.</p>
      <Label>Meta de ganhos do dia</Label>
      <div className="cx-row-btns">
        <input className="cx-input" inputMode="decimal" placeholder="Ex.: 80,00" value={goal} onChange={(e) => setGoal(e.target.value)} />
        <button className="cx-btn ghost small" onClick={() => { updateCourierSelf(c.id, { dailyGoal: parseMoney(goal) || undefined }); onClose(); }}>Salvar</button>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- App e alertas

export function AppPrefsSheet({ prefs, setPrefs, onClose }: { prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void; onClose: () => void }) {
  return (
    <Sheet title="App e alertas" onClose={onClose}>
      <Label>Navegar com</Label>
      <Seg value={prefs.navApp} options={[['gmaps', 'Google Maps'], ['waze', 'Waze']]} onChange={(v) => setPrefs({ navApp: v })} />
      <Tg on={prefs.sound} onChange={(v) => setPrefs({ sound: v })} label="Som de corrida nova" />
      <Tg on={prefs.vibrate} onChange={(v) => setPrefs({ vibrate: v })} label="Vibrar" />
      <Tg on={prefs.keepAwake} onChange={(v) => setPrefs({ keepAwake: v })} label="Tela sempre ligada" sub="Enquanto estiver online ou em corrida" />
      <button className="cx-btn outline" onClick={() => beep(prefs)}><Icon.alert /> Testar alerta</button>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Pausa

export function PauseSheet({ c, onClose }: { c: Courier; onClose: () => void }) {
  return (
    <Sheet title="Fazer uma pausa" onClose={onClose}>
      <p className="cx-muted">Você continua online, mas não recebe corridas novas até a pausa acabar.</p>
      <div className="cx-pause-grid">
        {[10, 15, 30, 45, 60].map((m) => <button key={m} onClick={() => { pauseCourier(c.id, m); onClose(); }}><b>{m}</b><small>min</small></button>)}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Encerrar turno

export function ShiftSheet({ db, c, onClose }: { db: DB; c: Courier; onClose: () => void }) {
  const since = c.onlineSince ?? new Date().setHours(0, 0, 0, 0);
  const rep = buildReport(db, since, Date.now() + 1, (r) => r.courierId === c.id);
  const bal = balances(db).couriers.find((x) => x.id === c.id);
  const summary = `Resumo do turno — ${c.name}\nDas ${time(since)} às ${time(Date.now())} (${durationText(Date.now() - since)})\n` +
    `Corridas: ${rep.done} · Entregas: ${rep.stops}\nGanhos: ${money(rep.courierPay)}\nDinheiro recebido de clientes: ${money(rep.cash)}` +
    (c.pix ? `\nMeu Pix: ${c.pix}` : '');
  return (
    <Sheet title="Encerrar turno" onClose={onClose}>
      <p className="cx-muted">{c.onlineSince ? `Online desde ${time(since)} · ${durationText(Date.now() - since)}` : 'Resumo de hoje'}</p>
      <div className="cx-grid">
        <div className="cx-tile"><small>Corridas</small><b>{rep.done}</b></div>
        <div className="cx-tile"><small>Entregas</small><b>{rep.stops}</b></div>
        <div className="cx-tile"><small>Ganhos do turno</small><b className="green">{money(rep.courierPay)}</b></div>
        <div className="cx-tile"><small>Dinheiro em mãos</small><b>{money(rep.cash)}</b></div>
      </div>
      {bal && bal.balance > 0 && <p className="cx-muted small">Saldo a receber do Rap10: <b>{money(bal.balance)}</b></p>}
      {db.settings.ownerWhatsapp && (
        <a className="cx-btn outline" href={waLink(db.settings.ownerWhatsapp, summary)} target="_blank" rel="noreferrer"><Icon.chat /> Enviar resumo ao Rap10</a>
      )}
      <button className="cx-btn hot" onClick={() => { setCourierOnline(c.id, false); onClose(); }}><Icon.power /> Ficar offline</button>
      <button className="cx-link" onClick={onClose}>Continuar online</button>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Emergência

export function SosSheet({ db, c, pos, onClose }: { db: DB; c: Courier; pos: { lat: number; lng: number } | null; onClose: () => void }) {
  const where = pos ? `https://www.google.com/maps?q=${pos.lat.toFixed(6)},${pos.lng.toFixed(6)}` : 'sem GPS no momento';
  const text = `🚨 EMERGÊNCIA — ${c.name} (entregador ${db.settings.appName}) precisa de ajuda. Localização: ${where}`;
  return (
    <Sheet title="Emergência" onClose={onClose}>
      <p className="cx-muted">Em caso de acidente ou perigo, ligue primeiro para o serviço de emergência.</p>
      <div className="cx-sos">
        <a href="tel:192"><b>192</b><small>SAMU</small></a>
        <a href="tel:190"><b>190</b><small>Polícia</small></a>
        <a href="tel:193"><b>193</b><small>Bombeiros</small></a>
      </div>
      {db.settings.ownerWhatsapp && (
        <a className="cx-btn hot" href={waLink(db.settings.ownerWhatsapp, text)} target="_blank" rel="noreferrer"><Icon.pin /> Mandar minha localização ao Rap10</a>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------- Avisos e ajuda

export function NoticesSheet({ db, onClose }: { db: DB; onClose: () => void }) {
  const list = noticesFor(db.notices, 'entregador');
  return (
    <Sheet title="Avisos do Rap10" onClose={onClose}>
      {!list.length && <div className="cx-empty">Nenhum aviso agora.</div>}
      {list.map((n) => <div key={n.id} className="cx-notice"><Icon.alert /><p>{n.text}</p></div>)}
    </Sheet>
  );
}

const FAQ: [string, string][] = [
  ['Como recebo corridas?', 'Fique online. O sistema oferece cada corrida ao entregador mais perto do restaurante. Se você recusar ou o tempo acabar, ela vai para o próximo.'],
  ['Recusar prejudica?', 'Não tira você da fila. A corrida recusada só não volta para você.'],
  ['Posso pegar 2 corridas?', 'Sim, quando o restaurante e as entregas combinam (mesmo caminho). Dá para desligar em Perfil → Preferências de corrida.'],
  ['O que é a pausa?', 'Você continua online mas não recebe corridas novas pelo tempo escolhido. Bom para almoçar ou abastecer.'],
  ['O GPS precisa estar ligado?', 'É o melhor jeito de receber as corridas mais perto. Sem GPS, escolha o bairro onde você está na tela inicial.'],
  ['Cliente não atende, e agora?', 'Na entrega, toque em Problema. O Rap10 e o restaurante ficam sabendo e você pode devolver o pedido se for preciso.'],
  ['Quando recebo meu pagamento?', 'O acerto é feito pelo Rap10. Em Ganhos você vê o saldo e pode pedir o acerto pelo WhatsApp.'],
];

export function HelpSheet({ db, onClose }: { db: DB; onClose: () => void }) {
  return (
    <Sheet title="Ajuda" onClose={onClose}>
      <div className="cx-faq">
        {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </div>
      {db.settings.ownerWhatsapp && <a className="cx-btn outline" href={waLink(db.settings.ownerWhatsapp, 'Olá! Preciso de ajuda com o app de entregador.')} target="_blank" rel="noreferrer"><Icon.chat /> Falar com o Rap10</a>}
    </Sheet>
  );
}

// ---------------------------------------------------------------- Mensagens prontas

export function MessageSheet({ phone, who, options, onClose }: { phone: string; who: string; options: string[]; onClose: () => void }) {
  return (
    <Sheet title={`Mensagem para ${who}`} onClose={onClose}>
      <div className="cx-reasons">
        {options.map((t) => <a key={t} className="cx-msg" href={waLink(phone, t)} target="_blank" rel="noreferrer" onClick={onClose}>{t}<Icon.chat /></a>)}
      </div>
      <a className="cx-btn outline" href={waLink(phone)} target="_blank" rel="noreferrer"><Icon.chat /> Escrever outra mensagem</a>
      <a className="cx-btn outline" href={`tel:${phone}`}><Icon.phone /> Ligar</a>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Detalhe de uma corrida (histórico)

export function TripDetail({ db, r, onClose }: { db: DB; r: DeliveryRequest; onClose: () => void }) {
  const rest = db.restaurants.find((x) => x.id === r.restaurantId);
  const at = (s: string) => r.history.find((h) => h.status === s)?.at;
  const help = `Olá! Sobre a corrida #${r.number} (${rest?.name}, ${dateTime(r.createdAt)}): `;
  return (
    <Sheet title={`Corrida #${r.number}`} onClose={onClose}>
      <p className="cx-muted">{rest?.name} · {dateTime(r.createdAt)} · {STATUS_LABEL[r.status]}</p>
      <div className="cx-grid">
        <div className="cx-tile"><small>Você recebe</small><b className="green">{r.courierPay ? money(r.courierPay) : 'a definir'}</b></div>
        <div className="cx-tile"><small>Duração</small><b>{at('aceita') && (at('entregue') ?? at('cancelada')) ? durationText((at('entregue') ?? at('cancelada'))! - at('aceita')!) : '—'}</b></div>
      </div>
      <ol className="cx-timeline card compact">
        <li className="pick fin"><i><Icon.store /></i><div><b>{rest?.name}</b><small>{[at('aceita') && `aceita ${time(at('aceita')!)}`, r.arrivedAt && `chegou ${time(r.arrivedAt)}`, at('coletada') && `retirou ${time(at('coletada')!)}`].filter(Boolean).join(' · ')}</small></div></li>
        {r.stops.map((s) => (
          <li key={s.id} className={s.deliveredAt ? 'fin' : s.returnedAt ? 'ret' : ''}>
            <i>{s.deliveredAt ? <Icon.check /> : s.returnedAt ? <Icon.back /> : <Icon.pin />}</i>
            <div>
              <b>{s.address}</b>
              <small>
                {db.neighborhoods.find((n) => n.id === s.neighborhoodId)?.name}
                {s.orderCode && ` · ${PLATFORM_LABEL[s.platform]} #${s.orderCode}`}
                {s.deliveredAt && ` · entregue ${time(s.deliveredAt)}`}
                {s.returnedAt && ' · devolvido'}
                {s.collect !== 'nada' && ` · ${COLLECT_LABEL[s.collect]} ${money(s.collectAmount)}`}
                {s.problem && ` · ⚠️ ${PROBLEM_LABEL[s.problem.reason]}`}
                {!stopDone(s) && r.status === 'cancelada' && ' · não entregue'}
              </small>
            </div>
          </li>
        ))}
      </ol>
      {r.cancelReason && <p className="cx-obs">Cancelada: {r.cancelReason}</p>}
      {r.rating && <p className="cx-obs"><Icon.star /> {r.rating.stars}/5{r.rating.comment && ` — “${r.rating.comment}”`}</p>}
      {db.settings.ownerWhatsapp && <a className="cx-btn outline" href={waLink(db.settings.ownerWhatsapp, help)} target="_blank" rel="noreferrer"><Icon.chat /> Falar com o Rap10 sobre esta corrida</a>}
    </Sheet>
  );
}
