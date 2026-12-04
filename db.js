// Banco do celular (IndexedDB "campo-ace", versão 3: + marcadores do mapa). Os dados da v1 ficam guardados em v1_linhas e v1_quarts, nunca apagados.
export const V2 = { bairros: 'id', quarteiroes: 'id', imoveis: 'id', visitas: 'id', situacoes: 'key', marcadores: 'id' };
let db;

export const abrir = () => new Promise((ok, err) => {
  const r = indexedDB.open('campo-ace', 3);
  r.onupgradeneeded = e => {
    const d = r.result, t = r.transaction;
    if (e.oldVersion < 1) {
      // instalação nova: cria o formato da v1 e segue o mesmo caminho da atualização
      for (const [s, k] of Object.entries({ visitas: 'id', quarts: 'key', dias: 'data', meta: 'k' })) d.createObjectStore(s, { keyPath: k });
    }
    if (e.oldVersion < 2) {
      t.objectStore('visitas').name = 'v1_linhas';
      t.objectStore('quarts').name = 'v1_quarts';
    }
    for (const [s, k] of Object.entries(V2)) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: k });
  };
  r.onsuccess = () => { db = r.result; ok(); };
  r.onerror = () => err(r.error);
  r.onblocked = () => err(new Error('Feche o Campo ACE nas outras abas e abra de novo.'));
});

const tx = (stores, mode, fn) => new Promise((ok, err) => {
  const t = db.transaction(stores, mode);
  let req;
  try { req = fn(t); } catch (e) { t.abort(); return err(e); } // sem abort, o que já foi limpo seria gravado
  t.oncomplete = () => ok(req?.result);
  t.onerror = t.onabort = () => err(t.error);
});

export const getAll = s => tx(s, 'readonly', t => t.objectStore(s).getAll());
export const put = (s, obj) => tx(s, 'readwrite', t => t.objectStore(s).put(obj));
export const putMany = (s, objs) => tx(s, 'readwrite', t => { for (const o of objs) t.objectStore(s).put(o); });
export const del = (s, key) => tx(s, 'readwrite', t => t.objectStore(s).delete(key));

// Restaurar backup: limpa e regrava os stores v2 e os dias numa transação só; meta só recebe put (mantém migradoV1).
export function substituirTudo(dados) {
  const lista = [...Object.keys(V2), 'dias'];
  return tx([...lista, 'meta'], 'readwrite', t => {
    for (const s of lista) {
      t.objectStore(s).clear();
      for (const o of dados[s] || []) t.objectStore(s).put(o);
    }
    for (const m of dados.meta || []) t.objectStore('meta').put(m);
  });
}
