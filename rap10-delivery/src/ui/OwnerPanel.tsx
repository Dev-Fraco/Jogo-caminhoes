import { useState } from 'react';
import type { CollectedDestination, CourierPayMode, DB, DeliveryRequest, RequestStatus, Role, Settings } from '../types';
import { COLLECTED_LABEL, PAY_MODE_LABEL, PROBLEM_LABEL, STATUS_LABEL, activeOf, buildReport, hasProblem, centsToInput, courierPayFor, isActive, isPercentMode, money, parseMoney, payRuleText, periodRange, requestText, requestsCsv, sumFees, time, type PeriodKey } from '../logic';
import { assignCourier, changeOwnPin, editValues, resetOffers, saveSettings, setStatus } from '../store';
import { isPaused, rankCouriers } from '../dispatch';
import { Empty, Field, Modal, RequestCard, Stat, Tabs, Toggle, WhatsButton, download, useAlertOnNew, useTick } from './common';
import { RequestForm } from './RequestForm';
import { Couriers, PriceTable, Restaurants } from './Registry';
import { Finance, Notices } from './Finance';
import { PeriodPicker } from './RestaurantPanel';

type Tab = 'painel' | 'corridas' | 'restaurantes' | 'entregadores' | 'bairros' | 'financeiro' | 'relatorios' | 'avisos' | 'config';

/** Painel do dono do Rap10 (também aparece dentro do painel ADM). */
export function OwnerPanel({ db, role, userId }: { db: DB; role: Role; userId: string }) {
  useTick();
  const [tab, setTab] = useState<Tab>('painel');
  const active = db.requests.filter(isActive);
  // Som para corrida nova esperando entregador e para ocorrência nova
  useAlertOnNew([...db.requests.filter((r) => r.status === 'aguardando').map((r) => r.id), ...active.flatMap((r) => r.stops.filter((s) => s.problem).map((s) => `p-${s.id}`))]);
  const problems = active.filter(hasProblem).length;
  return (
    <div>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          ['painel', problems ? '⚠️ Ao vivo' : 'Ao vivo', active.length],
          ['corridas', 'Corridas'],
          ['restaurantes', 'Restaurantes'],
          ['entregadores', 'Entregadores'],
          ['bairros', 'Bairros e preços'],
          ['financeiro', 'Financeiro'],
          ['relatorios', 'Relatórios'],
          ['avisos', 'Avisos', db.notices.filter((n) => n.active).length],
          ['config', 'Configurações'],
        ]}
      />
      {tab === 'painel' && <Live db={db} role={role} />}
      {tab === 'corridas' && <AllRequests db={db} role={role} />}
      {tab === 'restaurantes' && <Restaurants db={db} />}
      {tab === 'entregadores' && <Couriers db={db} />}
      {tab === 'bairros' && <PriceTable db={db} />}
      {tab === 'financeiro' && <Finance db={db} />}
      {tab === 'relatorios' && <Reports db={db} />}
      {tab === 'avisos' && <Notices db={db} />}
      {tab === 'config' && <SettingsForm db={db} userId={userId} />}
    </div>
  );
}

/** Onde está a corrida na distribuição automática: oferecida a quem, quem recusou. */
function OfferStatus({ r, db }: { r: DeliveryRequest; db: DB }) {
  if (r.status !== 'aguardando' || db.settings.dispatchMode !== 'proximidade') return null;
  const name = (id: string) => db.couriers.find((c) => c.id === id)?.name ?? '?';
  const left = r.offer ? Math.max(0, Math.ceil((r.offer.at + db.settings.offerSeconds * 1000 - Date.now()) / 1000)) : 0;
  const declines = r.declines ?? [];
  const none = !r.offer && !rankCouriers(db, r).length;
  return (
    <div className="offer-status">
      {r.offer ? (
        <span>📡 Oferecida a <b>{name(r.offer.courierId)}</b>{r.offer.distance && ` (${r.offer.distance})`} · {left}s para responder</span>
      ) : none ? (
        <span className="error">🚫 {declines.length ? 'Todos os entregadores disponíveis recusaram.' : 'Nenhum entregador online disponível.'} Escolha um abaixo{declines.length ? ' ou ofereça de novo' : ''}.</span>
      ) : (
        <span>Procurando o entregador mais perto…</span>
      )}
      {declines.length > 0 && (
        <small className="muted">
          {' '}Recusaram: {declines.map((d) => `${name(d.courierId)} (${d.reason === 'tempo' ? 'não respondeu' : d.reason})`).join(', ')}
          {none && <button className="light" onClick={() => resetOffers(r.id)}>Oferecer de novo</button>}
        </small>
      )}
    </div>
  );
}

function OwnerActions({ r, db, role }: { r: DeliveryRequest; db: DB; role: Role }) {
  const c = db.couriers.find((x) => x.id === r.courierId);
  const [editing, setEditing] = useState(false);
  return (
    <>
      <OfferStatus r={r} db={db} />
      {r.status !== 'cancelada' && (
        <button className="light" onClick={() => setEditing(true)}>
          Alterar valores{!r.courierPay && <span className="dot">!</span>}
        </button>
      )}
      {editing && <ValuesEditor r={r} db={db} role={role} onClose={() => setEditing(false)} />}
      {isActive(r) && (
        <select value={r.courierId ?? ''} onChange={(e) => assignCourier(r.id, e.target.value || undefined)}>
          <option value="">Sem entregador</option>
          {db.couriers.filter((x) => x.active).map((x) => (
            <option key={x.id} value={x.id}>{x.name}{x.online ? ' (online)' : ''}</option>
          ))}
        </select>
      )}
      {r.status === 'aceita' && <button className="light" onClick={() => setStatus(r.id, 'coletada', role)} title="Libera a retirada sem esperar a confirmação do restaurante">Liberar retirada (Rap10)</button>}
      {r.status === 'coletada' && <button className="light" onClick={() => setStatus(r.id, 'entregue', role)}>Marcar entregue</button>}
      {isActive(r) && <button className="danger" onClick={() => { const m = prompt('Motivo do cancelamento?'); if (m !== null) setStatus(r.id, 'cancelada', role, m); }}>Cancelar</button>}
      {c && <WhatsButton phone={c.phone} text={requestText(r, db)} label={`Enviar a ${c.name}`} />}
    </>
  );
}

/** Dono/ADM: muda o valor de cada entrega e o pagamento do entregador de uma corrida. */
function ValuesEditor({ r, db, role, onClose }: { r: DeliveryRequest; db: DB; role: Role; onClose: () => void }) {
  const [fees, setFees] = useState<Record<string, string>>(Object.fromEntries(r.stops.map((s) => [s.id, centsToInput(s.fee)])));
  const [pay, setPay] = useState(centsToInput(r.courierPay));
  const stops = r.stops.map((s) => ({ ...s, fee: parseMoney(fees[s.id] ?? '') }));
  const total = sumFees(stops);
  return (
    <Modal title={`Valores da corrida #${r.number}`} onClose={onClose}>
      {r.stops.map((s, i) => (
        <Field key={s.id} label={`Entrega ${i + 1}: ${s.address}`}>
          <input inputMode="decimal" value={fees[s.id]} onChange={(e) => setFees({ ...fees, [s.id]: e.target.value })} />
        </Field>
      ))}
      <p>Valor da corrida: <b>{money(total)}</b></p>
      <Field label="Pagamento do entregador (R$)" hint={`Regra atual: ${payRuleText(db.settings)}`}>
        <div className="row">
          <input inputMode="decimal" value={pay} onChange={(e) => setPay(e.target.value)} />
          {db.settings.courierPayMode !== 'manual' && <button className="light" onClick={() => setPay(centsToInput(courierPayFor(stops, db.settings)))}>Usar a regra</button>}
        </div>
      </Field>
      <p className="muted small">Fica para o Rap10: {money(total - parseMoney(pay))}</p>
      <button className="primary block" onClick={() => { editValues(r.id, role, Object.fromEntries(stops.map((s) => [s.id, s.fee])), parseMoney(pay)); onClose(); }}>Salvar valores</button>
    </Modal>
  );
}

function Live({ db, role }: { db: DB; role: Role }) {
  const [creating, setCreating] = useState(false);
  const rep = buildReport(db, ...periodRange('hoje'));
  const active = db.requests.filter(isActive);
  const waiting = active.filter((r) => r.status === 'aguardando');
  const late = waiting.filter((r) => Date.now() - r.createdAt >= db.settings.lateMinutes * 60000);
  const withProblem = active.filter(hasProblem);
  const [filter, setFilter] = useState<'todas' | 'aguardando' | 'problema'>('todas');
  const online = db.couriers.filter((c) => c.online && c.active);
  const shown = filter === 'aguardando' ? waiting : filter === 'problema' ? withProblem : active;
  return (
    <div>
      <div className="stats">
        <Stat label="Corridas hoje" value={rep.requests} sub={`${rep.done} concluídas · ${rep.cancelled} cancel.`} />
        <Stat label="Entregas feitas" value={rep.stops} />
        <Stat label="Faturado hoje" value={money(rep.fees)} />
        <Stat label="Lucro Rap10" value={money(rep.profit)} />
        <Stat label="Entregadores online" value={db.couriers.filter((c) => c.online && c.active).length} />
      </div>
      <div className="row wrap">
        <button className="primary" onClick={() => setCreating(true)}>+ Chamar entregador para um restaurante</button>
        <Toggle on={db.settings.acceptingRequests} onChange={(v) => saveSettings({ ...db.settings, acceptingRequests: v })} label={db.settings.acceptingRequests ? 'Recebendo chamadas' : 'Chamadas pausadas'} />
      </div>
      {withProblem.map((r) => r.stops.filter((s) => s.problem).map((s) => (
        <p className="note bad" key={s.id}>⚠️ #{r.number} {db.couriers.find((c) => c.id === r.courierId)?.name}: {PROBLEM_LABEL[s.problem!.reason]} — {s.address}{s.problem!.note && ` (${s.problem!.note})`}</p>
      )))}
      {waiting.length > 0 && <p className="note">⏳ {waiting.length} corrida(s) esperando entregador{late.length ? `, ${late.length} há mais de ${db.settings.lateMinutes} min` : ''}.{db.settings.dispatchMode === 'dono' && ' Escolha quem leva.'}</p>}
      {online.length > 0 && (
        <div className="chips">
          {online.map((c) => {
            const fresh = c.locAt && Date.now() - c.locAt < 15 * 60000;
            const nb = db.neighborhoods.find((n) => n.id === c.lastNeighborhoodId)?.name;
            return <span key={c.id} className="chip">{isPaused(c) ? `⏸️ ${c.name} · pausa até ${time(c.pauseUntil!)}` : `🟢 ${c.name} · ${activeOf(db, c.id)} corrida(s)`}{fresh ? ' · 📍 GPS' : nb ? ` · ${nb}` : ''}</span>;
          })}
        </div>
      )}
      <div className="chips">
        {([['todas', `Todas (${active.length})`], ['aguardando', `Sem entregador (${waiting.length})`], ['problema', `Com problema (${withProblem.length})`]] as const).map(([k, l]) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      {active.some((r) => !r.courierPay) && <p className="note">💲 Há corrida(s) sem pagamento do entregador definido: use "Alterar valores".</p>}
      {!shown.length && <Empty>Nenhuma corrida aqui.</Empty>}
      {shown.map((r) => (
        <RequestCard key={r.id} req={r} db={db}>
          <OwnerActions r={r} db={db} role={role} />
        </RequestCard>
      ))}
      {creating && (
        <Modal title="Chamar entregador" onClose={() => setCreating(false)}>
          <RequestForm db={db} staff onDone={() => setCreating(false)} />
        </Modal>
      )}
    </div>
  );
}

function AllRequests({ db, role }: { db: DB; role: Role }) {
  const [status, setStatusF] = useState<RequestStatus | ''>('');
  const [rest, setRest] = useState('');
  const [courier, setCourier] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(50);
  const list = db.requests.filter(
    (r) =>
      (!status || r.status === status) &&
      (!rest || r.restaurantId === rest) &&
      (!courier || r.courierId === courier) &&
      (!q || `${r.number} ${r.stops.map((s) => `${s.address} ${s.customerName} ${s.orderCode}`).join(' ')}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <div>
      <div className="row wrap">
        <input placeholder="Buscar nº, endereço, cliente…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatusF(e.target.value as RequestStatus | '')}>
          <option value="">Todos os status</option>
          {(Object.keys(STATUS_LABEL) as RequestStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <select value={rest} onChange={(e) => setRest(e.target.value)}>
          <option value="">Todos os restaurantes</option>
          {db.restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select value={courier} onChange={(e) => setCourier(e.target.value)}>
          <option value="">Todos os entregadores</option>
          {db.couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <button className="light" onClick={() => download(`corridas-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + requestsCsv(db, list), 'text/csv')}>Exportar planilha</button>
      </div>
      <p className="muted small">{list.length} corrida(s)</p>
      {!list.length && <Empty>Nenhuma corrida encontrada.</Empty>}
      {list.slice(0, limit).map((r) => (
        <RequestCard key={r.id} req={r} db={db}>
          <OwnerActions r={r} db={db} role={role} />
        </RequestCard>
      ))}
      {list.length > limit && <button className="ghost" onClick={() => setLimit(limit + 50)}>Mostrar mais</button>}
    </div>
  );
}

// ---------- Relatórios ----------

function Reports({ db }: { db: DB }) {
  const [p, setP] = useState<PeriodKey>('hoje');
  const [from, to] = periodRange(p);
  const rep = buildReport(db, from, to);
  const viaRap10 = db.settings.collectedGoesTo === 'rap10';
  const undefinedPay = db.requests.filter((r) => r.status === 'entregue' && !r.courierPay && r.createdAt >= from && r.createdAt < to).length;
  return (
    <div>
      <PeriodPicker value={p} onChange={setP} />
      {undefinedPay > 0 && <p className="note">💲 {undefinedPay} corrida(s) concluída(s) sem pagamento do entregador definido. O "A pagar" e o lucro ainda não estão completos.</p>}
      <div className="stats">
        <Stat label="Corridas" value={rep.requests} sub={`${rep.done} concluídas · ${rep.cancelled} canceladas`} />
        <Stat label="Entregas feitas" value={rep.stops} />
        <Stat label="A receber dos restaurantes" value={money(rep.fees)} />
        <Stat label="A pagar aos entregadores" value={money(rep.courierPay)} />
        <Stat label="Lucro Rap10" value={money(rep.profit)} />
        <Stat label="Tempo médio" value={`${rep.avgMinutes} min`} sub="da chamada até a entrega" />
      </div>
      <h3 className="group">Acerto com restaurantes</h3>
      <table>
        <thead><tr><th>Restaurante</th><th>Entregas</th><th>Valor corridas</th><th>Cobrado de clientes</th>{viaRap10 && <th>Saldo</th>}</tr></thead>
        <tbody>
          {rep.byRestaurant.map((r) => (
            <tr key={r.id}>
              <td>{r.name}</td><td>{r.stops}</td><td><b>{money(r.fees)}</b></td><td>{money(r.collected)}</td>
              {viaRap10 && <td><b className={r.balance < 0 ? 'error' : ''}>{r.balance >= 0 ? `deve ${money(r.balance)}` : `receber ${money(-r.balance)}`}</b></td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">Valores cobrados dos clientes: {COLLECTED_LABEL[db.settings.collectedGoesTo].toLowerCase()}.</p>
      {!rep.byRestaurant.length && <Empty>Sem corridas no período.</Empty>}
      <h3 className="group">Acerto com entregadores</h3>
      <table>
        <thead><tr><th>Entregador</th><th>Entregas</th><th>Dinheiro em mãos</th><th>A pagar</th></tr></thead>
        <tbody>
          {rep.byCourier.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.stops}</td><td>{money(c.cash)}</td><td><b>{money(c.pay)}</b></td></tr>)}
        </tbody>
      </table>
      {!rep.byCourier.length && <Empty>Sem entregas no período.</Empty>}
      <button className="light" onClick={() => download(`relatorio-${p}.csv`, '﻿' + requestsCsv(db, db.requests.filter((r) => r.createdAt >= from && r.createdAt < to)), 'text/csv')}>
        Exportar corridas do período (planilha)
      </button>
    </div>
  );
}

// ---------- Configurações ----------

function SettingsForm({ db, userId }: { db: DB; userId: string }) {
  const [s, setS] = useState<Settings>(db.settings);
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<Settings>) => { setS({ ...s, ...patch }); setSaved(false); };
  return (
    <>
    <section className="card">
      <Field label="Nome do app"><input value={s.appName} onChange={(e) => set({ appName: e.target.value })} /></Field>
      <Field label="Cidade (usada no mapa)"><input value={s.city} onChange={(e) => set({ city: e.target.value })} /></Field>
      <Field label="WhatsApp do Rap10"><input inputMode="tel" value={s.ownerWhatsapp} onChange={(e) => set({ ownerWhatsapp: e.target.value })} /></Field>
      <h4>Pagamento do entregador</h4>
      <Field label="Forma de pagamento" hint="Vale para as próximas corridas. Em qualquer corrida dá para ajustar em &quot;Alterar valores&quot;.">
        <select value={s.courierPayMode} onChange={(e) => set({ courierPayMode: e.target.value as CourierPayMode, courierPayValue: 0 })}>
          {(Object.keys(PAY_MODE_LABEL) as CourierPayMode[]).map((m) => <option key={m} value={m}>{PAY_MODE_LABEL[m]}</option>)}
        </select>
      </Field>
      {s.courierPayMode !== 'manual' && (
        <Field label={isPercentMode(s.courierPayMode) ? 'Porcentagem (%)' : s.courierPayMode === 'menos_taxa' ? 'Taxa do Rap10 por entrega (R$)' : 'Valor (R$)'}>
          {isPercentMode(s.courierPayMode) ? (
            <input type="number" value={s.courierPayValue} onChange={(e) => set({ courierPayValue: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
          ) : (
            <MoneyInput key={s.courierPayMode} cents={s.courierPayValue} onChange={(v) => set({ courierPayValue: v })} />
          )}
        </Field>
      )}
      <p className="muted small">Regra: o entregador recebe {payRuleText(s)}.</p>
      <h4>Valores cobrados dos clientes</h4>
      <Field label="Quando o entregador cobra do cliente (dinheiro, maquininha, Pix), o valor vai para:">
        <select value={s.collectedGoesTo} onChange={(e) => set({ collectedGoesTo: e.target.value as CollectedDestination })}>
          {(Object.keys(COLLECTED_LABEL) as CollectedDestination[]).map((c) => <option key={c} value={c}>{COLLECTED_LABEL[c]}</option>)}
        </select>
      </Field>
      <h4>Distribuição das corridas</h4>
      <Field label="Quem escolhe o entregador?">
        <select value={s.dispatchMode} onChange={(e) => set({ dispatchMode: e.target.value as Settings['dispatchMode'] })}>
          <option value="proximidade">Automático: o mais perto do restaurante; se recusar, vai para o próximo</option>
          <option value="todos">Todos os entregadores online veem a chamada; o primeiro que aceitar leva</option>
          <option value="dono">Só o Rap10 escolhe quem leva cada corrida</option>
        </select>
      </Field>
      {s.dispatchMode === 'proximidade' && (
        <p className="muted small">
          "Perto" usa o GPS do celular do entregador e a localização da loja (cadastre em Restaurantes). Sem GPS, usa o bairro
          onde o entregador está (o último em que entregou ou o que ele escolheu no app).
        </p>
      )}
      <div className="grid2">
        {s.dispatchMode === 'proximidade' && (
          <Field label="Segundos para o entregador aceitar">
            <input type="number" min={10} value={s.offerSeconds} onChange={(e) => set({ offerSeconds: Math.max(10, Number(e.target.value) || 45) })} />
          </Field>
        )}
        <Field label="Corridas ao mesmo tempo por entregador" hint="0 = sem limite">
          <input type="number" min={0} value={s.maxActivePerCourier} onChange={(e) => set({ maxActivePerCourier: Math.max(0, Number(e.target.value) || 0) })} />
        </Field>
        <Field label="Alerta de atraso (minutos sem entregador)">
          <input type="number" min={1} value={s.lateMinutes} onChange={(e) => set({ lateMinutes: Math.max(1, Number(e.target.value) || 1) })} />
        </Field>
      </div>
      <Toggle on={s.comboEnabled} onChange={(v) => set({ comboEnabled: v })} label="Segunda corrida só se combinar" />
      {s.comboEnabled && (
        <>
          <p className="muted small">
            Quem já tem uma corrida só recebe outra se ainda não saiu do restaurante, a retirada é no mesmo restaurante (ou perto)
            e as entregas vão para os mesmos bairros ou bairros vizinhos (marque os vizinhos em "Bairros e preços").
          </p>
          <Field label="Distância máxima entre os dois restaurantes (km)" hint="Vale quando os dois têm localização; sem localização, precisam ser do mesmo bairro ou vizinhos.">
            <input type="number" step="0.1" min={0} value={s.comboKm} onChange={(e) => set({ comboKm: Math.max(0, Number(e.target.value) || 0) })} />
          </Field>
        </>
      )}
      {!s.comboEnabled && <p className="muted small">Desligado: o entregador só recebe outra corrida depois de terminar a que está levando.</p>}
      <h4>Funcionamento</h4>
      <Toggle on={s.acceptingRequests} onChange={(v) => set({ acceptingRequests: v })} label={s.acceptingRequests ? 'Recebendo chamadas' : 'Chamadas pausadas'} />
      <Field label="Mensagem para os restaurantes quando as chamadas estiverem pausadas">
        <input value={s.closedMessage} onChange={(e) => set({ closedMessage: e.target.value })} />
      </Field>
      <div><button className="primary" onClick={() => { saveSettings(s); setSaved(true); }}>Salvar</button>{saved && <span className="ok"> Salvo!</span>}</div>
    </section>
    <OwnPassword userId={userId} />
    </>
  );
}

function OwnPassword({ userId }: { userId: string }) {
  const [oldPin, setOld] = useState('');
  const [newPin, setNew] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <section className="card">
      <h4>Minha senha</h4>
      <div className="grid2">
        <Field label="Senha atual"><input type="password" inputMode="numeric" value={oldPin} onChange={(e) => setOld(e.target.value)} /></Field>
        <Field label="Nova senha"><input type="password" inputMode="numeric" value={newPin} onChange={(e) => setNew(e.target.value.replace(/\D/g, ''))} /></Field>
      </div>
      <button className="light" onClick={() => { const err = changeOwnPin(userId, oldPin, newPin); setMsg(err ?? 'Senha trocada!'); if (!err) { setOld(''); setNew(''); } }}>Trocar senha</button>
      {msg && <span className={msg === 'Senha trocada!' ? 'ok' : 'error'}> {msg}</span>}
    </section>
  );
}

/** Campo de dinheiro que só salva o valor ao sair do campo (deixa digitar "7,5"). */
function MoneyInput({ cents, onChange }: { cents: number; onChange: (c: number) => void }) {
  const [t, setT] = useState(centsToInput(cents));
  return <input inputMode="decimal" value={t} onChange={(e) => { setT(e.target.value); onChange(parseMoney(e.target.value)); }} />;
}
