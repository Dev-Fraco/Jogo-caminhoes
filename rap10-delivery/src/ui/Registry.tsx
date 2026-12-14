import { useState } from 'react';
import type { Courier, DB, Neighborhood, Restaurant } from '../types';
import { VEHICLE_LABEL, buildReport, courierRating, centsToInput, deliveryPrice, formatPhone, isActive, money, parseMoney, periodRange, priceKey } from '../logic';
import { deleteNeighborhood, loginTaken, saveCourier, saveNeighborhood, saveRestaurant, saveSettings, setNeighbors, setPrices, uid } from '../store';
import { slug } from '../seed';
import { Empty, Field, LocationPicker, Modal, Stars, Toggle, WhatsButton } from './common';

/** Cadastros do dono: restaurantes, entregadores (com login e senha) e tabela de preços por bairro. */

const randomPin = () => String(Math.floor(1000 + Math.random() * 9000)) + String(Math.floor(Math.random() * 10));

// ---------- Acesso (login e senha criados pelo dono) ----------

interface Credentials { name: string; phone: string; login: string; pin: string; isNew: boolean }

function AccessFields({ login, setLogin, pin, setPin, hasAccount }: { login: string; setLogin: (v: string) => void; pin: string; setPin: (v: string) => void; hasAccount: boolean }) {
  return (
    <section className="access">
      <h4>Acesso ao app (criado pelo Rap10)</h4>
      <div className="grid2">
        <Field label="Usuário (login)"><input autoCapitalize="none" value={login} onChange={(e) => setLogin(e.target.value.toLowerCase().replace(/\s/g, ''))} placeholder="ex.: pizzariabella" /></Field>
        <Field label={hasAccount ? 'Nova senha (vazio = manter a atual)' : 'Senha'}>
          <div className="row" style={{ margin: 0 }}>
            <input inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="só números" />
            <button type="button" className="light" onClick={() => setPin(randomPin())}>Gerar</button>
          </div>
        </Field>
      </div>
    </section>
  );
}

function validateAccess(login: string, pin: string, userId: string | undefined): string | null {
  if (!login.trim()) return 'Crie o usuário (login) de acesso';
  if (login.trim().length < 3) return 'O usuário precisa ter pelo menos 3 letras';
  if (loginTaken(login, userId)) return 'Esse usuário já está em uso';
  if (!userId && pin.length < 4) return 'Crie uma senha de pelo menos 4 números';
  if (pin && pin.length < 4) return 'A senha precisa ter pelo menos 4 números';
  return null;
}

/** Mostra o acesso criado para o dono repassar (WhatsApp). A senha só aparece aqui. */
function CredentialsModal({ c, appName, onClose }: { c: Credentials; appName: string; onClose: () => void }) {
  const text = `Olá, ${c.name}! ${c.isNew ? 'Seu acesso' : 'Seu acesso atualizado'} ao app ${appName}:\nUsuário: ${c.login}\nSenha: ${c.pin}`;
  return (
    <Modal title={c.isNew ? 'Acesso criado' : 'Senha alterada'} onClose={onClose}>
      <div className="cred">
        <div>Usuário: <b>{c.login}</b></div>
        <div>Senha: <b>{c.pin}</b></div>
      </div>
      <p className="muted small">Anote ou envie agora: por segurança a senha não fica visível depois. Se esquecer, crie uma nova.</p>
      <div className="actions">
        {c.phone ? <WhatsButton phone={c.phone} text={text} label="Enviar acesso pelo WhatsApp" /> : <span className="muted small">Cadastre o telefone para enviar pelo WhatsApp.</span>}
        <button className="light" onClick={() => navigator.clipboard?.writeText(text)}>Copiar</button>
        <button className="primary" onClick={onClose}>Pronto</button>
      </div>
    </Modal>
  );
}

// ---------- Restaurantes ----------

export function Restaurants({ db }: { db: DB }) {
  const [edit, setEdit] = useState<Restaurant | null>(null);
  const [cred, setCred] = useState<Credentials | null>(null);
  const blank = (): Restaurant => ({ id: uid(), name: '', phone: '', address: '', active: true, createdAt: Date.now() });
  const today = periodRange('hoje');
  return (
    <div>
      <button className="primary" onClick={() => setEdit(blank())}>+ Cadastrar restaurante</button>
      {!db.restaurants.length && <Empty>Nenhum restaurante cadastrado.</Empty>}
      {db.restaurants.map((r) => {
        const login = db.users.find((u) => u.restaurantId === r.id);
        const rep = buildReport(db, ...today, (x) => x.restaurantId === r.id);
        const n = db.neighborhoods.find((x) => x.id === r.neighborhoodId);
        return (
          <section className={`card ${r.active ? '' : 'off'}`} key={r.id}>
            <h4>{r.name} {!r.active && <span className="badge st-cancelada">Desativado</span>}</h4>
            <div className="muted small">{r.address}{n ? ` — ${n.name}` : ' — ⚠️ sem bairro'} · {r.phone ? formatPhone(r.phone) : 'sem telefone'} · {typeof r.lat === 'number' ? '📍 localização ok' : '⚠️ sem localização'}</div>
            <div className="muted small">Usuário: {login ? <b>{login.login}</b> : '⚠️ sem acesso'} · hoje: {rep.stops} entregas, {money(rep.fees)}</div>
            <div className="actions">
              <button className="light" onClick={() => setEdit(r)}>Editar / senha</button>
              <WhatsButton phone={r.phone} />
            </div>
          </section>
        );
      })}
      {edit && <RestaurantForm db={db} r={edit} onClose={() => setEdit(null)} onCredentials={setCred} />}
      {cred && <CredentialsModal c={cred} appName={db.settings.appName} onClose={() => setCred(null)} />}
    </div>
  );
}

function RestaurantForm({ db, r, onClose, onCredentials }: { db: DB; r: Restaurant; onClose: () => void; onCredentials: (c: Credentials) => void }) {
  const user = db.users.find((u) => u.restaurantId === r.id);
  const [f, setF] = useState(r);
  const [login, setLogin] = useState(user?.login ?? slug(r.name).replace(/-/g, ''));
  const [pin, setPin] = useState(user ? '' : randomPin());
  const [err, setErr] = useState('');
  const isNew = !db.restaurants.some((x) => x.id === r.id);
  function save() {
    if (!f.name.trim()) return setErr('Informe o nome');
    if (!f.address.trim()) return setErr('Informe o endereço de retirada');
    if (!f.neighborhoodId) return setErr('Escolha o bairro do restaurante (define a tabela de preços)');
    const e = validateAccess(login, pin, user?.id);
    if (e) return setErr(e);
    saveRestaurant({ ...f, name: f.name.trim(), address: f.address.trim() }, { login, pin });
    onClose();
    if (pin) onCredentials({ name: f.name.trim(), phone: f.phone, login, pin, isNew: !user });
  }
  return (
    <Modal title={isNew ? 'Novo restaurante' : `Editar ${r.name}`} onClose={onClose}>
      <Field label="Nome"><input value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); if (!user && isNew) setLogin(slug(e.target.value).replace(/-/g, '')); }} /></Field>
      <Field label="Telefone / WhatsApp"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <Field label="Endereço de retirada"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
      <Field label="Bairro do restaurante" hint="O preço das entregas sai da tabela deste bairro">
        <select value={f.neighborhoodId ?? ''} onChange={(e) => setF({ ...f, neighborhoodId: e.target.value || undefined })}>
          <option value="">Escolha…</option>
          {db.neighborhoods.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
        </select>
      </Field>
      <Field label="Localização da loja" hint="Para o sistema mandar a corrida ao entregador mais perto. O restaurante também pode salvar pelo app dele, estando na loja.">
        <LocationPicker value={f} onChange={(p) => setF({ ...f, lat: p?.lat, lng: p?.lng })} />
      </Field>
      <AccessFields login={login} setLogin={setLogin} pin={pin} setPin={setPin} hasAccount={!!user} />
      <Toggle on={f.active} onChange={(v) => setF({ ...f, active: v })} label={f.active ? 'Ativo no Rap10' : 'Desativado (não consegue entrar)'} />
      {err && <p className="error">{err}</p>}
      <button className="primary block" onClick={save}>Salvar</button>
    </Modal>
  );
}

// ---------- Entregadores ----------

export function Couriers({ db }: { db: DB }) {
  const [edit, setEdit] = useState<Courier | null>(null);
  const [cred, setCred] = useState<Credentials | null>(null);
  const blank = (): Courier => ({ id: uid(), name: '', phone: '', vehicle: 'moto', plate: '', online: false, active: true, createdAt: Date.now() });
  const today = periodRange('hoje');
  const [order, setOrder] = useState<'nome' | 'online' | 'nota' | 'entregas'>('online');
  const month = periodRange('30d');
  const deliveries30 = (id: string) => buildReport(db, ...month, (r) => r.courierId === id).stops;
  const list = [...db.couriers].sort((a, b) =>
    order === 'nome' ? a.name.localeCompare(b.name)
    : order === 'online' ? Number(b.online) - Number(a.online) || a.name.localeCompare(b.name)
    : order === 'nota' ? courierRating(db, b.id).avg - courierRating(db, a.id).avg
    : deliveries30(b.id) - deliveries30(a.id));
  return (
    <div>
      <div className="row wrap">
        <button className="primary" onClick={() => setEdit(blank())}>+ Cadastrar entregador</button>
        <select value={order} onChange={(e) => setOrder(e.target.value as typeof order)}>
          <option value="online">Online primeiro</option>
          <option value="nota">Melhor avaliados</option>
          <option value="entregas">Mais entregas (30 dias)</option>
          <option value="nome">Nome</option>
        </select>
      </div>
      {!db.couriers.length && <Empty>Nenhum entregador cadastrado.</Empty>}
      {list.map((c) => {
        const rt = courierRating(db, c.id);
        const rep = buildReport(db, ...today, (r) => r.courierId === c.id);
        const busy = db.requests.filter((r) => r.courierId === c.id && isActive(r)).length;
        const login = db.users.find((u) => u.courierId === c.id);
        return (
          <section className={`card ${c.active ? '' : 'off'}`} key={c.id}>
            <h4>{c.name} <span className={`badge ${c.online ? 'st-entregue' : 'st-cancelada'}`}>{c.online ? 'Online' : 'Offline'}</span></h4>
            <div className="muted small">{VEHICLE_LABEL[c.vehicle]} {c.plate} · {c.phone ? formatPhone(c.phone) : 'sem telefone'}</div>
            <div className="small">{rt.count ? <><Stars value={rt.avg} /> {rt.avg.toFixed(1)} ({rt.count})</> : <span className="muted">Sem avaliações</span>} · <span className="muted">{deliveries30(c.id)} entregas em 30 dias</span></div>
            <div className="muted small">Usuário: {login ? <b>{login.login}</b> : '⚠️ sem acesso'} · hoje: {rep.stops} entregas · a pagar {money(rep.courierPay)} · em andamento: {busy}</div>
            <div className="actions">
              <button className="light" onClick={() => setEdit(c)}>Editar / senha</button>
              <WhatsButton phone={c.phone} />
            </div>
          </section>
        );
      })}
      {edit && <CourierForm db={db} c={edit} onClose={() => setEdit(null)} onCredentials={setCred} />}
      {cred && <CredentialsModal c={cred} appName={db.settings.appName} onClose={() => setCred(null)} />}
    </div>
  );
}

function CourierForm({ db, c, onClose, onCredentials }: { db: DB; c: Courier; onClose: () => void; onCredentials: (c: Credentials) => void }) {
  const user = db.users.find((u) => u.courierId === c.id);
  const [f, setF] = useState(c);
  const [login, setLogin] = useState(user?.login ?? '');
  const [pin, setPin] = useState(user ? '' : randomPin());
  const [err, setErr] = useState('');
  function save() {
    if (!f.name.trim()) return setErr('Informe o nome');
    const e = validateAccess(login, pin, user?.id);
    if (e) return setErr(e);
    saveCourier({ ...f, name: f.name.trim() }, { login, pin });
    onClose();
    if (pin) onCredentials({ name: f.name.trim(), phone: f.phone, login, pin, isNew: !user });
  }
  return (
    <Modal title={user ? `Editar ${c.name}` : 'Novo entregador'} onClose={onClose}>
      <div className="grid2">
        <Field label="Nome"><input value={f.name} onChange={(e) => { setF({ ...f, name: e.target.value }); if (!user) setLogin(slug(e.target.value).replace(/-/g, '')); }} /></Field>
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
      <AccessFields login={login} setLogin={setLogin} pin={pin} setPin={setPin} hasAccount={!!user} />
      <Toggle on={f.active} onChange={(v) => setF({ ...f, active: v })} label={f.active ? 'Ativo' : 'Desativado (não consegue entrar)'} />
      {err && <p className="error">{err}</p>}
      <button className="primary block" onClick={save}>Salvar</button>
    </Modal>
  );
}

// ---------- Tabela de preços por bairro ----------

const DEFAULT = '__padrao__';

export function PriceTable({ db }: { db: DB }) {
  const originsWithRestaurants = new Set(db.restaurants.filter((r) => r.active && r.neighborhoodId).map((r) => r.neighborhoodId!));
  const firstOrigin = db.restaurants.find((r) => r.active && r.neighborhoodId)?.neighborhoodId ?? DEFAULT;
  const [origin, setOrigin] = useState(firstOrigin);
  const [fill, setFill] = useState('');
  const [editing, setEditing] = useState(false);
  const isDefault = origin === DEFAULT;
  const originName = db.neighborhoods.find((n) => n.id === origin)?.name;
  const restaurantsHere = db.restaurants.filter((r) => r.neighborhoodId === origin).map((r) => r.name);

  const current = (destId: string): number | undefined =>
    isDefault ? db.neighborhoods.find((n) => n.id === destId)?.fee || undefined : db.prices[priceKey(origin, destId)];

  function save(destId: string, cents: number | undefined) {
    if (isDefault) {
      const n = db.neighborhoods.find((x) => x.id === destId)!;
      saveNeighborhood({ ...n, fee: cents ?? 0 });
    } else setPrices(origin, { [destId]: cents }, `Preço ${originName} → ${db.neighborhoods.find((x) => x.id === destId)?.name}: ${cents === undefined ? 'padrão' : money(cents)}`);
  }

  function fillAll(onlyEmpty: boolean) {
    const v = parseMoney(fill);
    if (!v) return;
    const targets = db.neighborhoods.filter((n) => !onlyEmpty || current(n.id) === undefined);
    if (!confirm(`Colocar ${money(v)} em ${targets.length} bairro(s)?`)) return;
    if (isDefault) targets.forEach((n) => saveNeighborhood({ ...n, fee: v }));
    else setPrices(origin, Object.fromEntries(targets.map((n) => [n.id, v])), `Preços saindo de ${originName}: ${money(v)} em ${targets.length} bairro(s)`);
    setFill('');
  }

  return (
    <div>
      <section className="card">
        <h4>Valor mínimo por entrega</h4>
        <div className="row">
          <MinFee db={db} />
        </div>
        <p className="muted small">Nenhuma entrega sai por menos que isso, mesmo que a tabela tenha valor menor ou esteja vazia.</p>
      </section>

      <section className="card">
        <h4>Preço da entrega por bairro</h4>
        <Field label="Saindo de (bairro do restaurante)">
          <select value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value={DEFAULT}>Valor padrão (qualquer origem)</option>
            <optgroup label="Bairros com restaurante">
              {db.neighborhoods.filter((n) => originsWithRestaurants.has(n.id)).map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </optgroup>
            <optgroup label="Outros bairros">
              {db.neighborhoods.filter((n) => !originsWithRestaurants.has(n.id)).map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </optgroup>
          </select>
        </Field>
        <p className="muted small">
          {isDefault
            ? 'Usado quando não houver preço específico para o bairro do restaurante.'
            : `Preços para restaurantes do bairro ${originName}${restaurantsHere.length ? ` (${restaurantsHere.join(', ')})` : ''}. Campo vazio = usa o valor padrão.`}
        </p>
        <div className="row">
          <input inputMode="decimal" placeholder="R$" style={{ maxWidth: 90 }} value={fill} onChange={(e) => setFill(e.target.value)} />
          <button className="light" onClick={() => fillAll(true)}>Preencher vazios</button>
          <button className="light" onClick={() => fillAll(false)}>Todos</button>
        </div>
        <table className="prices">
          <thead><tr><th>Entregar em</th><th>Preço</th><th>Cobra</th></tr></thead>
          <tbody>
            {db.neighborhoods.map((n) => (
              <PriceRow
                key={`${origin}-${n.id}-${current(n.id) ?? ''}`}
                name={n.name}
                value={current(n.id)}
                placeholder={isDefault ? '—' : n.fee ? centsToInput(n.fee) : '—'}
                final={deliveryPrice(db, isDefault ? undefined : origin, n.id)}
                belowMin={(current(n.id) ?? (isDefault ? 0 : n.fee)) < db.settings.minFee}
                onSave={(v) => save(n.id, v)}
              />
            ))}
          </tbody>
        </table>
      </section>

      <button className="ghost" onClick={() => setEditing(!editing)}>{editing ? 'Fechar' : 'Adicionar, renomear ou apagar bairros'}</button>
      {editing && <EditNeighborhoods db={db} />}
      <NeighborsEditor db={db} />
    </div>
  );
}

function PriceRow({ name, value, placeholder, final, belowMin, onSave }: { name: string; value?: number; placeholder: string; final: number; belowMin: boolean; onSave: (v: number | undefined) => void }) {
  const [t, setT] = useState(value !== undefined ? centsToInput(value) : '');
  const commit = () => {
    const v = t.trim() ? parseMoney(t) : undefined;
    if (v !== value) onSave(v);
  };
  return (
    <tr>
      <td>{name}</td>
      <td><input inputMode="decimal" placeholder={placeholder} value={t} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /></td>
      <td className="small">{money(final)}{belowMin && final > 0 && <div className="muted">mínimo</div>}</td>
    </tr>
  );
}

function MinFee({ db }: { db: DB }) {
  const [t, setT] = useState(centsToInput(db.settings.minFee));
  const [saved, setSaved] = useState(false);
  return (
    <>
      <input inputMode="decimal" style={{ maxWidth: 120 }} value={t} onChange={(e) => { setT(e.target.value); setSaved(false); }} />
      <button className="primary" onClick={() => { saveSettings({ ...db.settings, minFee: parseMoney(t) }); setSaved(true); }}>Salvar mínimo</button>
      {saved && <span className="ok">Salvo!</span>}
    </>
  );
}

function EditNeighborhoods({ db }: { db: DB }) {
  const [name, setName] = useState('');
  return (
    <section className="card">
      {db.neighborhoods.map((n) => <NeighborhoodName key={n.id} n={n} used={db.restaurants.some((r) => r.neighborhoodId === n.id)} />)}
      <div className="row">
        <input placeholder="Novo bairro ou localidade" value={name} onChange={(e) => setName(e.target.value)} />
        <button
          className="primary"
          onClick={() => {
            const nm = name.trim();
            if (!nm) return;
            if (db.neighborhoods.some((x) => x.name.toLowerCase() === nm.toLowerCase())) return alert('Esse bairro já existe');
            saveNeighborhood({ id: slug(nm) || uid(), name: nm, fee: 0 });
            setName('');
          }}
        >
          Adicionar
        </button>
      </div>
    </section>
  );
}

function NeighborhoodName({ n, used }: { n: Neighborhood; used: boolean }) {
  const [t, setT] = useState(n.name);
  return (
    <div className="menu-row">
      <input value={t} onChange={(e) => setT(e.target.value)} onBlur={() => t.trim() && t !== n.name && saveNeighborhood({ ...n, name: t.trim() })} />
      <button
        className="ghost"
        onClick={() => {
          if (used) return alert('Há restaurante neste bairro. Mude o bairro do restaurante antes de apagar.');
          if (confirm(`Apagar ${n.name} e os preços dele?`)) deleteNeighborhood(n.id);
        }}
      >
        ✕
      </button>
    </div>
  );
}

/** Bairros vizinhos: entregas para bairros vizinhos podem ir juntas com o mesmo entregador. */
function NeighborsEditor({ db }: { db: DB }) {
  const [open, setOpen] = useState(false);
  const [base, setBase] = useState(db.neighborhoods[0]?.id ?? '');
  const n = db.neighborhoods.find((x) => x.id === base);
  const isNb = (id: string) => !!(n?.neighbors?.includes(id) || db.neighborhoods.find((x) => x.id === id)?.neighbors?.includes(base));
  const count = db.neighborhoods.reduce((s, x) => s + (x.neighbors?.length ?? 0), 0) / 2;
  return (
    <section className="card">
      <h4>Bairros vizinhos <span className="muted small">({count} par(es))</span></h4>
      <p className="muted small">
        Um entregador pode levar <b>2 corridas juntas</b> quando a retirada é no mesmo restaurante (ou perto) e as entregas
        vão para o mesmo bairro ou para bairros marcados aqui como vizinhos.
      </p>
      {!open ? <button className="light" onClick={() => setOpen(true)}>Marcar bairros vizinhos</button> : (
        <>
          <Field label="Bairro">
            <select value={base} onChange={(e) => setBase(e.target.value)}>
              {db.neighborhoods.map((x) => <option key={x.id} value={x.id}>{x.name}{x.neighbors?.length ? ` (${x.neighbors.length})` : ''}</option>)}
            </select>
          </Field>
          <p className="small">Vizinhos de <b>{n?.name}</b>:</p>
          <div className="nb-grid">
            {db.neighborhoods.filter((x) => x.id !== base).map((x) => (
              <label key={x.id} className={isNb(x.id) ? 'on' : ''}>
                <input type="checkbox" checked={isNb(x.id)} onChange={(e) => setNeighbors(base, x.id, e.target.checked)} /> {x.name}
              </label>
            ))}
          </div>
          <button className="ghost" onClick={() => setOpen(false)}>Fechar</button>
        </>
      )}
    </section>
  );
}
