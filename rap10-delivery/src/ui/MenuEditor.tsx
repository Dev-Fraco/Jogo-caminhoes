import { useState } from 'react';
import type { DB, MenuItem } from '../types';
import { centsToInput, money, parseMoney } from '../logic';
import { deleteMenuItem, saveMenuItem, uid } from '../store';
import { Empty, Field, Modal, Toggle } from './common';

export function MenuEditor({ db, restaurantId }: { db: DB; restaurantId: string }) {
  const [edit, setEdit] = useState<MenuItem | null>(null);
  const items = db.menu.filter((m) => m.restaurantId === restaurantId);
  const categories = [...new Set(items.map((m) => m.category))];
  const blank = (): MenuItem => ({ id: uid(), restaurantId, name: '', description: '', category: categories[0] ?? 'Lanches', price: 0, available: true });

  return (
    <div>
      <button className="primary" onClick={() => setEdit(blank())}>+ Novo item</button>
      {!items.length && <Empty>Nenhum item no cardápio ainda.</Empty>}
      {categories.map((cat) => (
        <section key={cat} className="card">
          <h4>{cat}</h4>
          {items.filter((m) => m.category === cat).map((m) => (
            <div className={`menu-row ${m.available ? '' : 'off'}`} key={m.id}>
              <div onClick={() => setEdit(m)} style={{ cursor: 'pointer', flex: 1 }}>
                <b>{m.name}</b> — {money(m.price)}
                {m.description && <div className="muted small">{m.description}</div>}
              </div>
              <Toggle on={m.available} onChange={(v) => saveMenuItem({ ...m, available: v })} label={m.available ? 'Disponível' : 'Esgotado'} />
            </div>
          ))}
        </section>
      ))}
      {edit && <MenuItemForm item={edit} categories={categories} onClose={() => setEdit(null)} />}
    </div>
  );
}

function MenuItemForm({ item, categories, onClose }: { item: MenuItem; categories: string[]; onClose: () => void }) {
  const [m, setM] = useState(item);
  const [price, setPrice] = useState(item.price ? centsToInput(item.price) : '');
  const [err, setErr] = useState('');
  return (
    <Modal title={item.name ? 'Editar item' : 'Novo item'} onClose={onClose}>
      <Field label="Nome"><input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} /></Field>
      <Field label="Descrição"><input value={m.description} onChange={(e) => setM({ ...m, description: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Categoria">
          <input list="cats" value={m.category} onChange={(e) => setM({ ...m, category: e.target.value })} />
          <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label="Preço (R$)"><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" /></Field>
      </div>
      <Toggle on={m.available} onChange={(v) => setM({ ...m, available: v })} label="Disponível" />
      {err && <p className="error">{err}</p>}
      <div className="row">
        <button
          className="primary"
          onClick={() => {
            if (!m.name.trim() || !m.category.trim()) return setErr('Preencha nome e categoria');
            if (!parseMoney(price)) return setErr('Informe o preço');
            saveMenuItem({ ...m, name: m.name.trim(), category: m.category.trim(), price: parseMoney(price) });
            onClose();
          }}
        >
          Salvar
        </button>
        {item.name && (
          <button className="danger" onClick={() => { if (confirm(`Remover ${item.name}?`)) { deleteMenuItem(item.id); onClose(); } }}>
            Remover
          </button>
        )}
      </div>
    </Modal>
  );
}
