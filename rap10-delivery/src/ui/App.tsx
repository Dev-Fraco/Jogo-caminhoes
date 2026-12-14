import { useEffect, useState } from 'react';
import type { User } from '../types';
import { ROLE_LABEL } from '../logic';
import { getSession, login, saveSession, setActor, tickDispatch, useDB, type Session } from '../store';
import { AdminPanel } from './AdminPanel';
import { CourierApp } from './courier/CourierApp';
import { OwnerPanel } from './OwnerPanel';
import { RestaurantPanel } from './RestaurantPanel';
import { Field } from './common';

export function App() {
  const db = useDB();
  const [session, setSessionState] = useState<Session | null>(getSession);
  const setSession = (s: Session | null) => {
    saveSession(s);
    setSessionState(s);
  };

  const user = db.users.find((u) => u.id === session?.userId && u.active);
  setActor(session?.adminId ?? user?.id);

  // Distribuição automática: passa a oferta adiante quando o tempo do entregador acaba.
  useEffect(() => {
    if (!user) return;
    const t = setInterval(() => tickDispatch(), 2000);
    return () => clearInterval(t);
  }, [user?.id]);

  if (!user) return <Login appName={db.settings.appName} onLogin={(u) => setSession({ userId: u.id })} />;

  if (user.role === 'entregador') {
    const back = session?.adminId;
    return <CourierApp db={db} user={user} exitLabel={back ? 'Voltar ao ADM' : 'Sair'} onExit={() => setSession(back ? { userId: back } : null)} />;
  }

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
        {user.role === 'adm' && <AdminPanel db={db} userId={user.id} onImpersonate={(u: User) => setSession({ userId: u.id, adminId: user.id })} />}
        {user.role === 'dono' && <OwnerPanel db={db} role="dono" userId={user.id} />}
        {user.role === 'restaurante' && <RestaurantPanel db={db} user={user} />}
      </main>
    </div>
  );
}

function Login({ appName, onLogin }: { appName: string; onLogin: (u: User) => void }) {
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  return (
    <div className="login">
      <div className="brand">
        <img src="./icon.svg" alt="" />
        <h1>{appName}</h1>
        <p>Central de entregadores</p>
      </div>
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          const r = login(name, pin);
          if (typeof r === 'string') setErr(r);
          else onLogin(r);
        }}
      >
        <h4>Entrar</h4>
        <Field label="Usuário"><input autoCapitalize="none" autoComplete="username" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Senha"><input type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value)} /></Field>
        {err && <p className="error">{err}</p>}
        <button className="primary block big" type="submit">Entrar</button>
        <details className="small muted">
          <summary>Acessos de demonstração (senha 1234)</summary>
          adm · dono · lanchonete · pizzaria · acai · carlos · joao
        </details>
      </form>
    </div>
  );
}
