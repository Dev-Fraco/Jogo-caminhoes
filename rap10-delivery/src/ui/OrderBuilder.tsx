import { useMemo, useState } from 'react';
import type { DB, Order, OrderItem, OrderSource, Payment } from '../types';
import { PAYMENT_LABEL, SOURCE_LABEL, calcTotals, centsToInput, money, onlyDigits, parseMoney } from '../logic';
import { createOrder } from '../store';
import { Field } from './common';

/**
 * Montar pedido. Usado por:
 *  - restaurante / dono: registrar pedido que chegou pelo WhatsApp ou telefone (mode 'staff');
 *  - cliente: fazer pedido pelo app (mode 'cliente').
 */
export function OrderBuilder({ db, restaurantId: fixedRestaurant, mode, onDone }: { db: DB; restaurantId?: string; mode: 'staff' | 'cliente'; onDone: (o: Order) => void }) {
  const staff = mode === 'staff';
  const [restaurantId, setRestaurantId] = useState(fixedRestaurant ?? '');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [extras, setExtras] = useState<OrderItem[]>([]);
  const [extraName, setExtraName] = useState('');
  const [extraPrice, setExtraPrice] = useState('');
  const [customerName, setName] = useState('');
  const [customerPhone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [reference, setReference] = useState('');
  const [neighborhoodId, setNeighborhood] = useState('');
  const [feeOverride, setFeeOverride] = useState<string | null>(null);
  const [payment, setPayment] = useState<Payment>('pix');
  const [changeFor, setChangeFor] = useState('');
  const [notes, setNotes] = useState('');
  const [source, setSource] = useState<OrderSource>(staff ? 'whatsapp' : 'app');
  const [error, setError] = useState('');

  const restaurant = db.restaurants.find((r) => r.id === restaurantId);
  const menu = db.menu.filter((m) => m.restaurantId === restaurantId && (staff || m.available));
  const categories = [...new Set(menu.map((m) => m.category))];
  const neighborhood = db.neighborhoods.find((n) => n.id === neighborhoodId);
  const deliveryFee = feeOverride !== null ? parseMoney(feeOverride) : neighborhood?.fee ?? 0;

  const items: OrderItem[] = useMemo(
    () => [
      ...Object.entries(cart)
        .filter(([, q]) => q > 0)
        .map(([id, qty]) => {
          const m = db.menu.find((x) => x.id === id)!;
          return { menuItemId: id, name: m.name, price: m.price, qty };
        }),
      ...extras,
    ],
    [cart, extras, db.menu],
  );
  const { subtotal, total } = calcTotals(items, deliveryFee);

  const inc = (id: string, d: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }));

  function submit() {
    setError('');
    if (!restaurant) return setError('Escolha o restaurante');
    if (!staff && (!restaurant.open || !db.settings.acceptingOrders)) return setError('Este restaurante está fechado agora');
    if (!items.length) return setError('Adicione pelo menos um item');
    if (!customerName.trim()) return setError('Informe o nome do cliente');
    if (!staff && onlyDigits(customerPhone).length < 10) return setError('Informe um telefone/WhatsApp com DDD');
    if (!address.trim()) return setError('Informe o endereço');
    if (!neighborhoodId && !staff) return setError('Escolha o bairro');
    const change = parseMoney(changeFor);
    if (payment === 'dinheiro' && change && change < total) return setError('O troco precisa ser maior que o total');
    const o = createOrder({
      restaurantId,
      customerName: customerName.trim(),
      customerPhone: onlyDigits(customerPhone),
      address: address.trim(),
      reference: reference.trim(),
      neighborhoodId: neighborhoodId || undefined,
      deliveryFee,
      items,
      payment,
      changeFor: payment === 'dinheiro' && change ? change : undefined,
      notes: notes.trim(),
      source,
    });
    onDone(o);
  }

  return (
    <div className="builder">
      {!fixedRestaurant && (
        <Field label="Restaurante">
          <select value={restaurantId} onChange={(e) => { setRestaurantId(e.target.value); setCart({}); }}>
            <option value="">Escolha…</option>
            {db.restaurants.filter((r) => r.active).map((r) => (
              <option key={r.id} value={r.id}>{r.name}{r.open ? '' : ' (fechado)'}</option>
            ))}
          </select>
        </Field>
      )}

      {restaurant && (
        <section className="card">
          <h4>Itens</h4>
          {categories.map((cat) => (
            <div key={cat}>
              <div className="cat">{cat}</div>
              {menu.filter((m) => m.category === cat).map((m) => (
                <div className={`menu-row ${m.available ? '' : 'off'}`} key={m.id}>
                  <div>
                    <b>{m.name}</b> {!m.available && <span className="muted small">(esgotado)</span>}
                    {m.description && <div className="muted small">{m.description}</div>}
                    <div>{money(m.price)}</div>
                  </div>
                  <div className="qty">
                    {cart[m.id] ? <button onClick={() => inc(m.id, -1)}>−</button> : null}
                    {cart[m.id] ? <b>{cart[m.id]}</b> : null}
                    <button onClick={() => inc(m.id, 1)}>+</button>
                  </div>
                </div>
              ))}
            </div>
          ))}
          {!menu.length && <p className="muted">Cardápio vazio.</p>}
          {staff && (
            <div className="row">
              <input placeholder="Item avulso (ex.: Marmita especial)" value={extraName} onChange={(e) => setExtraName(e.target.value)} />
              <input placeholder="Preço" inputMode="decimal" style={{ maxWidth: 90 }} value={extraPrice} onChange={(e) => setExtraPrice(e.target.value)} />
              <button
                className="light"
                onClick={() => {
                  if (!extraName.trim() || !parseMoney(extraPrice)) return;
                  setExtras([...extras, { name: extraName.trim(), price: parseMoney(extraPrice), qty: 1 }]);
                  setExtraName('');
                  setExtraPrice('');
                }}
              >
                Adicionar
              </button>
            </div>
          )}
          {extras.map((x, i) => (
            <div key={i} className="menu-row">
              <span>1x {x.name} — {money(x.price)}</span>
              <button className="ghost" onClick={() => setExtras(extras.filter((_, k) => k !== i))}>remover</button>
            </div>
          ))}
        </section>
      )}

      {restaurant && (
        <section className="card">
          <h4>Cliente e entrega</h4>
          <div className="grid2">
            <Field label="Nome"><input value={customerName} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="WhatsApp / telefone"><input inputMode="tel" placeholder="(00) 00000-0000" value={customerPhone} onChange={(e) => setPhone(e.target.value)} /></Field>
          </div>
          <Field label="Endereço (rua, número)"><input value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
          <div className="grid2">
            <Field label="Bairro">
              <select value={neighborhoodId} onChange={(e) => { setNeighborhood(e.target.value); setFeeOverride(null); }}>
                <option value="">Escolha…</option>
                {db.neighborhoods.map((n) => (
                  <option key={n.id} value={n.id}>{n.name} — {money(n.fee)}</option>
                ))}
              </select>
            </Field>
            <Field label="Ponto de referência"><input value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          </div>
          {staff && (
            <div className="grid2">
              <Field label="Taxa de entrega"><input inputMode="decimal" value={feeOverride ?? centsToInput(deliveryFee)} onChange={(e) => setFeeOverride(e.target.value)} /></Field>
              <Field label="Pedido veio por">
                <select value={source} onChange={(e) => setSource(e.target.value as OrderSource)}>
                  {(['whatsapp', 'telefone', 'balcao'] as OrderSource[]).map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
                </select>
              </Field>
            </div>
          )}
          <div className="grid2">
            <Field label="Pagamento">
              <select value={payment} onChange={(e) => setPayment(e.target.value as Payment)}>
                {(Object.keys(PAYMENT_LABEL) as Payment[]).map((p) => <option key={p} value={p}>{PAYMENT_LABEL[p]}</option>)}
              </select>
            </Field>
            {payment === 'dinheiro' && (
              <Field label="Troco para quanto?"><input inputMode="decimal" placeholder="Sem troco" value={changeFor} onChange={(e) => setChangeFor(e.target.value)} /></Field>
            )}
          </div>
          <Field label="Observações"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ex.: sem cebola, campainha quebrada…" /></Field>
        </section>
      )}

      {restaurant && (
        <div className="summary">
          <div>Produtos <b>{money(subtotal)}</b></div>
          <div>Entrega <b>{money(deliveryFee)}</b></div>
          <div className="big">Total <b>{money(total)}</b></div>
          {error && <p className="error">{error}</p>}
          <button className="primary block" onClick={submit}>{staff ? 'Registrar pedido' : 'Confirmar pedido'}</button>
        </div>
      )}
    </div>
  );
}
