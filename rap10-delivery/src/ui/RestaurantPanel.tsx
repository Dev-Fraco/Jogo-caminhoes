import { useState } from 'react';
import type { DB, Order, User } from '../types';
import { PERIOD_LABEL, buildReport, isActive, money, periodRange, restaurantNextStep, type PeriodKey } from '../logic';
import { saveRestaurant, setRestaurantOpen, setStatus } from '../store';
import { Empty, Field, OrderCard, SendOrderToCustomer, Stat, Tabs, Toggle, useAlertOnNew, useTick } from './common';
import { MenuEditor } from './MenuEditor';
import { OrderBuilder } from './OrderBuilder';

type Tab = 'pedidos' | 'novo' | 'cardapio' | 'loja' | 'relatorio';

export function RestaurantPanel({ db, user }: { db: DB; user: User }) {
  useTick();
  const [tab, setTab] = useState<Tab>('pedidos');
  const r = db.restaurants.find((x) => x.id === user.restaurantId);
  const orders = db.orders.filter((o) => o.restaurantId === user.restaurantId);
  const news = orders.filter((o) => o.status === 'novo');
  useAlertOnNew(news.map((o) => o.id));
  if (!r) return <Empty>Restaurante não encontrado. Fale com o Rap10.</Empty>;

  return (
    <div>
      <div className="hero">
        <div>
          <h2>{r.name}</h2>
          <span className="muted">{r.category}</span>
        </div>
        <Toggle on={r.open} onChange={(v) => setRestaurantOpen(r.id, v)} label={r.open ? 'Aberto' : 'Fechado'} />
      </div>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          ['pedidos', 'Pedidos', news.length],
          ['novo', '+ Pedido'],
          ['cardapio', 'Cardápio'],
          ['loja', 'Loja'],
          ['relatorio', 'Relatório'],
        ]}
      />
      {tab === 'pedidos' && <RestaurantOrders db={db} orders={orders} />}
      {tab === 'novo' && (
        <>
          <p className="muted">Registre aqui os pedidos que chegaram pelo WhatsApp ou telefone.</p>
          <OrderBuilder key={db.nextOrderNumber} db={db} restaurantId={r.id} mode="staff" onDone={() => setTab('pedidos')} />
        </>
      )}
      {tab === 'cardapio' && <MenuEditor db={db} restaurantId={r.id} />}
      {tab === 'loja' && <StoreSettings db={db} restaurantId={r.id} />}
      {tab === 'relatorio' && <RestaurantReport db={db} restaurantId={r.id} />}
    </div>
  );
}

function RestaurantOrders({ db, orders }: { db: DB; orders: Order[] }) {
  const [showDone, setShowDone] = useState(false);
  const active = orders.filter(isActive);
  const groups: [string, Order[]][] = [
    ['Novos', active.filter((o) => o.status === 'novo')],
    ['Em preparo', active.filter((o) => o.status === 'aceito' || o.status === 'preparando')],
    ['Prontos (aguardando entregador)', active.filter((o) => o.status === 'pronto')],
    ['Saiu para entrega', active.filter((o) => o.status === 'em_rota')],
  ];
  const done = orders.filter((o) => !isActive(o)).slice(0, 30);

  const cancel = (o: Order) => {
    const reason = prompt('Motivo do cancelamento?');
    if (reason !== null) setStatus(o.id, 'cancelado', 'restaurante', reason);
  };

  return (
    <div>
      {!active.length && <Empty>Nenhum pedido em andamento. Os novos aparecem aqui com alerta sonoro.</Empty>}
      {groups.map(([title, list]) =>
        list.length ? (
          <section key={title}>
            <h3 className="group">{title} ({list.length})</h3>
            {list.map((o) => {
              const next = restaurantNextStep(o);
              const courier = db.couriers.find((c) => c.id === o.courierId);
              return (
                <OrderCard key={o.id} order={o} db={db} showRestaurant={false}>
                  {next && <button className="primary" onClick={() => setStatus(o.id, next.to, 'restaurante')}>{next.label}</button>}
                  {['novo', 'aceito', 'preparando'].includes(o.status) && <button className="danger" onClick={() => cancel(o)}>{o.status === 'novo' ? 'Recusar' : 'Cancelar'}</button>}
                  <SendOrderToCustomer order={o} db={db} />
                  {o.status !== 'novo' && <span className="muted small">{courier ? `Entregador: ${courier.name}` : 'Aguardando entregador'}</span>}
                </OrderCard>
              );
            })}
          </section>
        ) : null,
      )}
      <button className="ghost" onClick={() => setShowDone(!showDone)}>{showDone ? 'Esconder' : 'Ver'} finalizados</button>
      {showDone && done.map((o) => <OrderCard key={o.id} order={o} db={db} showRestaurant={false} />)}
    </div>
  );
}

function StoreSettings({ db, restaurantId }: { db: DB; restaurantId: string }) {
  const r = db.restaurants.find((x) => x.id === restaurantId)!;
  const [f, setF] = useState(r);
  const [saved, setSaved] = useState(false);
  return (
    <section className="card">
      <Field label="Telefone / WhatsApp da loja"><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label="Endereço (para o entregador buscar)"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <Field label="Tempo médio de preparo (min)"><input type="number" value={f.prepMinutes} onChange={(e) => setF({ ...f, prepMinutes: Number(e.target.value) || 0 })} /></Field>
      <p className="muted small">Comissão do Rap10: {r.commissionPct}% sobre os produtos (definida pelo Rap10).</p>
      <button className="primary" onClick={() => { saveRestaurant({ ...r, phone: f.phone, address: f.address, prepMinutes: f.prepMinutes }); setSaved(true); }}>Salvar</button>
      {saved && <span className="ok"> Salvo!</span>}
    </section>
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

function RestaurantReport({ db, restaurantId }: { db: DB; restaurantId: string }) {
  const [p, setP] = useState<PeriodKey>('hoje');
  const [from, to] = periodRange(p);
  const rep = buildReport(db, from, to, (o) => o.restaurantId === restaurantId);
  return (
    <div>
      <PeriodPicker value={p} onChange={setP} />
      <div className="stats">
        <Stat label="Pedidos entregues" value={rep.delivered} sub={`${rep.cancelled} cancelados`} />
        <Stat label="Vendas (produtos)" value={money(rep.sales)} />
        <Stat label="Comissão Rap10" value={money(rep.commission)} />
        <Stat label="Você recebe" value={money(rep.sales - rep.commission)} />
        <Stat label="Ticket médio" value={money(rep.avgTicket)} />
      </div>
    </div>
  );
}
