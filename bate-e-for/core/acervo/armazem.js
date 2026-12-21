// Armazém do acervo: chave-valor com várias "lojas", índices, escrita atômica em várias lojas,
// hash de integridade e compressão. Dois motores com a mesma interface:
//   - IndexedDB (no Quest / navegador): cresce até o espaço que o aparelho liberar, sem limite artificial.
//   - Memória (testes no Node).
// Todo registro tem `id`. Os ids de partida começam pela data, então a ordem dos ids já é cronológica.

export const LOJAS = {
  indice: [['fim', 'fim'], ['jogador', 'jogadores', true]],   // resumo leve de cada partida (para listar rápido)
  partidas: [],                                               // eventos completos (pesado, compactável)
  jogadores: [],                                              // cadastro + perfil permanente de cada jogador
  observacoes: [['jogador', 'jogador'], ['partida', 'partidaId']], // estatística de 1 jogador em 1 partida
  conhecimento: [['sobre', 'sobre'], ['tipo', 'tipo']],       // itens classificados (fato, hipótese, padrão, validado…)
  padroes: [],                                                // padrões de combinações por jogador
  estrategias: [['partida', 'partidaId']],                    // recomendações dadas e o que aconteceu
  backups: [['criado', 'criado']],
  meta: [],
};

// ---------- utilidades ----------
// JSON com chaves em ordem: o mesmo conteúdo sempre dá o mesmo texto (e o mesmo hash)
export function canonico(v) {
  if (Array.isArray(v)) return `[${v.map(canonico).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonico(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
export async function hash(v) {
  const txt = typeof v === 'string' ? v : canonico(v);
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
// hash do registro sem o próprio campo `hash`
export const hashRegistro = (r) => { const { hash: _h, ...resto } = r; return hash(resto); };
export async function selar(r) { return { ...r, hash: await hashRegistro(r) }; }
export async function confere(r) { return !!r && r.hash === (await hashRegistro(r)); }

const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export async function comprimir(texto) {
  if (typeof CompressionStream === 'undefined') return { fmt: 'json', dados: texto };
  const s = new Blob([texto]).stream().pipeThrough(new CompressionStream('gzip'));
  return { fmt: 'gzip64', dados: b64(await new Response(s).arrayBuffer()) };
}
export async function descomprimir(p) {
  if (p.fmt === 'json') return p.dados;
  const s = new Blob([deB64(p.dados)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).text();
}

// ---------- motor em memória ----------
export function armazemMemoria() {
  const lojas = Object.fromEntries(Object.keys(LOJAS).map((k) => [k, new Map()]));
  const st = { leituras: 0 }; // quantos registros foram lidos (para medir que não carregamos tudo)
  const copia = (x) => (x == null ? x : structuredClone(x));
  const campoDe = (loja, indice) => (LOJAS[loja].find((i) => i[0] === indice) || [])[1];
  return {
    tipo: 'memoria', st,
    async pegar(loja, id) { const r = lojas[loja].get(id); if (r) st.leituras++; return r ? copia(r) : null; },
    async escrever(ops) { for (const o of ops) { if (o.del != null) lojas[o.loja].delete(o.del); else lojas[o.loja].set(o.reg.id, copia(o.reg)); } },
    async colocar(loja, reg) { lojas[loja].set(reg.id, copia(reg)); },
    async apagar(loja, id) { lojas[loja].delete(id); },
    async listar(loja, { indice, valor, limite = Infinity, reverso = false } = {}) {
      let regs = [...lojas[loja].values()];
      if (indice) {
        const campo = campoDe(loja, indice);
        if (valor !== undefined) regs = regs.filter((r) => (Array.isArray(r[campo]) ? r[campo].includes(valor) : r[campo] === valor));
        else regs.sort((a, b) => (a[campo] < b[campo] ? -1 : a[campo] > b[campo] ? 1 : 0));
      }
      if (!indice || valor !== undefined) regs.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      if (reverso) regs.reverse();
      regs = regs.slice(0, limite);
      st.leituras += regs.length;
      return regs.map(copia);
    },
    async contar(loja) { return lojas[loja].size; },
    async limpar(loja) { lojas[loja].clear(); },
    async ids(loja) { return [...lojas[loja].keys()].sort(); },
  };
}

// ---------- motor IndexedDB ----------
export function armazemIDB(nome = 'bate-e-for-acervo', idb = globalThis.indexedDB) {
  const st = { leituras: 0 };
  const req = (r) => new Promise((ok, falha) => { r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
  const abrir = new Promise((ok, falha) => {
    const r = idb.open(nome, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const [loja, indices] of Object.entries(LOJAS)) {
        if (db.objectStoreNames.contains(loja)) continue;
        const os = db.createObjectStore(loja, { keyPath: 'id' });
        for (const [n, campo, multi] of indices) os.createIndex(n, campo, { multiEntry: !!multi });
      }
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
  const tx = async (lojas, modo) => (await abrir).transaction(lojas, modo);
  const fim = (t) => new Promise((ok, falha) => { t.oncomplete = () => ok(); t.onerror = () => falha(t.error); t.onabort = () => falha(t.error || new Error('transação abortada')); });
  return {
    tipo: 'indexeddb', st,
    async pegar(loja, id) { const r = await req((await tx(loja, 'readonly')).objectStore(loja).get(id)); if (r) st.leituras++; return r ?? null; },
    // várias lojas numa transação só: ou grava tudo, ou nada (protege contra fechamento no meio)
    async escrever(ops) {
      const t = await tx([...new Set(ops.map((o) => o.loja))], 'readwrite');
      for (const o of ops) { const os = t.objectStore(o.loja); if (o.del != null) os.delete(o.del); else os.put(o.reg); }
      await fim(t);
    },
    async colocar(loja, reg) { await this.escrever([{ loja, reg }]); },
    async apagar(loja, id) { await this.escrever([{ loja, del: id }]); },
    async listar(loja, { indice, valor, limite = Infinity, reverso = false } = {}) {
      const os = (await tx(loja, 'readonly')).objectStore(loja);
      const fonte = indice ? os.index(indice) : os;
      const faixa = valor !== undefined ? IDBKeyRange.only(valor) : null;
      const out = [];
      await new Promise((ok, falha) => {
        const c = fonte.openCursor(faixa, reverso ? 'prev' : 'next');
        c.onsuccess = () => { const cur = c.result; if (!cur || out.length >= limite) return ok(); out.push(cur.value); cur.continue(); };
        c.onerror = () => falha(c.error);
      });
      st.leituras += out.length;
      return out;
    },
    async contar(loja) { return req((await tx(loja, 'readonly')).objectStore(loja).count()); },
    async limpar(loja) { const t = await tx(loja, 'readwrite'); t.objectStore(loja).clear(); await fim(t); },
    async ids(loja) { return req((await tx(loja, 'readonly')).objectStore(loja).getAllKeys()); },
  };
}
