import { useState } from 'react';
import type { User } from '../types';
import { ROLE_LABEL } from '../logic';
import { getSession, login, saveSession, setActor, useDB, type Session } from '../store';
import { AdminPanel } from './AdminPanel';
import { CourierPanel } from './CourierPanel';
import { CustomerShop } from './CustomerShop';
import { OwnerPanel } from './OwnerPanel';
import { RestaurantPanel } from './RestaurantPanel';
import { Field } from './common';

export function App() {
  const db = useDB();
  const [session, setSessionState] = useState<Session | null>(getSession);
  const [customer, setCustomerState] = useState(() => sessionStorage.getItem('rap10.customer') === '1');
  const setCustomer = (v: boolean) => {
    if (v) sessionStorage.setItem('rap10.customer', '1');
    else sessionStorage.removeItem('rap10.customer');
    setCustomerState(v);
  };
  const setSession = (s: Session | null) => {
    saveSession(s);
    setSessionState(s);
  };

  const user = db.users.find((u) => u.id === session?.userId && u.active);
  setActor(session?.adminId ?? user?.id);

  if (customer) return <CustomerShop db={db} onBack={() => setCustomer(false)} />;
  if (!user) return <Login appName={db.settings.appName} onLogin={(u) => setSession({ userId: u.id })} onCustomer={() => setCustomer(true)} />;

  return (
    <div className="app">
      <header className="top">
        <div>
          <b>{db.settings.appName}</b>
          <div className="small">{user.name} · {ROLE_LABEL[user.role]}</div>
        </div>
        {session?.adminId ? (
          <button className="light" onClick={() => setSession({ userId: session.adminId! })}>Voltar ao ADM</button>
        ) : (
          <button className="ghost light-text" onClick={() => setSession(null)}>Sair</button>
        )}
      </header>
      {session?.adminId && <div className="impersonate">Você (ADM) está vendo o app como <b>{user.name}</b></div>}
      <main>
        {user.role === 'adm' && <AdminPanel db={db} onImpersonate={(u: User) => setSession({ userId: u.id, adminId: user.id })} />}
        {user.role === 'dono' && <OwnerPanel db={db} role="dono" />}
        {user.role === 'restaurante' && <RestaurantPanel db={db} user={user} />}
        {user.role === 'entregador' && <CourierPanel db={db} user={user} />}
      </main>
    </div>
  );
}

function Login({ appName, onLogin, onCustomer }: { appName: string; onLogin: (u: User) => void; onCustomer: () => void }) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="login">
      <div className="brand">
        <img src="./icon.svg" alt="" />
        <h1>{appName}</h1>
        <p>Peça comida da sua cidade</p>
      </div>
      <button className="primary block big" onClick={onCustomer}>Quero fazer um pedido</button>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          const r = login(name, pin);
          if (typeof r === 'string') setErr(r);
          else onLogin(r);
        }}
      >
        <h4>Acesso para parceiros</h4>
        <Field label="Usuário"><input autoCapitalize="none" autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Senha"><input type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value)} /></Field>
        {err && <p className="error">{err}</p>}
        <button className="dark block" type="submit">Entrar</button>
        <details className="small muted">
          <summary>Acessos de demonstração (senha 1234)</summary>
          adm · dono · lanchonete · pizzaria · acai · carlos · joao
        </details>
      </form>
    </div>
  );
}
