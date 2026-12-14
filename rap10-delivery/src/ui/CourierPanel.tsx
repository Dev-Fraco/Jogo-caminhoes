import { useState } from 'react';
import type { DB, User } from '../types';
import { availableForCourier, buildReport, money, periodRange, type PeriodKey, dateTime } from '../logic';
import { setCourierOnline, setStatus, takeDelivery } from '../store';
import { Empty, MapsButton, OrderCard, Stat, Tabs, Toggle, WhatsButton, useAlertOnNew, useTick } from './common';
import { PeriodPicker } from './RestaurantPanel';

type Tab = 'livres' | 'minhas' | 'ganhos';

export function CourierPanel({ db, user }: { db: DB; user: User }) {
  useTick();
  const c = db.couriers.find((x) => x.id === user.courierId);
  const [tab, setTab] = useState<Tab>('livres');
  const free = c?.online ? availableForCourier(db.orders) : [];
  const mine = db.orders.filter((o) => o.courierId === c?.id && ['aceito', 'preparando', 'pronto', 'em_rota'].includes(o.status));
  useAlertOnNew(free.map((o) => o.id));
  const [p, setP] = useState<PeriodKey>('hoje');
  if (!c) return <Empty>Cadastro de entregador não encontrado. Fale com o Rap10.</Empty>;

  const [from, to] = periodRange(p);
  const rep = buildReport(db, from, to, (o) => o.courierId === c.id);
  const today = buildReport(db, ...periodRange('hoje'), (o) => o.courierId === c.id);
  const city = db.settings.city;

  return (
    <div>
      <div className="hero">
        <div>
          <h2>Olá, {c.name}</h2>
          <span className="muted">Hoje: {today.delivered} entregas · {money(today.courierPay)}</span>
        </div>
        <Toggle on={c.online} onChange={(v) => setCourierOnline(c.id, v)} label={c.online ? 'Online' : 'Offline'} />
      </div>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[['livres', 'Disponíveis', free.length], ['minhas', 'Minhas entregas', mine.length], ['ganhos', 'Ganhos']]} />

      {tab === 'livres' && (
        <div>
          {!c.online && <Empty>Fique online para ver e aceitar entregas.</Empty>}
          {c.online && !free.length && <Empty>Nenhuma entrega disponível agora. Você será avisado com som.</Empty>}
          {free.map((o) => {
            const r = db.restaurants.find((x) => x.id === o.restaurantId);
            const n = db.neighborhoods.find((x) => x.id === o.neighborhoodId);
            return (
              <article className="order" key={o.id}>
                <header>
                  <div>
                    <b>#{o.number}</b> · {r?.name}
                    <div className="muted small">Retirar: {r?.address}</div>
                    <div className="muted small">Entregar em: {n?.name ?? o.address}</div>
                  </div>
                  <div className="right">
                    <small className="muted">Você ganha</small>
                    <b className="earn">{money(o.courierPay)}</b>
                  </div>
                </header>
                <div className="actions">
                  <button className="primary" onClick={() => { if (takeDelivery(o.id, c.id)) setTab('minhas'); else alert('Outro entregador já pegou esta entrega.'); }}>
                    Aceitar entrega
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {tab === 'minhas' && (
        <div>
          {!mine.length && <Empty>Você não tem entregas em andamento.</Empty>}
          {mine.map((o) => {
            const r = db.restaurants.find((x) => x.id === o.restaurantId);
            return (
              <OrderCard key={o.id} order={o} db={db}>
                {o.status !== 'em_rota' && (
                  <>
                    <MapsButton address={r?.address ?? ''} city={city} label="Mapa do restaurante" />
                    {o.status === 'pronto' ? (
                      <button className="primary" onClick={() => setStatus(o.id, 'em_rota', 'entregador')}>Peguei o pedido</button>
                    ) : (
                      <span className="muted small">Aguardando o restaurante terminar…</span>
                    )}
                  </>
                )}
                {o.status === 'em_rota' && (
                  <>
                    <MapsButton address={o.address} city={city} label="Mapa do cliente" />
                    <WhatsButton phone={o.customerPhone} text={`Olá ${o.customerName}, sou ${c.name}, entregador do ${db.settings.appName}. Estou a caminho com seu pedido #${o.number}!`} label="Avisar cliente" />
                    {o.customerPhone && <a className="btn light" href={`tel:${o.customerPhone}`}>Ligar</a>}
                    <button className="primary" onClick={() => { if (confirm(`Confirmar entrega do pedido #${o.number}?${o.payment === 'dinheiro' ? `\nReceber ${money(o.total)} em dinheiro.` : ''}`)) setStatus(o.id, 'entregue', 'entregador'); }}>
                      Entreguei
                    </button>
                  </>
                )}
              </OrderCard>
            );
          })}
        </div>
      )}

      {tab === 'ganhos' && (
        <div>
          <PeriodPicker value={p} onChange={setP} />
          <div className="stats">
            <Stat label="Entregas" value={rep.delivered} />
            <Stat label="Você recebe" value={money(rep.courierPay)} />
            <Stat label="Dinheiro em mãos" value={money(db.orders.filter((o) => o.courierId === c.id && o.status === 'entregue' && o.payment === 'dinheiro' && o.createdAt >= from && o.createdAt < to).reduce((s, o) => s + o.total, 0))} sub="pago em dinheiro pelos clientes" />
          </div>
          <section className="card">
            {db.orders
              .filter((o) => o.courierId === c.id && o.status === 'entregue' && o.createdAt >= from && o.createdAt < to)
              .map((o) => (
                <div className="menu-row" key={o.id}>
                  <span>#{o.number} · {dateTime(o.createdAt)}</span>
                  <b>{money(o.courierPay)}</b>
                </div>
              ))}
          </section>
        </div>
      )}
    </div>
  );
}
