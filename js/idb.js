let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('pockets', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('blobs');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
function tx(mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction('blobs', mode);
    const req = fn(t.objectStore('blobs'));
    t.oncomplete = () => res(req && req.result);
    t.onerror = () => rej(t.error);
  }));
}
export const putBlob = (key, blob) => tx('readwrite', (s) => s.put(blob, key));
export const getBlob = (key) => tx('readonly', (s) => s.get(key));
export const delBlob = (key) => tx('readwrite', (s) => s.delete(key));
