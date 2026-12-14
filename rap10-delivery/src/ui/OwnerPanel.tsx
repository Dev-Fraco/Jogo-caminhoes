import { useState } from 'react';
import type { CollectedDestination, Courier, CourierPayMode, DB, DeliveryRequest, Neighborhood, RequestStatus, Restaurant, Role, Settings } from '../types';
import { COLLECTED_LABEL, PAY_MODE_LABEL, STATUS_LABEL, VEHICLE_LABEL, buildReport, centsToInput, courierPayFor, formatPhone, isActive, isPercentMode, money, parseMoney, payRuleText, periodRange, requestText, requestsCsv, sumFees, type PeriodKey } from '../logic';
import { assignCourier, deleteNeighborhood, editValues, loginTaken, saveCourier, saveNeighborhood, saveRestaurant, saveSettings, setStatus, uid } from '../store';
import { Empty, Field, Modal, RequestCard, Stat, Tabs, Toggle, WhatsButton, download, useAlertOnNew, useTick } from './common';
import { RequestForm } from './RequestForm';
import { PeriodPicker } from './RestaurantPanel';

type Tab = 'painel' | 'corridas' | 'restaurantes' | 'entregadores' | 'bairros' | 'relatorios' | 'config';

/** Painel do dono do Rap10 (também aparece dentro do painel ADM). */
export function OwnerPanel({ db, role }: { db: DB; role: Role }) {
  useTick();
  const [tab, setTab] = useState<Tab>('painel');
  const active = db.requests.filter(isActive);
  useAlertOnNew(db.requests.filter((r) => r.status === 'aguardando').map((r) => r.id));
  return (
    <div>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          ['painel', 'Ao vivo', active.length],
          ['corridas', 'Corridas'],
          ['restaurantes', 'Restaurantes'],
          ['entregadores', 'Entregadores'],
          ['bairros', 'Bairros e valores'],
          ['relatorios', 'Relatórios'],
          ['config', 'Configurações'],
        ]}
      />
      {tab === 'painel' && <Live db={db} role={role} />}
      {tab === 'corridas' && <AllRequests db={db} role={role} />}
      {tab === 'restaurantes' && <Restaurants db={db} />}
      {tab === 'entregadores' && <Couriers db={db} />}
      {tab === 'bairros' && <Neighborhoods db={db} />}
      {tab === 'relatorios' && <Reports db={db} />}
      {tab === 'config' && <SettingsForm db={db} />}
    </div>
  );
}

function OwnerActions({ r, db, role }: { r: DeliveryRequest; db: DB; role: Role }) {
  const c = db.couriers.find((x) => x.id === r.courierId);
  const [editing, setEditing] = useState(false);
  return (
    <>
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
      {r.status === 'aceita' && <button className="light" onClick={() => setStatus(r.id, 'coletada', role)}>Marcar coletada</button>}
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
  return (
    <div>
      <div className="stats">
        <Stat label="Corridas hoje" value={rep.requests} sub={`${rep.done} concluídas · ${rep.cancelled} cancel.`} />
        <Stat label="Entregas feitas" value={rep.stops} />
        <Stat label="Faturado hoje" value={money(rep.fees)} />
        <Stat label="Lucro Rap10" value={money(rep.profit)} />
        <Stat label="Entregadores online" value={db.couriers.filter((c) => c.online && c.active).length} />
      </div>
      {!db.settings.acceptingRequests && <p className="note bad">Chamadas PAUSADAS (Configurações).</p>}
      <button className="primary" onClick={() => setCreating(true)}>+ Chamar entregador para um restaurante</button>
      {waiting.length > 0 && <p className="note">⚠️ {waiting.length} corrida(s) esperando entregador.</p>}
      {active.some((r) => !r.courierPay) && <p className="note">💲 Há corrida(s) sem pagamento do entregador definido: use "Alterar valores".</p>}
      {!active.length && <Empty>Nenhuma corrida em andamento.</Empty>}
      {active.map((r) => (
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

// ---------- Restaurantes ----------

function Restaurants({ db }: { db: DB }) {
  const [edit, setEdit] = useState<Restaurant | null>(null);
  const blank = (): Restaurant => ({ id: uid(), name: '', phone: '', address: '', active: true, createdAt: Date.now() });
  const today = periodRange('hoje');
  return (
    <div>
      <button className="primary" onClick={() => setEdit(blank())}>+ Cadastrar restaurante</button>
      {!db.restaurants.length && <Empty>Nenhum restaurante cadastrado.</Empty>}
      {db.restaurants.map((r) => {
        const login = db.users.find((u) => u.restaurantId === r.id);
        const rep = buildReport(db, ...today, (x) => x.restaurantId === r.id);
        return (
          <section className={`card ${r.active ? '' : 'off'}`} key={r.id}>
            <h4>{r.name} {!r.active && <span className="badge st-cancelada">Desativado</span>}</h4>
            <div className="muted small">{r.address} · {r.phone ? formatPhone(r.phone) : 'sem telefone'}</div>
            <div className="muted small">Login: {login ? login.login : '— sem acesso —'} · hoje: {rep.stops} entregas, {money(rep.fees)}</div>
            <div className="actions">
              <button className="light" onClick={() => setEdit(r)}>Editar</button>
              <WhatsButton phone={r.phone} />
            </div>
          </section>
        );
      })}
      {edit && <RestaurantForm db={db} r={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function RestaurantForm({ db, r, onClose }: { db: DB; r: Restaurant; onClose: () => void }) {
  const user = db.users.find((u) => u.restaurantId === r.id);
  const [f, setF] = useState(r);
  const [login, setLogin] = useState(user?.login ?? '');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const isNew = !db.restaurants.some((x) => x.id === r.id);
  function save() {
    if (!f.name.trim()) return setErr('Informe o nome');
    if (!f.address.trim()) return setErr('Informe o endereço de retirada');
    if (login && loginTaken(login, user?.id)) return setErr('Esse login já está em uso');
    if (login && !user && pin.length < 4) return setErr('Crie uma senha de pelo menos 4 números para o restaurante');
    saveRestaurant({ ...f, name: f.name.trim(), address: f.address.trim() }, login ? { login, pin } : undefined);
    onClose();
  }
  return (
    <Modal title={isNew ? 'Novo restaurante' : `Editar ${r.name}`} onClose={onClose}>
      <Field label="Nome"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <Field label="Telefone / WhatsApp"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label="Endereço de retirada"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <Field label="Bairro">
        <select value={f.neighborhoodId ?? ''} onChange={(e) => setF({ ...f, neighborhoodId: e.target.value || undefined })}>
          <option value="">—</option>
          {db.neighborhoods.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
        </select>
      </Field>
      <h4>Acesso do restaurante ao app</h4>
      <div className="grid2">
        <Field label="Login"><input autoCapitalize="none" value={login} onChange={(e) => setLogin(e.target.value)} placeholder="ex.: pizzariabella" /></Field>
        <Field label={user ? 'Nova senha (vazio = manter)' : 'Senha (números)'}><input inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field>
      </div>
      <Toggle on={f.active} onChange={(v) => setF({ ...f, active: v })} label={f.active ? 'Ativo no Rap10' : 'Desativado'} />
      {err && <p className="error">{err}</p>}
      <button className="primary block" onClick={save}>Salvar</button>
    </Modal>
  );
}

// ---------- Entregadores ----------

function Couriers({ db }: { db: DB }) {
  const [edit, setEdit] = useState<Courier | null>(null);
  const blank = (): Courier => ({ id: uid(), name: '', phone: '', vehicle: 'moto', plate: '', online: false, active: true, createdAt: Date.now() });
  const today = periodRange('hoje');
  return (
    <div>
      <button className="primary" onClick={() => setEdit(blank())}>+ Cadastrar entregador</button>
      {db.couriers.map((c) => {
        const rep = buildReport(db, ...today, (r) => r.courierId === c.id);
        const busy = db.requests.filter((r) => r.courierId === c.id && isActive(r)).length;
        return (
          <section className={`card ${c.active ? '' : 'off'}`} key={c.id}>
            <h4>{c.name} <span className={`badge ${c.online ? 'st-entregue' : 'st-cancelada'}`}>{c.online ? 'Online' : 'Offline'}</span></h4>
            <div className="muted small">{VEHICLE_LABEL[c.vehicle]} {c.plate} · {c.phone ? formatPhone(c.phone) : 'sem telefone'}</div>
            <div className="muted small">Hoje: {rep.stops} entregas · a pagar {money(rep.courierPay)} · em andamento: {busy}</div>
            <div className="actions">
              <button className="light" onClick={() => setEdit(c)}>Editar</button>
              <WhatsButton phone={c.phone} />
            </div>
          </section>
        );
      })}
      {edit && <CourierForm db={db} c={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function CourierForm({ db, c, onClose }: { db: DB; c: Courier; onClose: () => void }) {
  const user = db.users.find((u) => u.courierId === c.id);
  const [f, setF] = useState(c);
  const [login, setLogin] = useState(user?.login ?? '');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  function save() {
    if (!f.name.trim()) return setErr('Informe o nome');
    if (login && loginTaken(login, user?.id)) return setErr('Esse login já está em uso');
    if (login && !user && pin.length < 4) return setErr('Crie uma senha de pelo menos 4 números');
    saveCourier({ ...f, name: f.name.trim() }, login ? { login, pin } : undefined);
    onClose();
  }
  return (
    <Modal title={user ? `Editar ${c.name}` : 'Novo entregador'} onClose={onClose}>
      <div className="grid2">
        <Field label="Nome"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="WhatsApp"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      </div>
      <div className="grid2">
        <Field label="Veículo">
          <select value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value as Courier['vehicle'] })}>
            {Object.entries(VEHICLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Placa"><input value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} /></Field>
      </div>
      <h4>Acesso do entregador ao app</h4>
      <div className="grid2">
        <Field label="Login"><input autoCapitalize="none" value={login} onChange={(e) => setLogin(e.target.value)} /></Field>
        <Field label={user ? 'Nova senha (vazio = manter)' : 'Senha (números)'}><input inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field>
      </div>
      <Toggle on={f.active} onChange={(v) => setF({ ...f, active: v })} label={f.active ? 'Ativo' : 'Desativado'} />
      {err && <p className="error">{err}</p>}
      <button className="primary block" onClick={save}>Salvar</button>
    </Modal>
  );
}

// ---------- Bairros ----------

function Neighborhoods({ db }: { db: DB }) {
  const [name, setName] = useState('');
  const [fee, setFee] = useState('');
  return (
    <div>
      <p className="muted">Valor sugerido da entrega por bairro. O restaurante vê esse valor ao chamar o entregador.</p>
      <section className="card">
        {db.neighborhoods.map((n) => <NeighborhoodRow key={n.id} n={n} />)}
        <div className="row">
          <input placeholder="Novo bairro" value={name} onChange={(e) => setName(e.target.value)} />
          <input placeholder="Valor" inputMode="decimal" style={{ maxWidth: 90 }} value={fee} onChange={(e) => setFee(e.target.value)} />
          <button className="primary" onClick={() => { if (!name.trim()) return; saveNeighborhood({ id: uid(), name: name.trim(), fee: parseMoney(fee) }); setName(''); setFee(''); }}>Adicionar</button>
        </div>
      </section>
    </div>
  );
}

function NeighborhoodRow({ n }: { n: Neighborhood }) {
  const [fee, setFee] = useState(centsToInput(n.fee));
  return (
    <div className="menu-row">
      <span style={{ flex: 1 }}>{n.name}</span>
      <input inputMode="decimal" style={{ maxWidth: 90 }} value={fee} onChange={(e) => setFee(e.target.value)} onBlur={() => saveNeighborhood({ ...n, fee: parseMoney(fee) })} />
      <button className="ghost" onClick={() => { if (confirm(`Remover ${n.name}?`)) deleteNeighborhood(n.id); }}>✕</button>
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

function SettingsForm({ db }: { db: DB }) {
  const [s, setS] = useState<Settings>(db.settings);
  const [saved, setSaved] = useState(false);
  const set = (patch: Partial<Settings>) => { setS({ ...s, ...patch }); setSaved(false); };
  return (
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
      <Toggle on={s.acceptingRequests} onChange={(v) => set({ acceptingRequests: v })} label={s.acceptingRequests ? 'Recebendo chamadas' : 'Chamadas pausadas'} />
      <div><button className="primary" onClick={() => { saveSettings(s); setSaved(true); }}>Salvar</button>{saved && <span className="ok"> Salvo!</span>}</div>
    </section>
  );
}

/** Campo de dinheiro que só salva o valor ao sair do campo (deixa digitar "7,5"). */
function MoneyInput({ cents, onChange }: { cents: number; onChange: (c: number) => void }) {
  const [t, setT] = useState(centsToInput(cents));
  return <input inputMode="decimal" value={t} onChange={(e) => { setT(e.target.value); onChange(parseMoney(e.target.value)); }} />;
}
