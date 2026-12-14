import { useState } from 'react';
import type { DB } from '../types';
import { STATUS_LABEL, money, orderText } from '../logic';
import { Empty, OrderCard, WhatsButton, useTick } from './common';
import { OrderBuilder } from './OrderBuilder';

const MY = 'rap10.myOrders';
const myOrders = (): string[] => JSON.parse(localStorage.getItem(MY) ?? '[]');

/** Área do cliente: escolher restaurante, montar pedido e acompanhar. */
export function CustomerShop({ db, onBack }: { db: DB; onBack: () => void }) {
  useTick(15000);
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [mine, setMine] = useState<string[]>(myOrders);
  const r = db.restaurants.find((x) => x.id === restaurantId);
  const tracking = db.orders.filter((o) => mine.includes(o.id)).slice(0, 5);
  const list = db.restaurants.filter((x) => x.active).sort((a, b) => Number(b.open) - Number(a.open));

  return (
    <div className="app">
      <header className="top">
        <button className="ghost light-text" onClick={restaurantId ? () => setRestaurantId(null) : onBack}>←</button>
        <b>{r ? r.name : db.settings.appName}</b>
        <span />
      </header>
      <main>
        {!restaurantId && (
          <>
            {tracking.length > 0 && (
              <section>
                <h3 className="group">Meus pedidos</h3>
                {tracking.map((o) => (
                  <OrderCard key={o.id} order={o} db={db} showCustomer={false}>
                    <span className="small">{STATUS_LABEL[o.status]}</span>
                    {db.settings.ownerWhatsapp && <WhatsButton phone={db.settings.ownerWhatsapp} text={`Dúvida sobre o pedido:\n${orderText(o, db)}`} label="Falar com o Rap10" />}
                  </OrderCard>
                ))}
              </section>
            )}
            <h3 className="group">Restaurantes</h3>
            {!db.settings.acceptingOrders && <p className="note bad">Não estamos recebendo pedidos pelo app agora.</p>}
            {list.map((x) => (
              <button key={x.id} className={`shop ${x.open ? '' : 'off'}`} onClick={() => x.open && db.settings.acceptingOrders && setRestaurantId(x.id)}>
                <div className="logo">{x.name.slice(0, 1)}</div>
                <div>
                  <b>{x.name}</b>
                  <div className="muted small">{x.category} · {x.open ? `~${x.prepMinutes + 15} min` : 'Fechado'}</div>
                  <FromPrice db={db} restaurantId={x.id} />
                </div>
              </button>
            ))}
            {!list.length && <Empty>Nenhum restaurante cadastrado ainda.</Empty>}
          </>
        )}
        {r && (
          <OrderBuilder
            db={db}
            restaurantId={r.id}
            mode="cliente"
            onDone={(o) => {
              const next = [o.id, ...mine].slice(0, 20);
              localStorage.setItem(MY, JSON.stringify(next));
              setMine(next);
              setRestaurantId(null);
            }}
          />
        )}
      </main>
    </div>
  );
}

function FromPrice({ db, restaurantId }: { db: DB; restaurantId: string }) {
  const prices = db.menu.filter((m) => m.restaurantId === restaurantId && m.available).map((m) => m.price);
  return prices.length ? <div className="muted small">a partir de {money(Math.min(...prices))}</div> : null;
}
