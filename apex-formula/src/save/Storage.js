/**
 * Armazenamento chave → documento, com três níveis: IndexedDB, localStorage e memória.
 * Navegação anônima e WebViews antigas podem bloquear os dois primeiros; o jogo continua, avisando que não vai salvar.
 *
 * Cada documento é gravado como { version, savedAt, data }. Quem lê informa a versão atual e as migrações.
 */
const DB_NAME = 'apex-formula';
const STORE = 'documents';

function requestToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function openIndexedDb() {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  const db = await requestToPromise(request);
  const run = (mode, action) =>
    new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      // Só confirma quando a transação termina: `onsuccess` do pedido ainda não garante gravação em disco.
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  return {
    kind: 'indexeddb',
    get: (key) => run('readonly', (s) => s.get(key)),
    set: (key, value) => run('readwrite', (s) => s.put(value, key)),
    remove: (key) => run('readwrite', (s) => s.delete(key)),
  };
}

function openLocalStorage() {
  const prefix = `${DB_NAME}:`;
  const probe = `${prefix}__probe`;
  localStorage.setItem(probe, '1');
  localStorage.removeItem(probe);
  return {
    kind: 'localstorage',
    get: async (key) => JSON.parse(localStorage.getItem(prefix + key) ?? 'null') ?? undefined,
    set: async (key, value) => localStorage.setItem(prefix + key, JSON.stringify(value)),
    remove: async (key) => localStorage.removeItem(prefix + key),
  };
}

export function createMemoryBackend() {
  const map = new Map();
  return {
    kind: 'memory',
    get: async (key) => map.get(key),
    set: async (key, value) => void map.set(key, structuredClone(value)),
    remove: async (key) => void map.delete(key),
  };
}

async function openBestBackend() {
  for (const open of [openIndexedDb, openLocalStorage]) {
    try {
      return await open();
    } catch {
      // Bloqueado neste navegador: tenta o próximo.
    }
  }
  return createMemoryBackend();
}

export class Storage {
  constructor(backend) {
    this.backend = backend;
  }

  static async open() {
    return new Storage(await openBestBackend());
  }

  get persistent() {
    return this.backend.kind !== 'memory';
  }

  /**
   * @param {string} key
   * @param {{ version: number, migrations?: Record<number, (data: any) => any> }} schema
   *   `migrations[n]` converte os dados da versão n para a n+1.
   * @returns {Promise<any | undefined>} undefined se não existir ou não puder ser lido com segurança
   */
  async load(key, { version, migrations = {} }) {
    const doc = await this.backend.get(key);
    if (!doc || typeof doc.version !== 'number') return undefined;
    // Salvo por uma versão mais nova do jogo: não arrisca interpretar errado.
    if (doc.version > version) return undefined;
    let data = doc.data;
    for (let v = doc.version; v < version; v += 1) {
      const migrate = migrations[v];
      if (!migrate) return undefined;
      data = migrate(data);
    }
    return data;
  }

  save(key, version, data) {
    return this.backend.set(key, { version, savedAt: Date.now(), data });
  }

  remove(key) {
    return this.backend.remove(key);
  }
}
