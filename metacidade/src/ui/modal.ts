/** Formulários HTML (só fora do VR): endereço, dados da loja, edição de produto. */
export interface Field { key: string; label: string; value: string; type?: 'text' | 'number' | 'textarea'; placeholder?: string }

export function openForm(title: string, fields: Field[], submit = 'Salvar', note = ''): Promise<Record<string, string> | null> {
  document.exitPointerLock?.();
  const el = document.getElementById('modal')!;
  el.classList.remove('hidden');
  el.innerHTML = '';
  const card = document.createElement('form');
  card.className = 'card form';
  const h = document.createElement('h2'); h.textContent = title; card.appendChild(h);
  if (note) { const p = document.createElement('p'); p.className = 'small'; p.textContent = note; card.appendChild(p); }
  const err = document.createElement('p'); err.className = 'error';
  for (const f of fields) {
    const lab = document.createElement('label'); lab.textContent = f.label;
    const inp = f.type === 'textarea' ? document.createElement('textarea') : document.createElement('input');
    if (inp instanceof HTMLInputElement) inp.type = f.type === 'number' ? 'number' : 'text';
    if (inp instanceof HTMLInputElement && f.type === 'number') inp.step = 'any';
    inp.name = f.key; inp.value = f.value; inp.placeholder = f.placeholder ?? '';
    lab.appendChild(inp); card.appendChild(lab);
  }
  card.appendChild(err);
  const row = document.createElement('div'); row.className = 'row';
  const ok = document.createElement('button'); ok.type = 'submit'; ok.textContent = submit;
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancelar'; cancel.className = 'ghost';
  row.append(ok, cancel); card.appendChild(row);
  el.appendChild(card);
  (card.querySelector('input,textarea') as HTMLElement | null)?.focus();
  return new Promise((resolve) => {
    const close = (v: Record<string, string> | null) => { el.classList.add('hidden'); el.innerHTML = ''; resolve(v); };
    cancel.onclick = () => close(null);
    card.onsubmit = (e) => {
      e.preventDefault();
      const out: Record<string, string> = {};
      for (const f of fields) out[f.key] = (card.elements.namedItem(f.key) as HTMLInputElement).value;
      close(out);
    };
    (card as any).showError = (m: string) => { err.textContent = m; };
  });
}

export function toast(msg: string) {
  const el = document.getElementById('info')!;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout((toast as any).t);
  (toast as any).t = setTimeout(() => el.classList.remove('show'), 3500);
}
