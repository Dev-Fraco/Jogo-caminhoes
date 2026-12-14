import { useState } from 'react';
import type { Courier, DB, Neighborhood, Order, OrderStatus, Restaurant, Role, Settings } from '../types';
import { STATUS_LABEL, VEHICLE_LABEL, buildReport, centsToInput, formatPhone, isActive, money, ordersCsv, parseMoney, periodRange, type PeriodKey } from '../logic';
import { assignCourier, deleteNeighborhood, loginTaken, saveCourier, saveNeighborhood, saveRestaurant, saveSettings, setRestaurantOpen, setStatus, uid } from '../store';
import { Empty, Field, Modal, OrderCard, SendOrderToCustomer, Stat, Tabs, Toggle, WhatsButton, download, useAlertOnNew, useTick } from './common';
import { MenuEditor } from './MenuEditor';
import { OrderBuilder } from './OrderBuilder';
import { PeriodPicker } from './RestaurantPanel';

type Tab = 'painel' | 'pedidos' | 'restaurantes' | 'entregadores' | 'bairros' | 'relatorios' | 'config';

/** Painel do dono do Rap10 (também aparece dentro do painel ADM). */
export function OwnerPanel({ db, role }: { db: DB; role: Role }) {
  useTick();
  const [tab, setTab] = useState<Tab>('painel');
  const active = db.orders.filter(isActive);
  useAlertOnNew(db.orders.filter((o) => o.status === 'novo').map((o) => o.id));
  return (
    <div>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          ['painel', 'Ao vivo', active.length],
          ['pedidos', 'Pedidos'],
          ['restaurantes', 'Restaurantes'],
          ['entregadores', 'Entregadores'],
          ['bairros', 'Bairros e taxas'],
          ['relatorios', 'Relatórios'],
          ['config', 'Configurações'],
        ]}
      />
      {tab === 'painel' && <Live db={db} role={role} />}
      {tab === 'pedidos' && <AllOrders db={db} role={role} />}
      {tab === 'restaurantes' && <Restaurants db={db} />}
      {tab === 'entregadores' && <Couriers db={db} />}
      {tab === 'bairros' && <Neighborhoods db={db} />}
      {tab === 'relatorios' && <Reports db={db} />}
      {tab === 'config' && <SettingsForm db={db} />}
    </div>
  );
}

function OwnerOrderActions({ o, db, role }: { o: Order; db: DB; role: Role }) {
  const next: Partial<Record<OrderStatus, OrderStatus>> = { novo: 'aceito', aceito: 'preparando', preparando: 'pronto', pronto: 'em_rota', em_rota: 'entregue' };
  const to = next[o.status];
  return (
    <>
      {isActive(o) && (
        <select value={o.courierId ?? ''} onChange={(e) => assignCourier(o.id, e.target.value || undefined)}>
          <option value="">Sem entregador</option>
          {db.couriers.filter((c) => c.active).map((c) => (
            <option key={c.id} value={c.id}>{c.name}{c.online ? ' (online)' : ''}</option>
          ))}
        </select>
      )}
      {to && <button className="light" onClick={() => setStatus(o.id, to, role)}>→ {STATUS_LABEL[to]}</button>}
      {isActive(o) && (
        <button className="danger" onClick={() => { const r = prompt('Motivo do cancelamento?'); if (r !== null) setStatus(o.id, 'cancelado', role, r); }}>Cancelar</button>
      )}
      <SendOrderToCustomer order={o} db={db} />
    </>
  );
}

function Live({ db, role }: { db: DB; role: Role }) {
  const [creating, setCreating] = useState(false);
  const rep = buildReport(db, ...periodRange('hoje'));
  const active = db.orders.filter(isActive);
  const noCourier = active.filter((o) => !o.courierId && o.status !== 'novo');
  return (
    <div>
      <div className="stats">
        <Stat label="Pedidos hoje" value={rep.orders} sub={`${rep.delivered} entregues · ${rep.cancelled} cancel.`} />
        <Stat label="Vendido hoje" value={money(rep.sales + rep.deliveryFees)} />
        <Stat label="Receita Rap10" value={money(rep.platformRevenue)} sub="comissões + parte das taxas" />
        <Stat label="Entregadores online" value={db.couriers.filter((c) => c.online && c.active).length} />
        <Stat label="Restaurantes abertos" value={db.restaurants.filter((r) => r.open && r.active).length} />
      </div>
      {!db.settings.acceptingOrders && <p className="note bad">O Rap10 está com pedidos pelo app PAUSADOS (Configurações).</p>}
      <button className="primary" onClick={() => setCreating(true)}>+ Registrar pedido do WhatsApp</button>
      {noCourier.length > 0 && <p className="note">⚠️ {noCourier.length} pedido(s) sem entregador.</p>}
      {!active.length && <Empty>Nenhum pedido em andamento.</Empty>}
      {active.map((o) => (
        <OrderCard key={o.id} order={o} db={db}>
          <OwnerOrderActions o={o} db={db} role={role} />
        </OrderCard>
      ))}
      {creating && (
        <Modal title="Novo pedido" onClose={() => setCreating(false)}>
          <OrderBuilder db={db} mode="staff" onDone={() => setCreating(false)} />
        </Modal>
      )}
    </div>
  );
}

function AllOrders({ db, role }: { db: DB; role: Role }) {
  const [status, setStatusF] = useState<OrderStatus | ''>('');
  const [rest, setRest] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(50);
  const list = db.orders.filter(
    (o) =>
      (!status || o.status === status) &&
      (!rest || o.restaurantId === rest) &&
      (!q || `${o.number} ${o.customerName} ${o.customerPhone} ${o.address}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <div>
      <div className="row wrap">
        <input placeholder="Buscar nº, cliente, telefone…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatusF(e.target.value as OrderStatus | '')}>
          <option value="">Todos os status</option>
          {(Object.keys(STATUS_LABEL) as OrderStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <select value={rest} onChange={(e) => setRest(e.target.value)}>
          <option value="">Todos os restaurantes</option>
          {db.restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <button className="light" onClick={() => download(`pedidos-${new Date().toISOString().slice(0, 10)}.csv`, '﻿' + ordersCsv(db, list), 'text/csv')}>Exportar planilha</button>
      </div>
      <p className="muted small">{list.length} pedido(s)</p>
      {!list.length && <Empty>Nenhum pedido encontrado.</Empty>}
      {list.slice(0, limit).map((o) => (
        <OrderCard key={o.id} order={o} db={db}>
          <OwnerOrderActions o={o} db={db} role={role} />
        </OrderCard>
      ))}
      {list.length > limit && <button className="ghost" onClick={() => setLimit(limit + 50)}>Mostrar mais</button>}
    </div>
  );
}

// ---------- Restaurantes ----------

function Restaurants({ db }: { db: DB }) {
  const [edit, setEdit] = useState<Restaurant | null>(null);
  const [menuOf, setMenuOf] = useState<Restaurant | null>(null);
  const blank = (): Restaurant => ({ id: uid(), name: '', category: '', phone: '', address: '', commissionPct: db.settings.defaultCommissionPct, prepMinutes: 30, open: false, active: true, createdAt: Date.now() });
  const today = periodRange('hoje');
  return (
    <div>
      <button className="primary" onClick={() => setEdit(blank())}>+ Cadastrar restaurante</button>
      {!db.restaurants.length && <Empty>Nenhum restaurante cadastrado.</Empty>}
      {db.restaurants.map((r) => {
        const login = db.users.find((u) => u.restaurantId === r.id);
        const rep = buildReport(db, ...today, (o) => o.restaurantId === r.id);
        return (
          <section className={`card ${r.active ? '' : 'off'}`} key={r.id}>
            <div className="hero">
              <div>
                <h4>{r.name} {!r.active && <span className="badge st-cancelado">Desativado</span>}</h4>
                <div className="muted small">{r.category} · comissão {r.commissionPct}% · {r.phone ? formatPhone(r.phone) : 'sem telefone'}</div>
                <div className="muted small">Login: {login ? login.login : '— sem acesso —'} · hoje: {rep.delivered} entregues, {money(rep.sales)}</div>
              </div>
              <Toggle on={r.open} onChange={(v) => setRestaurantOpen(r.id, v)} label={r.open ? 'Aberto' : 'Fechado'} />
            </div>
            <div className="actions">
              <button className="light" onClick={() => setEdit(r)}>Editar</button>
              <button className="light" onClick={() => setMenuOf(r)}>Cardápio ({db.menu.filter((m) => m.restaurantId === r.id).length})</button>
              <WhatsButton phone={r.phone} />
            </div>
          </section>
        );
      })}
      {edit && <RestaurantForm db={db} r={edit} onClose={() => setEdit(null)} />}
      {menuOf && (
        <Modal title={`Cardápio — ${menuOf.name}`} onClose={() => setMenuOf(null)}>
          <MenuEditor db={db} restaurantId={menuOf.id} />
        </Modal>
      )}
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
    if (login && loginTaken(login, user?.id)) return setErr('Esse login já está em uso');
    if (login && !user && pin.length < 4) return setErr('Crie uma senha de pelo menos 4 números para o restaurante');
    saveRestaurant({ ...f, name: f.name.trim() }, login ? { login, pin } : undefined);
    onClose();
  }
  return (
    <Modal title={isNew ? 'Novo restaurante' : `Editar ${r.name}`} onClose={onClose}>
      <Field label="Nome"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Categoria"><input value={f.category} placeholder="Lanches, Pizza, Marmita…" onChange={(e) => setF({ ...f, category: e.target.value })} /></Field>
        <Field label="Telefone / WhatsApp"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      </div>
      <Field label="Endereço"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Bairro">
          <select value={f.neighborhoodId ?? ''} onChange={(e) => setF({ ...f, neighborhoodId: e.target.value || undefined })}>
            <option value="">—</option>
            {db.neighborhoods.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
          </select>
        </Field>
        <Field label="Comissão Rap10 (%)"><input type="number" value={f.commissionPct} onChange={(e) => setF({ ...f, commissionPct: Number(e.target.value) || 0 })} /></Field>
      </div>
      <Field label="Tempo de preparo (min)"><input type="number" value={f.prepMinutes} onChange={(e) => setF({ ...f, prepMinutes: Number(e.target.value) || 0 })} /></Field>
      <h4>Acesso do restaurante ao app</h4>
      <div className="grid2">
        <Field label="Login"><input autoCapitalize="none" value={login} onChange={(e) => setLogin(e.target.value)} placeholder="ex.: pizzariabella" /></Field>
        <Field label={user ? 'Nova senha (deixe vazio p/ manter)' : 'Senha (números)'}><input inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} /></Field>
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
        const rep = buildReport(db, ...today, (o) => o.courierId === c.id);
        const busy = db.orders.filter((o) => o.courierId === c.id && isActive(o)).length;
        return (
          <section className={`card ${c.active ? '' : 'off'}`} key={c.id}>
            <div className="hero">
              <div>
                <h4>{c.name} <span className={`badge ${c.online ? 'st-entregue' : 'st-cancelado'}`}>{c.online ? 'Online' : 'Offline'}</span></h4>
                <div className="muted small">{VEHICLE_LABEL[c.vehicle]} {c.plate} · {c.phone ? formatPhone(c.phone) : 'sem telefone'}</div>
                <div className="muted small">Hoje: {rep.delivered} entregas · a pagar {money(rep.courierPay)} · em andamento: {busy}</div>
              </div>
            </div>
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
      <p className="muted">A taxa de entrega é escolhida automaticamente pelo bairro do cliente.</p>
      <section className="card">
        {db.neighborhoods.map((n) => <NeighborhoodRow key={n.id} n={n} />)}
        <div className="row">
          <input placeholder="Novo bairro" value={name} onChange={(e) => setName(e.target.value)} />
          <input placeholder="Taxa" inputMode="decimal" style={{ maxWidth: 90 }} value={fee} onChange={(e) => setFee(e.target.value)} />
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
  return (
    <div>
      <PeriodPicker value={p} onChange={setP} />
      <div className="stats">
        <Stat label="Pedidos" value={rep.orders} sub={`${rep.delivered} entregues · ${rep.cancelled} cancelados`} />
        <Stat label="Vendas (produtos)" value={money(rep.sales)} />
        <Stat label="Taxas de entrega" value={money(rep.deliveryFees)} />
        <Stat label="Comissões a receber" value={money(rep.commission)} />
        <Stat label="A pagar entregadores" value={money(rep.courierPay)} />
        <Stat label="Lucro Rap10" value={money(rep.platformRevenue)} />
        <Stat label="Ticket médio" value={money(rep.avgTicket)} />
      </div>
      <h3 className="group">Acerto com restaurantes</h3>
      <table>
        <thead><tr><th>Restaurante</th><th>Pedidos</th><th>Vendas</th><th>Comissão</th></tr></thead>
        <tbody>
          {rep.byRestaurant.map((r) => <tr key={r.id}><td>{r.name}</td><td>{r.orders}</td><td>{money(r.sales)}</td><td><b>{money(r.commission)}</b></td></tr>)}
        </tbody>
      </table>
      {!rep.byRestaurant.length && <Empty>Sem vendas no período.</Empty>}
      <h3 className="group">Acerto com entregadores</h3>
      <table>
        <thead><tr><th>Entregador</th><th>Entregas</th><th>Taxas</th><th>A pagar</th></tr></thead>
        <tbody>
          {rep.byCourier.map((c) => <tr key={c.id}><td>{c.name}</td><td>{c.deliveries}</td><td>{money(c.fees)}</td><td><b>{money(c.pay)}</b></td></tr>)}
        </tbody>
      </table>
      {!rep.byCourier.length && <Empty>Sem entregas no período.</Empty>}
      <button className="light" onClick={() => download(`relatorio-${p}.csv`, '﻿' + ordersCsv(db, db.orders.filter((o) => o.createdAt >= from && o.createdAt < to)), 'text/csv')}>
        Exportar pedidos do período (planilha)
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
      <Field label="WhatsApp do Rap10" hint="Aparece para o cliente tirar dúvidas"><input inputMode="tel" value={s.ownerWhatsapp} onChange={(e) => set({ ownerWhatsapp: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="% da taxa de entrega p/ entregador" hint="O resto fica com o Rap10"><input type="number" value={s.courierSharePct} onChange={(e) => set({ courierSharePct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} /></Field>
        <Field label="Comissão padrão de novos restaurantes (%)"><input type="number" value={s.defaultCommissionPct} onChange={(e) => set({ defaultCommissionPct: Number(e.target.value) || 0 })} /></Field>
      </div>
      <Toggle on={s.acceptingOrders} onChange={(v) => set({ acceptingOrders: v })} label={s.acceptingOrders ? 'Recebendo pedidos pelo app' : 'Pedidos pelo app pausados'} />
      <div><button className="primary" onClick={() => { saveSettings(s); setSaved(true); }}>Salvar</button>{saved && <span className="ok"> Salvo!</span>}</div>
    </section>
  );
}
