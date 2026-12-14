import { useState } from 'react';
import type { DB, DeliveryRequest, User } from '../types';
import { PERIOD_LABEL, buildReport, collectedDest, isActive, money, periodRange, type PeriodKey } from '../logic';
import { saveRestaurant, setStatus } from '../store';
import { Empty, Field, RequestCard, Stat, Tabs, WhatsButton, useTick } from './common';
import { RequestForm } from './RequestForm';

type Tab = 'chamar' | 'andamento' | 'historico' | 'loja';

export function RestaurantPanel({ db, user }: { db: DB; user: User }) {
  useTick();
  const r = db.restaurants.find((x) => x.id === user.restaurantId);
  const mine = db.requests.filter((x) => x.restaurantId === user.restaurantId);
  const active = mine.filter(isActive);
  const [tab, setTab] = useState<Tab>(active.length ? 'andamento' : 'chamar');
  if (!r) return <Empty>Restaurante não encontrado. Fale com o Rap10.</Empty>;

  return (
    <div>
      <div className="hero">
        <div>
          <h2>{r.name}</h2>
          <span className="muted small">{r.address}</span>
        </div>
      </div>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[['chamar', 'Chamar entregador'], ['andamento', 'Em andamento', active.length], ['historico', 'Histórico'], ['loja', 'Meus dados']]} />
      {tab === 'chamar' && <RequestForm key={db.nextNumber} db={db} restaurantId={r.id} onDone={() => setTab('andamento')} />}
      {tab === 'andamento' && <Active db={db} list={active} />}
      {tab === 'historico' && <History db={db} list={mine.filter((x) => !isActive(x))} restaurantId={r.id} />}
      {tab === 'loja' && <StoreSettings db={db} restaurantId={r.id} />}
    </div>
  );
}

function Active({ db, list }: { db: DB; list: DeliveryRequest[] }) {
  if (!list.length) return <Empty>Nenhuma corrida em andamento.</Empty>;
  return (
    <div>
      {list.map((x) => {
        const c = db.couriers.find((y) => y.id === x.courierId);
        return (
          <RequestCard key={x.id} req={x} db={db} showRestaurant={false}>
            {c && <WhatsButton phone={c.phone} label={`Falar com ${c.name}`} />}
            {(x.status === 'aguardando' || x.status === 'aceita') && (
              <button className="danger" onClick={() => { const m = prompt('Motivo do cancelamento?'); if (m !== null) setStatus(x.id, 'cancelada', 'restaurante', m); }}>Cancelar</button>
            )}
          </RequestCard>
        );
      })}
    </div>
  );
}

export function PeriodPicker({ value, onChange }: { value: PeriodKey; onChange: (p: PeriodKey) => void }) {
  return (
    <div className="chips">
      {(Object.keys(PERIOD_LABEL) as PeriodKey[]).map((p) => (
        <button key={p} className={p === value ? 'on' : ''} onClick={() => onChange(p)}>{PERIOD_LABEL[p]}</button>
      ))}
    </div>
  );
}

function History({ db, list, restaurantId }: { db: DB; list: DeliveryRequest[]; restaurantId: string }) {
  const [p, setP] = useState<PeriodKey>('hoje');
  const [from, to] = periodRange(p);
  const rep = buildReport(db, from, to, (x) => x.restaurantId === restaurantId);
  return (
    <div>
      <PeriodPicker value={p} onChange={setP} />
      <div className="stats">
        <Stat label="Corridas" value={rep.done} sub={`${rep.stops} entregas · ${rep.cancelled} canceladas`} />
        <Stat label="Valor das corridas" value={money(rep.fees)} />
        <Stat label="Cobrado dos clientes" value={money(rep.collected)} sub={`entregador repassa ${collectedDest(db.settings)}`} />
        {db.settings.collectedGoesTo === 'rap10' && (
          <Stat label={rep.fees >= rep.collected ? 'Saldo a pagar ao Rap10' : 'Saldo a receber do Rap10'} value={money(Math.abs(rep.fees - rep.collected))} />
        )}
        <Stat label="Tempo médio" value={`${rep.avgMinutes} min`} />
      </div>
      {list.filter((x) => x.createdAt >= from && x.createdAt < to).map((x) => <RequestCard key={x.id} req={x} db={db} showRestaurant={false} />)}
    </div>
  );
}

function StoreSettings({ db, restaurantId }: { db: DB; restaurantId: string }) {
  const r = db.restaurants.find((x) => x.id === restaurantId)!;
  const [f, setF] = useState(r);
  const [saved, setSaved] = useState(false);
  return (
    <section className="card">
      <Field label="Telefone / WhatsApp"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label="Endereço de retirada (onde o entregador busca)"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <button className="primary" onClick={() => { saveRestaurant({ ...r, phone: f.phone, address: f.address }); setSaved(true); }}>Salvar</button>
      {saved && <span className="ok"> Salvo!</span>}
    </section>
  );
}
