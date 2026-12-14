import { useRef, useState } from 'react';
import type { DB, Role, User } from '../types';
import { ROLE_LABEL, dateTime, isActive } from '../logic';
import { clearRequests, deleteUser, exportJSON, importJSON, loginTaken, purgeOld, resetDemo, saveSettings, saveUser, uid } from '../store';
import { Field, Modal, Stat, Tabs, Toggle, download } from './common';
import { OwnerPanel } from './OwnerPanel';

type Tab = 'rap10' | 'usuarios' | 'logs' | 'dados';

/** ADM = desenvolvedor: vê tudo do dono + usuários, registro de ações, backup e "entrar como". */
export function AdminPanel({ db, userId, onImpersonate }: { db: DB; userId: string; onImpersonate: (u: User) => void }) {
  const [tab, setTab] = useState<Tab>('rap10');
  return (
    <div>
      <Tabs<Tab> value={tab} onChange={setTab} tabs={[['rap10', 'Operação Rap10'], ['usuarios', 'Usuários'], ['logs', 'Registro de ações'], ['dados', 'Dados e sistema']]} />
      {db.settings.maintenance && <p className="note bad">🔧 Modo manutenção LIGADO: só o ADM consegue entrar.</p>}
      {tab === 'rap10' && <OwnerPanel db={db} role="adm" userId={userId} />}
      {tab === 'usuarios' && <Users db={db} onImpersonate={onImpersonate} />}
      {tab === 'logs' && <Logs db={db} />}
      {tab === 'dados' && <Data db={db} />}
    </div>
  );
}

function Users({ db, onImpersonate }: { db: DB; onImpersonate: (u: User) => void }) {
  const [edit, setEdit] = useState<User | null>(null);
  const [role, setRole] = useState<Role | ''>('');
  const [q, setQ] = useState('');
  const list = db.users.filter((u) => (!role || u.role === role) && (!q || `${u.name} ${u.login}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <div className="row">
        <button className="primary" onClick={() => setEdit({ id: uid(), name: '', login: '', pin: '', role: 'dono', active: true, createdAt: Date.now() })}>+ Novo usuário</button>
        <input placeholder="Buscar nome ou login" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={role} onChange={(e) => setRole(e.target.value as Role | '')}>
          <option value="">Todos</option>
          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </div>
      <table>
        <thead><tr><th>Nome</th><th>Login</th><th>Perfil</th><th></th></tr></thead>
        <tbody>
          {list.map((u) => (
            <tr key={u.id} className={u.active ? '' : 'off'}>
              <td>{u.name}</td>
              <td>{u.login}</td>
              <td>{ROLE_LABEL[u.role]}</td>
              <td className="row">
                <button className="light" onClick={() => setEdit(u)}>Editar</button>
                {u.role !== 'adm' && <button className="light" onClick={() => onImpersonate(u)}>Entrar como</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {edit && <UserForm db={db} u={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function UserForm({ db, u, onClose }: { db: DB; u: User; onClose: () => void }) {
  const [f, setF] = useState(u);
  const [err, setErr] = useState('');
  const exists = db.users.some((x) => x.id === u.id);
  function save() {
    if (!f.name.trim() || !f.login.trim()) return setErr('Preencha nome e login');
    if (loginTaken(f.login, f.id)) return setErr('Login já usado');
    if (f.pin.length < 4) return setErr('Senha com pelo menos 4 números');
    if (f.role === 'restaurante' && !f.restaurantId) return setErr('Escolha o restaurante');
    if (f.role === 'entregador' && !f.courierId) return setErr('Escolha o entregador');
    saveUser({ ...f, login: f.login.trim().toLowerCase(), restaurantId: f.role === 'restaurante' ? f.restaurantId : undefined, courierId: f.role === 'entregador' ? f.courierId : undefined });
    onClose();
  }
  return (
    <Modal title={exists ? 'Editar usuário' : 'Novo usuário'} onClose={onClose}>
      <Field label="Nome"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Login"><input autoCapitalize="none" value={f.login} onChange={(e) => setF({ ...f, login: e.target.value })} /></Field>
        <Field label="Senha"><input inputMode="numeric" value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '') })} /></Field>
      </div>
      <Field label="Perfil">
        <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
          {(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </Field>
      {f.role === 'restaurante' && (
        <Field label="Restaurante">
          <select value={f.restaurantId ?? ''} onChange={(e) => setF({ ...f, restaurantId: e.target.value })}>
            <option value="">Escolha…</option>
            {db.restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
      )}
      {f.role === 'entregador' && (
        <Field label="Entregador">
          <select value={f.courierId ?? ''} onChange={(e) => setF({ ...f, courierId: e.target.value })}>
            <option value="">Escolha…</option>
            {db.couriers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      )}
      <Toggle on={f.active} onChange={(v) => setF({ ...f, active: v })} label={f.active ? 'Ativo' : 'Bloqueado'} />
      {err && <p className="error">{err}</p>}
      <div className="row">
        <button className="primary" onClick={save}>Salvar</button>
        {exists && u.role !== 'adm' && <button className="danger" onClick={() => { if (confirm('Apagar este usuário?')) { deleteUser(u.id); onClose(); } }}>Apagar</button>}
      </div>
    </Modal>
  );
}

function Logs({ db }: { db: DB }) {
  const [q, setQ] = useState('');
  const [who, setWho] = useState('');
  const all = db.logs.filter((l) => (!q || l.text.toLowerCase().includes(q.toLowerCase())) && (!who || l.userId === who));
  const list = all.slice(0, 300);
  const login = (id?: string) => db.users.find((u) => u.id === id)?.login ?? '—';
  return (
    <div>
      <div className="row wrap">
        <input placeholder="Filtrar…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Todos os usuários</option>
          {db.users.map((u) => <option key={u.id} value={u.id}>{u.login}</option>)}
        </select>
        <button className="light" onClick={() => download('rap10-registro.csv', '\uFEFF' + ['Data;Usuario;Acao', ...all.map((l) => `"${dateTime(l.at)}";"${login(l.userId)}";"${l.text.replace(/"/g, '""')}"`)].join('\n'), 'text/csv')}>Exportar</button>
      </div>
      <table>
        <tbody>
          {list.map((l) => (
            <tr key={l.id}>
              <td className="muted small" style={{ whiteSpace: 'nowrap' }}>{dateTime(l.at)}</td>
              <td className="small">{db.users.find((u) => u.id === l.userId)?.login ?? '—'}</td>
              <td>{l.text}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Data({ db }: { db: DB }) {
  const file = useRef<HTMLInputElement>(null);
  const size = new Blob([JSON.stringify(db)]).size;
  const [days, setDays] = useState(90);
  const [msg, setMsg] = useState(db.settings.maintenanceMessage);
  return (
    <div>
      <section className="card">
        <h4>Modo manutenção</h4>
        <p className="muted small">Bloqueia a entrada de todos (dono, restaurantes e entregadores). Só o ADM entra. Quem já está dentro continua até sair.</p>
        <Field label="Mensagem mostrada no login"><input value={msg} onChange={(e) => setMsg(e.target.value)} onBlur={() => saveSettings({ ...db.settings, maintenanceMessage: msg })} /></Field>
        <Toggle on={db.settings.maintenance} onChange={(v) => { if (!v || confirm('Ligar manutenção? Ninguém além do ADM conseguirá entrar.')) saveSettings({ ...db.settings, maintenance: v, maintenanceMessage: msg }); }} label={db.settings.maintenance ? 'Manutenção ligada' : 'Manutenção desligada'} />
      </section>
      <div className="stats">
        <Stat label="Usuários" value={db.users.length} />
        <Stat label="Restaurantes" value={db.restaurants.length} />
        <Stat label="Entregadores" value={db.couriers.length} />
        <Stat label="Corridas" value={db.requests.length} sub={`${db.requests.filter(isActive).length} em andamento`} />
        <Stat label="Acertos lançados" value={db.settlements.length} />
        <Stat label="Registro de ações" value={db.logs.length} />
        <Stat label="Tamanho dos dados" value={`${(size / 1024).toFixed(1)} KB`} />
      </div>
      <section className="card">
        <h4>Backup</h4>
        <div className="row wrap">
          <button className="primary" onClick={() => download(`rap10-backup-${new Date().toISOString().slice(0, 10)}.json`, exportJSON(), 'application/json')}>Baixar backup</button>
          <button className="light" onClick={() => file.current?.click()}>Restaurar backup</button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (!confirm('Substituir TODOS os dados por este backup?')) return;
              const err = importJSON(await f.text());
              alert(err ?? 'Backup restaurado!');
              e.target.value = '';
            }}
          />
        </div>
      </section>
      <section className="card">
        <h4>Limpeza</h4>
        <div className="row">
          <span>Apagar corridas encerradas com mais de</span>
          <input type="number" min={7} style={{ maxWidth: 80 }} value={days} onChange={(e) => setDays(Math.max(7, Number(e.target.value) || 7))} />
          <span>dias</span>
          <button className="light" onClick={() => { if (confirm(`Apagar corridas encerradas com mais de ${days} dias? Baixe um backup antes.`)) alert(`${purgeOld(days)} corrida(s) apagada(s).`); }}>Limpar</button>
        </div>
      </section>
      <section className="card">
        <h4>Zona de perigo</h4>
        <div className="row wrap">
          <button className="danger" onClick={() => { if (confirm('Apagar TODAS as corridas?')) clearRequests(); }}>Apagar corridas</button>
          <button className="danger" onClick={() => { if (confirm('Voltar tudo para os dados de demonstração? (logins voltam a adm/1234)')) resetDemo(); }}>Resetar para demonstração</button>
        </div>
      </section>
      <p className="muted small">Versão 0.9 · dados salvos neste aparelho (modo local).</p>
    </div>
  );
}
