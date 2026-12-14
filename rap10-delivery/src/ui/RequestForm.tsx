import { useState } from 'react';
import type { CollectMethod, DB, DeliveryRequest, Platform, Stop } from '../types';
import { COLLECT_LABEL, PLATFORM_LABEL, READY_OPTIONS, centsToInput, courierPayFor, deliveryPrice, knownAddresses, money, onlyDigits, parseMoney, payRuleText, sumFees } from '../logic';
import { createRequest, uid } from '../store';
import { locateStops } from '../geocode';
import { Field } from './common';

/** Valores digitados ficam como texto até salvar (para o usuário poder digitar "7,5"). */
interface StopDraft {
  id: string;
  platform: Platform;
  orderCode: string;
  address: string;
  neighborhoodId: string;
  reference: string;
  customerName: string;
  customerPhone: string;
  fee: string; // só dono/ADM: valor digitado à mão (vazio = tabela)
  collect: CollectMethod;
  collectAmount: string;
  changeFor: string;
}

const blank = (platform: Platform = 'outro'): StopDraft => ({
  id: uid(), platform, orderCode: '', address: '', neighborhoodId: '', reference: '', customerName: '', customerPhone: '', fee: '', collect: 'nada', collectAmount: '', changeFor: '',
});

/** Copia uma parada antiga (botão "Chamar de novo"). Valor volta para a tabela. */
const fromStop = (s: Stop): StopDraft => ({
  ...blank(s.platform),
  address: s.address,
  neighborhoodId: s.neighborhoodId ?? '',
  reference: s.reference,
  customerName: s.customerName,
  customerPhone: s.customerPhone,
});

/**
 * Chamar um entregador: endereço(s) de entrega e valor.
 * `staff` = dono/ADM: podem mudar o valor da entrega e o pagamento do entregador.
 * O restaurante só escolhe o bairro; o valor vem da tabela do Rap10.
 */
export function RequestForm({ db, restaurantId: fixed, staff = false, template, onDone }: { db: DB; restaurantId?: string; staff?: boolean; template?: Stop[]; onDone: (r: DeliveryRequest) => void }) {
  const [restaurantId, setRestaurantId] = useState(fixed ?? '');
  const [stops, setStops] = useState<StopDraft[]>(() => (template?.length ? template.map(fromStop) : [blank()]));
  const [readyInMin, setReady] = useState(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [more, setMore] = useState<Record<string, boolean>>({});
  const [payInput, setPayInput] = useState(''); // vazio = regra das configurações

  const origin = db.restaurants.find((r) => r.id === restaurantId)?.neighborhoodId;
  const tableFee = (s: StopDraft) => deliveryPrice(db, origin, s.neighborhoodId || undefined);
  const known = restaurantId ? knownAddresses(db, restaurantId) : [];
  /** Endereço já usado antes: completa bairro, referência e cliente. */
  const setAddress = (i: number, address: string) => {
    const k = known.find((x) => x.address.toLowerCase() === address.trim().toLowerCase());
    const cur = stops[i];
    set(i, k ? { address, neighborhoodId: k.neighborhoodId ?? cur.neighborhoodId, reference: cur.reference || k.reference, customerName: cur.customerName || k.customerName, customerPhone: cur.customerPhone || k.customerPhone } : { address });
  };
  const set = (i: number, patch: Partial<StopDraft>) => setStops(stops.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const parsed: Stop[] = stops.map((s) => ({
    id: s.id,
    platform: s.platform,
    orderCode: s.orderCode.trim(),
    address: s.address.trim(),
    neighborhoodId: s.neighborhoodId || undefined,
    reference: s.reference.trim(),
    customerName: s.customerName.trim(),
    customerPhone: onlyDigits(s.customerPhone),
    fee: staff && s.fee.trim() ? parseMoney(s.fee) : tableFee(s),
    collect: s.collect,
    collectAmount: s.collect === 'nada' ? 0 : parseMoney(s.collectAmount),
    changeFor: s.collect === 'dinheiro' && parseMoney(s.changeFor) ? parseMoney(s.changeFor) : undefined,
  }));
  const total = sumFees(parsed);
  const rulePay = courierPayFor(parsed, db.settings);

  function submit() {
    setError('');
    if (!restaurantId) return setError('Escolha o restaurante');
    if (!db.settings.acceptingRequests) return setError('O Rap10 não está recebendo chamadas agora');
    for (const [i, s] of parsed.entries()) {
      const n = parsed.length > 1 ? ` (entrega ${i + 1})` : '';
      if (!s.address) return setError(`Informe o endereço${n}`);
      if (!staff && !s.neighborhoodId) return setError(`Escolha o bairro${n}`);
      if (!s.fee) return setError(staff ? `Informe o valor da entrega${n}` : `Bairro sem valor cadastrado${n}. Fale com o Rap10.`);
      if (staff && s.fee < db.settings.minFee) return setError(`Valor abaixo do mínimo de ${money(db.settings.minFee)}${n}`);
      if (s.collect !== 'nada' && !s.collectAmount) return setError(`Informe quanto o entregador deve cobrar${n}`);
      if (s.changeFor && s.changeFor < s.collectAmount) return setError(`O troco precisa ser maior que o valor a cobrar${n}`);
    }
    const req = createRequest({ restaurantId, stops: parsed, readyInMin, notes: notes.trim(), courierPay: staff && payInput.trim() ? parseMoney(payInput) : undefined });
    locateStops(db, req);
    onDone(req);
  }

  return (
    <div className="builder">
      <datalist id="known-addresses">{known.map((k) => <option key={k.id} value={k.address} />)}</datalist>
      {!db.settings.acceptingRequests && <p className="note bad">{db.settings.closedMessage || 'Chamadas pausadas pelo Rap10.'}</p>}
      {!fixed && (
        <Field label="Restaurante">
          <select value={restaurantId} onChange={(e) => setRestaurantId(e.target.value)}>
            <option value="">Escolha…</option>
            {db.restaurants.filter((r) => r.active).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </Field>
      )}

      {stops.map((s, i) => (
        <section className="card" key={s.id}>
          <div className="hero">
            <h4>{stops.length > 1 ? `Entrega ${i + 1}` : 'Para onde vai?'}</h4>
            {stops.length > 1 && <button className="ghost" onClick={() => setStops(stops.filter((_, k) => k !== i))}>remover</button>}
          </div>
          <Field label="Endereço de entrega (rua, número)" hint={known.length ? 'Endereços já usados aparecem como sugestão' : undefined}>
            <input list="known-addresses" value={s.address} onChange={(e) => setAddress(i, e.target.value)} />
          </Field>
          <div className="grid2">
            <Field label="Bairro">
              <select
                value={s.neighborhoodId}
                onChange={(e) => set(i, { neighborhoodId: e.target.value })}
              >
                <option value="">Escolha…</option>
                {db.neighborhoods.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
            </Field>
            {staff ? (
              <Field label="Valor da entrega (R$)" hint="Vazio = valor da tabela"><input inputMode="decimal" placeholder={tableFee(s) ? centsToInput(tableFee(s)) : '0,00'} value={s.fee} onChange={(e) => set(i, { fee: e.target.value })} /></Field>
            ) : (
              <Field label="Valor da entrega" hint="Definido pelo Rap10 conforme o bairro"><input readOnly className="readonly" value={s.neighborhoodId && tableFee(s) ? money(tableFee(s)) : '—'} /></Field>
            )}
          </div>
          <Field label="Pagamento do cliente">
            <select value={s.collect} onChange={(e) => set(i, { collect: e.target.value as CollectMethod })}>
              {(Object.keys(COLLECT_LABEL) as CollectMethod[]).map((c) => <option key={c} value={c}>{COLLECT_LABEL[c]}</option>)}
            </select>
          </Field>
          {s.collect !== 'nada' && (
            <div className="grid2">
              <Field label="Valor a cobrar (R$)"><input inputMode="decimal" value={s.collectAmount} onChange={(e) => set(i, { collectAmount: e.target.value })} /></Field>
              {s.collect === 'dinheiro' && <Field label="Troco para (R$)"><input inputMode="decimal" placeholder="Sem troco" value={s.changeFor} onChange={(e) => set(i, { changeFor: e.target.value })} /></Field>}
            </div>
          )}
          {more[s.id] ? (
            <>
              <Field label="Ponto de referência"><input value={s.reference} onChange={(e) => set(i, { reference: e.target.value })} /></Field>
              <div className="grid2">
                <Field label="Pedido veio do">
                  <select value={s.platform} onChange={(e) => set(i, { platform: e.target.value as Platform })}>
                    {(Object.keys(PLATFORM_LABEL) as Platform[]).map((p) => <option key={p} value={p}>{PLATFORM_LABEL[p]}</option>)}
                  </select>
                </Field>
                <Field label="Nº do pedido (opcional)"><input value={s.orderCode} onChange={(e) => set(i, { orderCode: e.target.value })} /></Field>
              </div>
              <div className="grid2">
                <Field label="Nome do cliente (opcional)"><input value={s.customerName} onChange={(e) => set(i, { customerName: e.target.value })} /></Field>
                <Field label="Telefone do cliente (opcional)"><input inputMode="tel" value={s.customerPhone} onChange={(e) => set(i, { customerPhone: e.target.value })} /></Field>
              </div>
            </>
          ) : (
            <button className="ghost" onClick={() => setMore({ ...more, [s.id]: true })}>+ Mais detalhes (cliente, nº do pedido, referência)</button>
          )}
        </section>
      ))}

      <button className="light block" onClick={() => setStops([...stops, blank(stops[stops.length - 1].platform)])}>+ Adicionar outra entrega na mesma rota</button>

      <section className="card">
        <Field label="Quando o entregador pode retirar?">
          <select value={readyInMin} onChange={(e) => setReady(Number(e.target.value))}>
            {READY_OPTIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <Field label="Observação para o entregador"><input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: levar bag térmica, 2 pizzas" /></Field>
      </section>

      <div className="summary">
        <div>{stops.length} entrega(s)</div>
        <div className="big">Valor da corrida <b>{money(total)}</b></div>
        {staff && (
          <Field label="Pagamento do entregador (R$)" hint={`Regra atual: ${payRuleText(db.settings)}. Deixe vazio para usar a regra.`}>
            <input inputMode="decimal" placeholder={centsToInput(rulePay)} value={payInput} onChange={(e) => setPayInput(e.target.value)} />
          </Field>
        )}
        {error && <p className="error">{error}</p>}
        <button className="primary block big" onClick={submit}>Chamar entregador</button>
      </div>
    </div>
  );
}
