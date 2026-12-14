import { useState } from 'react';
import type { DB, DeliveryRequest, ProblemReason, Stop, User } from '../types';
import { PROBLEM_LABEL, activeOf, balances, buildReport, cashToCollect, collectedDest, courierRating, dateTime, fullAddress, money, noticesFor, periodRange, routeLink, stopDone, waitingRequests, type PeriodKey } from '../logic';
import { deliverStop, markArrived, reportProblem, returnStop, setCourierOnline, setStatus, takeRequest } from '../store';
import { Empty, Modal, NavButtons, NoticeBanner, RequestCard, Stars, Stat, Tabs, Toggle, WhatsButton, useAlertOnNew, useTick } from './common';
import { PeriodPicker } from './RestaurantPanel';

type Tab = 'livres' | 'minhas' | 'ganhos';

export function CourierPanel({ db, user }: { db: DB; user: User }) {
  useTick();
  const c = db.couriers.find((x) => x.id === user.courierId);
  const byOwner = db.settings.dispatchMode === 'dono';
  const free = c?.online && !byOwner ? waitingRequests(db.requests) : [];
  const mine = db.requests.filter((r) => r.courierId === c?.id && (r.status === 'aceita' || r.status === 'coletada'));
  const [tab, setTab] = useState<Tab>(mine.length ? 'minhas' : 'livres');
  const [p, setP] = useState<PeriodKey>('hoje');
  const [problem, setProblem] = useState<{ r: DeliveryRequest; s: Stop } | null>(null);
  // Som para chamada nova e para corrida que o dono mandou direto para você
  useAlertOnNew([...free.map((r) => r.id), ...mine.map((r) => `m-${r.id}`)]);
  if (!c) return <Empty>Cadastro de entregador não encontrado. Fale com o Rap10.</Empty>;

  const [from, to] = periodRange(p);
  const rep = buildReport(db, from, to, (r) => r.courierId === c.id);
  const today = buildReport(db, ...periodRange('hoje'), (r) => r.courierId === c.id);
  const max = db.settings.maxActivePerCourier;
  const full = !!max && activeOf(db, c.id) >= max;
  const bal = balances(db).couriers.find((x) => x.id === c.id);
  const rating = courierRating(db, c.id);
  const received = db.settlements.filter((x) => x.kind === 'pagamento_entregador' && x.partyId === c.id).slice(0, 10);

  return (
    <div>
      <NoticeBanner notices={noticesFor(db.notices, 'entregador')} />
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
          {c.online && byOwner && <Empty>O Rap10 distribui as corridas. Quando mandarem uma para você, ela aparece em "Minhas corridas" com aviso sonoro.</Empty>}
          {c.online && !byOwner && !free.length && <Empty>Nenhuma chamada agora. Você será avisado com som.</Empty>}
          {full && free.length > 0 && <p className="note">Você já está com {max} corrida(s). Termine uma para aceitar outra.</p>}
          {free.map((r) => (
            <RequestCard key={r.id} req={r} db={db}>
              <div className="earn-box">Você ganha {r.courierPay ? <b className="earn">{money(r.courierPay)}</b> : <b>a definir pelo Rap10</b>}</div>
              <button className="primary" disabled={full} onClick={() => { if (takeRequest(r.id, c.id)) setTab('minhas'); else alert(full ? 'Limite de corridas ao mesmo tempo atingido.' : 'Outro entregador já pegou esta corrida.'); }}>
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
            const pending = r.stops.filter((s) => !stopDone(s));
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
                      <button className="light" onClick={() => setProblem({ r, s })}>⚠️ Problema</button>
                      {s.problem && (
                        <button className="danger" onClick={() => { if (confirm('Confirmar que devolveu este pedido ao restaurante?')) returnStop(r.id, s.id); }}>↩ Devolvi ao restaurante</button>
                      )}
                    </div>
                  ) : null;
                }}
              >
                {r.status === 'aceita' && (
                  <>
                    <span className="small muted block-label">Ir até o restaurante:</span>
                    <NavButtons full={fullAddress(db, rest?.address ?? '', rest?.neighborhoodId)} />
                    {!r.arrivedAt && <button className="light" onClick={() => markArrived(r.id)}>📍 Cheguei no restaurante</button>}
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
            {bal && <Stat label="Saldo a receber do Rap10" value={money(Math.max(0, bal.balance))} sub={`ganho total ${money(bal.earned)} · já pago ${money(bal.paid)}`} />}
            <Stat label="Sua avaliação" value={rating.count ? <><Stars value={rating.avg} /> {rating.avg.toFixed(1)}</> : '—'} sub={`${rating.count} avaliação(ões)`} />
          </div>
          {received.length > 0 && (
            <section className="card">
              <h4>Pagamentos recebidos do Rap10</h4>
              {received.map((x) => (
                <div className="menu-row" key={x.id}>
                  <span>{new Date(x.at).toLocaleDateString('pt-BR')}{x.note && ` · ${x.note}`}</span>
                  <b>{money(x.amount)}</b>
                </div>
              ))}
            </section>
          )}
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
      {problem && <ProblemModal db={db} r={problem.r} s={problem.s} courierName={c.name} onClose={() => setProblem(null)} />}
    </div>
  );
}

function ProblemModal({ db, r, s, courierName, onClose }: { db: DB; r: DeliveryRequest; s: Stop; courierName: string; onClose: () => void }) {
  const [reason, setReason] = useState<ProblemReason>(s.problem?.reason ?? 'cliente_ausente');
  const [note, setNote] = useState(s.problem?.note ?? '');
  const rest = db.restaurants.find((x) => x.id === r.restaurantId);
  const msg = `Corrida #${r.number} — ${s.address}: ${PROBLEM_LABEL[reason]}${note ? ` (${note})` : ''}. ${courierName}, ${db.settings.appName}.`;
  return (
    <Modal title="Problema na entrega" onClose={onClose}>
      <p className="small muted">{s.address}</p>
      <div className="reasons">
        {(Object.keys(PROBLEM_LABEL) as ProblemReason[]).map((k) => (
          <button key={k} className={k === reason ? 'on' : ''} onClick={() => setReason(k)}>{PROBLEM_LABEL[k]}</button>
        ))}
      </div>
      <textarea rows={2} placeholder="Detalhes (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />
      <p className="muted small">O Rap10 e o restaurante veem o aviso na hora. Depois você pode tentar entregar de novo ou devolver o pedido.</p>
      <div className="actions">
        <button className="primary" onClick={() => { reportProblem(r.id, s.id, reason, note.trim()); onClose(); }}>Avisar problema</button>
        {rest?.phone && <WhatsButton phone={rest.phone} text={msg} label="Avisar restaurante" />}
        {db.settings.ownerWhatsapp && <WhatsButton phone={db.settings.ownerWhatsapp} text={msg} label="Avisar Rap10" />}
        {s.problem && <button className="ghost" onClick={() => { reportProblem(r.id, s.id, undefined); onClose(); }}>Problema resolvido</button>}
      </div>
    </Modal>
  );
}
