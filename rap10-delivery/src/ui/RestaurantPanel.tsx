import { useState } from 'react';
import type { DB, DeliveryRequest, RequestStatus, Stop, User } from '../types';
import { PERIOD_LABEL, STATUS_LABEL, balances, buildReport, collectedDest, formatPhone, isActive, money, noticesFor, periodRange, requestText, time, type PeriodKey } from '../logic';
import { confirmPickup, undoPickup, markReady, rateRequest, setRestaurantLocation, setStatus } from '../store';
import { Empty, LocationPicker, Modal, NoticeBanner, RequestCard, Stars, Stat, Tabs, WhatsButton, useAlertOnNew, useTick } from './common';
import { RequestForm } from './RequestForm';

type Tab = 'chamar' | 'andamento' | 'historico' | 'loja';

export function RestaurantPanel({ db, user }: { db: DB; user: User }) {
  useTick();
  const r = db.restaurants.find((x) => x.id === user.restaurantId);
  const mine = db.requests.filter((x) => x.restaurantId === user.restaurantId);
  const active = mine.filter(isActive);
  const [tab, setTab] = useState<Tab>(active.length ? 'andamento' : 'chamar');
  const [template, setTemplate] = useState<{ stops: Stop[]; key: number } | null>(null);
  // Som quando um entregador aceita, chega ou há ocorrência
  useAlertOnNew(active.flatMap((x) => [x.courierId ? `${x.id}-c` : '', x.arrivedAt ? `${x.id}-a` : '', x.pickup?.courierAt ? `${x.id}-k` : '', ...x.stops.map((s) => (s.problem ? `${s.id}-p` : ''))]).filter(Boolean));
  if (!r) return <Empty>Restaurante não encontrado. Fale com o Rap10.</Empty>;

  const again = (stops: Stop[]) => {
    setTemplate({ stops, key: Date.now() });
    setTab('chamar');
  };

  return (
    <div>
      <NoticeBanner notices={noticesFor(db.notices, 'restaurante')} />
      <div className="hero">
        <div>
          <h2>{r.name}</h2>
          <span className="muted small">{r.address}</span>
        </div>
      </div>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[['chamar', 'Chamar entregador'], ['andamento', 'Em andamento', active.length], ['historico', 'Histórico'], ['loja', 'Minha conta']]} />
      {tab === 'chamar' && (
        <RequestForm
          key={`${db.nextNumber}-${template?.key ?? 0}`}
          db={db}
          restaurantId={r.id}
          template={template?.stops}
          onDone={() => { setTemplate(null); setTab('andamento'); }}
        />
      )}
      {tab === 'andamento' && <Active db={db} list={active} />}
      {tab === 'historico' && <History db={db} list={mine.filter((x) => !isActive(x))} restaurantId={r.id} onAgain={again} />}
      {tab === 'loja' && <Account db={db} restaurantId={r.id} />}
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
            {x.status === 'aguardando' && db.settings.dispatchMode === 'proximidade' && (
              <p className="offer-status">{x.offer ? '📡 Oferecida ao entregador mais perto, aguardando ele aceitar…' : '🔎 Procurando o entregador mais perto…'}</p>
            )}
            {x.status === 'aceita' && c && (
              x.pickup?.courierAt && !x.pickup.restaurantAt ? (
                <div className="pickup-box hot">
                  <b>🛵 {c.name} diz que pegou os pedidos.</b>
                  <span>Confirme para liberar a entrega. Sem a sua confirmação ele não pode sair.</span>
                  <div className="pickup-actions">
                    <button className="primary" onClick={() => confirmPickup(x.id, 'restaurante')}>✅ Confirmar: entreguei os pedidos</button>
                    <button className="light" onClick={() => undoPickup(x.id, 'entregador')}>Ainda não entreguei</button>
                  </div>
                </div>
              ) : x.pickup?.restaurantAt ? (
                <div className="pickup-box">
                  <b>✅ Você liberou a retirada às {time(x.pickup.restaurantAt)}.</b>
                  <span>Falta {c.name} confirmar no app dele que pegou.</span>
                  <div className="pickup-actions"><button className="light" onClick={() => undoPickup(x.id, 'restaurante')}>Desfazer</button></div>
                </div>
              ) : (
                <div className="pickup-box">
                  <span>{x.arrivedAt ? `🛵 ${c.name} chegou. Quando entregar os pedidos, confirme aqui.` : `Quando ${c.name} chegar e você entregar os pedidos, confirme aqui.`}</span>
                  <div className="pickup-actions"><button className="primary" onClick={() => confirmPickup(x.id, 'restaurante')}>✅ Entreguei os pedidos ao entregador</button></div>
                </div>
              )
            )}
            {!x.readyAt && !x.pickup && (x.status === 'aguardando' || x.status === 'aceita') && (
              <button className="primary" onClick={() => markReady(x.id)}>✅ Pedido pronto</button>
            )}
            {c && <WhatsButton phone={c.phone} text={requestText(x, db)} label={`Falar com ${c.name}`} />}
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

function History({ db, list, restaurantId, onAgain }: { db: DB; list: DeliveryRequest[]; restaurantId: string; onAgain: (stops: Stop[]) => void }) {
  const [p, setP] = useState<PeriodKey>('hoje');
  const [q, setQ] = useState('');
  const [status, setStatusF] = useState<RequestStatus | ''>('');
  const [rating, setRating] = useState<DeliveryRequest | null>(null);
  const [from, to] = periodRange(p);
  const rep = buildReport(db, from, to, (x) => x.restaurantId === restaurantId);
  const shown = list.filter(
    (x) =>
      x.createdAt >= from && x.createdAt < to &&
      (!status || x.status === status) &&
      (!q || `${x.number} ${x.stops.map((s) => `${s.address} ${s.customerName} ${s.orderCode}`).join(' ')}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <div>
      <PeriodPicker value={p} onChange={setP} />
      <div className="stats">
        <Stat label="Corridas" value={rep.done} sub={`${rep.stops} entregas · ${rep.cancelled} canceladas`} />
        <Stat label="Valor das corridas" value={money(rep.fees)} />
        <Stat label="Cobrado dos clientes" value={money(rep.collected)} sub={`entregador repassa ${collectedDest(db.settings)}`} />
        <Stat label="Tempo médio" value={`${rep.avgMinutes} min`} />
      </div>
      <div className="row wrap">
        <input placeholder="Buscar endereço, cliente, nº…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatusF(e.target.value as RequestStatus | '')}>
          <option value="">Todas</option>
          <option value="entregue">{STATUS_LABEL.entregue}</option>
          <option value="cancelada">{STATUS_LABEL.cancelada}</option>
        </select>
      </div>
      {!shown.length && <Empty>Nenhuma corrida no período.</Empty>}
      {shown.map((x) => (
        <RequestCard key={x.id} req={x} db={db} showRestaurant={false}>
          <button className="light" onClick={() => onAgain(x.stops)}>↻ Chamar de novo</button>
          {x.status === 'entregue' && x.courierId && !x.rating && <button className="light" onClick={() => setRating(x)}>★ Avaliar entregador</button>}
        </RequestCard>
      ))}
      {rating && <RateModal db={db} r={rating} onClose={() => setRating(null)} />}
    </div>
  );
}

function RateModal({ db, r, onClose }: { db: DB; r: DeliveryRequest; onClose: () => void }) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const c = db.couriers.find((x) => x.id === r.courierId);
  return (
    <Modal title={`Avaliar ${c?.name ?? 'entregador'}`} onClose={onClose}>
      <p>Como foi a corrida #{r.number}?</p>
      <Stars value={stars} onChange={setStars} />
      <textarea rows={2} placeholder="Comentário (opcional)" value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className="primary block" onClick={() => { rateRequest(r.id, stars, comment.trim()); onClose(); }}>Enviar avaliação</button>
    </Modal>
  );
}

function Account({ db, restaurantId }: { db: DB; restaurantId: string }) {
  const r = db.restaurants.find((x) => x.id === restaurantId)!;
  const n = db.neighborhoods.find((x) => x.id === r.neighborhoodId);
  const bal = balances(db).restaurants.find((x) => x.id === restaurantId);
  const recent = db.settlements.filter((x) => x.kind === 'recebimento_restaurante' && x.partyId === restaurantId).slice(0, 10);
  return (
    <div>
      {bal && (
        <div className="stats">
          <Stat label={bal.balance >= 0 ? 'Saldo a pagar ao Rap10' : 'Saldo a receber do Rap10'} value={money(Math.abs(bal.balance))} sub={`total ${money(bal.owed)} · já acertado ${money(bal.received)}`} />
        </div>
      )}
      {recent.length > 0 && (
        <section className="card">
          <h4>Acertos com o Rap10</h4>
          {recent.map((x) => (
            <div className="menu-row" key={x.id}>
              <span>{new Date(x.at).toLocaleDateString('pt-BR')}{x.note && ` · ${x.note}`}</span>
              <b>{money(x.amount)}</b>
            </div>
          ))}
        </section>
      )}
      <section className="card">
        <div className="small muted">Telefone</div>
        <p>{r.phone ? formatPhone(r.phone) : '—'}</p>
        <div className="small muted">Endereço de retirada</div>
        <p>{r.address}{n ? ` — ${n.name}` : ''}</p>
        <div className="small muted">Localização da loja</div>
        <p className="muted small">Salve estando dentro da loja: assim o Rap10 manda o entregador que estiver mais perto.</p>
        <LocationPicker value={r} onChange={(p) => setRestaurantLocation(r.id, p)} />
        <p className="muted small">Seus dados, preços e senha são definidos pelo Rap10. Para alterar, fale com o Rap10.</p>
        {db.settings.ownerWhatsapp && <WhatsButton phone={db.settings.ownerWhatsapp} label="Falar com o Rap10" />}
      </section>
    </div>
  );
}
