import { useState } from 'react';
import type { DB, User } from '../types';
import { buildReport, cashToCollect, collectedDest, dateTime, fullAddress, money, periodRange, routeLink, waitingRequests, type PeriodKey } from '../logic';
import { deliverStop, setCourierOnline, setStatus, takeRequest } from '../store';
import { Empty, NavButtons, RequestCard, Stat, Tabs, Toggle, WhatsButton, useAlertOnNew, useTick } from './common';
import { PeriodPicker } from './RestaurantPanel';

type Tab = 'livres' | 'minhas' | 'ganhos';

export function CourierPanel({ db, user }: { db: DB; user: User }) {
  useTick();
  const c = db.couriers.find((x) => x.id === user.courierId);
  const free = c?.online ? waitingRequests(db.requests) : [];
  const mine = db.requests.filter((r) => r.courierId === c?.id && (r.status === 'aceita' || r.status === 'coletada'));
  const [tab, setTab] = useState<Tab>(mine.length ? 'minhas' : 'livres');
  const [p, setP] = useState<PeriodKey>('hoje');
  useAlertOnNew(free.map((r) => r.id));
  if (!c) return <Empty>Cadastro de entregador não encontrado. Fale com o Rap10.</Empty>;

  const [from, to] = periodRange(p);
  const rep = buildReport(db, from, to, (r) => r.courierId === c.id);
  const today = buildReport(db, ...periodRange('hoje'), (r) => r.courierId === c.id);

  return (
    <div>
      <div className="hero">
        <div>
          <h2>Olá, {c.name}</h2>
          <span className="muted">Hoje: {today.stops} entregas · {money(today.courierPay)}</span>
        </div>
        <Toggle on={c.online} onChange={(v) => setCourierOnline(c.id, v)} label={c.online ? 'Online' : 'Offline'} />
      </div>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[['livres', 'Chamadas', free.length], ['minhas', 'Minhas corridas', mine.length], ['ganhos', 'Ganhos']]} />

      {tab === 'livres' && (
        <div>
          {!c.online && <Empty>Fique online para receber chamadas.</Empty>}
          {c.online && !free.length && <Empty>Nenhuma chamada agora. Você será avisado com som.</Empty>}
          {free.map((r) => (
            <RequestCard key={r.id} req={r} db={db}>
              <div className="earn-box">Você ganha {r.courierPay ? <b className="earn">{money(r.courierPay)}</b> : <b>a definir pelo Rap10</b>}</div>
              <button className="primary" onClick={() => { if (takeRequest(r.id, c.id)) setTab('minhas'); else alert('Outro entregador já pegou esta corrida.'); }}>
                Aceitar corrida
              </button>
            </RequestCard>
          ))}
        </div>
      )}

      {tab === 'minhas' && (
        <div>
          {!mine.length && <Empty>Você não tem corridas em andamento.</Empty>}
          {mine.map((r) => {
            const rest = db.restaurants.find((x) => x.id === r.restaurantId);
            const pending = r.stops.filter((s) => !s.deliveredAt);
            return (
              <RequestCard
                key={r.id}
                req={r}
                db={db}
                stopAction={(stopId) => {
                  const s = r.stops.find((x) => x.id === stopId)!;
                  return r.status === 'coletada' ? (
                    <div className="actions">
                      <NavButtons full={fullAddress(db, s.address, s.neighborhoodId)} />
                      {s.customerPhone && <WhatsButton phone={s.customerPhone} text={`Olá${s.customerName ? ` ${s.customerName}` : ''}, sou ${c.name}, entregador do ${db.settings.appName}. Estou a caminho com seu pedido!`} label="Avisar cliente" />}
                      {s.customerPhone && <a className="btn light" href={`tel:${s.customerPhone}`}>Ligar</a>}
                      <button className="primary" onClick={() => { if (confirm(`Confirmar entrega em ${s.address}?${s.collect !== 'nada' ? `\nCobrar ${money(s.collectAmount)}.` : ''}`)) deliverStop(r.id, s.id); }}>Entreguei</button>
                    </div>
                  ) : null;
                }}
              >
                {r.status === 'aceita' && (
                  <>
                    <span className="small muted block-label">Ir até o restaurante:</span>
                    <NavButtons full={fullAddress(db, rest?.address ?? '', rest?.neighborhoodId)} />
                    {rest?.phone && <WhatsButton phone={rest.phone} label="Falar c/ restaurante" />}
                    <button className="primary" onClick={() => setStatus(r.id, 'coletada', 'entregador')}>Peguei os pedidos</button>
                    <button className="ghost" onClick={() => { if (confirm('Desistir desta corrida? Ela volta para os outros entregadores.')) setStatus(r.id, 'aguardando', 'entregador', `${c.name} desistiu`); }}>Desistir</button>
                  </>
                )}
                {r.status === 'coletada' && pending.length > 1 && (
                  <a className="btn light" href={routeLink(fullAddress(db, rest?.address ?? '', rest?.neighborhoodId), pending.map((s) => fullAddress(db, s.address, s.neighborhoodId)))} target="_blank" rel="noreferrer">Rota com todas as entregas (Maps)</a>
                )}
              </RequestCard>
            );
          })}
        </div>
      )}

      {tab === 'ganhos' && (
        <div>
          <PeriodPicker value={p} onChange={setP} />
          <div className="stats">
            <Stat label="Entregas" value={rep.stops} sub={`${rep.done} corridas`} />
            <Stat label="Você recebe" value={money(rep.courierPay)} />
            <Stat label="Dinheiro em mãos" value={money(rep.cash)} sub={`cobrado de clientes, repassar ${collectedDest(db.settings)}`} />
          </div>
          <section className="card">
            {db.requests
              .filter((r) => r.courierId === c.id && r.status === 'entregue' && r.createdAt >= from && r.createdAt < to)
              .map((r) => (
                <div className="menu-row" key={r.id}>
                  <span>#{r.number} · {db.restaurants.find((x) => x.id === r.restaurantId)?.name} · {dateTime(r.createdAt)}{cashToCollect(r.stops) ? ` · 💵 ${money(cashToCollect(r.stops))}` : ''}</span>
                  <b>{r.courierPay ? money(r.courierPay) : 'a definir'}</b>
                </div>
              ))}
            {!rep.done && <Empty>Nenhuma corrida no período.</Empty>}
          </section>
        </div>
      )}
    </div>
  );
}
