import { useState } from 'react';
import type { Audience, DB, Settlement } from '../types';
import { AUDIENCE_LABEL, balances, centsToInput, dateTime, money, parseMoney } from '../logic';
import { addNotice, addSettlement, deleteNotice, deleteSettlement, setNoticeActive } from '../store';
import { Empty, Field, Modal, Stat, Toggle, WhatsButton } from './common';

/** Dono: acerto de contas com restaurantes (recebimentos) e entregadores (pagamentos). */
export function Finance({ db }: { db: DB }) {
  const [launch, setLaunch] = useState<{ kind: Settlement['kind']; partyId: string; name: string; suggested: number } | null>(null);
  const [showAll, setShowAll] = useState(false);
  const b = balances(db);
  const toReceive = b.restaurants.reduce((s, x) => s + Math.max(0, x.balance), 0);
  const toPay = b.couriers.reduce((s, x) => s + Math.max(0, x.balance), 0);
  const name = (x: Settlement) =>
    x.kind === 'pagamento_entregador' ? db.couriers.find((c) => c.id === x.partyId)?.name : db.restaurants.find((r) => r.id === x.partyId)?.name;

  return (
    <div>
      <div className="stats">
        <Stat label="A receber dos restaurantes" value={money(toReceive)} />
        <Stat label="A pagar aos entregadores" value={money(toPay)} />
        <Stat label="Saldo previsto do Rap10" value={money(toReceive - toPay)} />
      </div>
      <p className="muted small">Saldos de todas as corridas concluídas, descontando os acertos já lançados abaixo.</p>

      <h3 className="group">Restaurantes</h3>
      <div className="scroll-x"><table>
        <thead><tr><th>Restaurante</th><th>Total</th><th>Acertado</th><th>Saldo</th><th></th></tr></thead>
        <tbody>
          {b.restaurants.filter((x) => x.owed || x.received).map((x) => (
            <tr key={x.id}>
              <td>{x.name}</td>
              <td>{money(x.owed)}</td>
              <td>{money(x.received)}</td>
              <td><b className={x.balance < 0 ? 'error' : ''}>{x.balance >= 0 ? money(x.balance) : `receber ${money(-x.balance)}`}</b></td>
              <td className="row">
                <button className="light" onClick={() => setLaunch({ kind: 'recebimento_restaurante', partyId: x.id, name: x.name, suggested: Math.max(0, x.balance) })}>Recebi</button>
                {x.balance > 0 && <WhatsButton phone={x.phone} text={`Olá, ${x.name}! Seu saldo com o ${db.settings.appName} é de ${money(x.balance)}.`} label="Cobrar" />}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {!b.restaurants.some((x) => x.owed || x.received) && <Empty>Sem valores ainda.</Empty>}

      <h3 className="group">Entregadores</h3>
      <div className="scroll-x"><table>
        <thead><tr><th>Entregador</th><th>Ganhou</th><th>Pago</th><th>A pagar</th><th></th></tr></thead>
        <tbody>
          {b.couriers.filter((x) => x.earned || x.paid).map((x) => (
            <tr key={x.id}>
              <td>{x.name}</td>
              <td>{money(x.earned)}</td>
              <td>{money(x.paid)}</td>
              <td><b>{money(x.balance)}</b></td>
              <td className="row">
                <button className="light" onClick={() => setLaunch({ kind: 'pagamento_entregador', partyId: x.id, name: x.name, suggested: Math.max(0, x.balance) })}>Paguei</button>
                {x.balance > 0 && <WhatsButton phone={x.phone} text={`Olá, ${x.name}! Seu pagamento de ${money(x.balance)} do ${db.settings.appName} foi feito.`} label="Avisar" />}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>
      {!b.couriers.some((x) => x.earned || x.paid) && <Empty>Sem valores ainda.</Empty>}

      <h3 className="group">Lançamentos</h3>
      {!db.settlements.length && <Empty>Nenhum acerto lançado.</Empty>}
      {db.settlements.slice(0, showAll ? undefined : 20).map((x) => (
        <div className="menu-row card" key={x.id}>
          <div>
            <b>{x.kind === 'pagamento_entregador' ? '↗ Pago a' : '↙ Recebido de'} {name(x) ?? '?'}</b>
            <div className="muted small">{dateTime(x.at)}{x.note && ` · ${x.note}`}</div>
          </div>
          <div className="row">
            <b>{money(x.amount)}</b>
            <button className="ghost" onClick={() => { if (confirm('Apagar este lançamento?')) deleteSettlement(x.id); }}>✕</button>
          </div>
        </div>
      ))}
      {db.settlements.length > 20 && !showAll && <button className="ghost" onClick={() => setShowAll(true)}>Ver todos</button>}

      {launch && <LaunchModal launch={launch} onClose={() => setLaunch(null)} />}
    </div>
  );
}

function LaunchModal({ launch, onClose }: { launch: { kind: Settlement['kind']; partyId: string; name: string; suggested: number }; onClose: () => void }) {
  const [amount, setAmount] = useState(centsToInput(launch.suggested));
  const [note, setNote] = useState('');
  const pay = launch.kind === 'pagamento_entregador';
  return (
    <Modal title={pay ? `Pagamento para ${launch.name}` : `Recebimento de ${launch.name}`} onClose={onClose}>
      <Field label="Valor (R$)"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Observação"><input value={note} placeholder="Ex.: Pix, semana 1 a 7" onChange={(e) => setNote(e.target.value)} /></Field>
      <button
        className="primary block"
        onClick={() => {
          const v = parseMoney(amount);
          if (!v) return alert('Informe o valor');
          addSettlement({ kind: launch.kind, partyId: launch.partyId, amount: v, note: note.trim() });
          onClose();
        }}
      >
        Lançar
      </button>
    </Modal>
  );
}

/** Dono: avisos que aparecem no topo do app de restaurantes e/ou entregadores. */
export function Notices({ db }: { db: DB }) {
  const [text, setText] = useState('');
  const [aud, setAud] = useState<Audience>('todos');
  return (
    <div>
      <section className="card">
        <Field label="Novo aviso" hint="Aparece em destaque no topo do app até você desativar.">
          <textarea rows={2} value={text} placeholder="Ex.: Hoje fechamos às 22h. Chuva forte: entregas podem atrasar." onChange={(e) => setText(e.target.value)} />
        </Field>
        <div className="row">
          <select value={aud} onChange={(e) => setAud(e.target.value as Audience)}>
            {(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => <option key={a} value={a}>Para: {AUDIENCE_LABEL[a]}</option>)}
          </select>
          <button className="primary" onClick={() => { if (!text.trim()) return; addNotice(text.trim(), aud); setText(''); }}>Publicar</button>
        </div>
      </section>
      {!db.notices.length && <Empty>Nenhum aviso publicado.</Empty>}
      {db.notices.map((n) => (
        <section className={`card ${n.active ? '' : 'off'}`} key={n.id}>
          <div>{n.text}</div>
          <div className="muted small">Para {AUDIENCE_LABEL[n.audience].toLowerCase()} · {dateTime(n.at)}</div>
          <div className="actions">
            <Toggle on={n.active} onChange={(v) => setNoticeActive(n.id, v)} label={n.active ? 'Ativo' : 'Desativado'} />
            <button className="ghost" onClick={() => { if (confirm('Apagar aviso?')) deleteNotice(n.id); }}>Apagar</button>
          </div>
        </section>
      ))}
    </div>
  );
}
