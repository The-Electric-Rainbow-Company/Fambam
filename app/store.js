// Working copy in this browser (IndexedDB). A convenience only: Export is the real backup.
// Every call is guarded, because private browsing or cleared site data can make storage unavailable.
const DB = 'fambam', STORE = 'work', KEY = 'current';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveWork(record) {
  try {
    const db = await open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ ...record, savedAt: new Date().toISOString() }, KEY);
      tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    });
    return true;
  } catch { return false; }
}

export async function loadWork() {
  try {
    const db = await open();
    return await new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result ?? null); req.onerror = () => reject(req.error);
    });
  } catch { return null; }
}

export async function clearWork() {
  try {
    const db = await open();
    await new Promise(resolve => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(KEY); tx.oncomplete = resolve; tx.onerror = resolve; });
  } catch { /* nothing to clear */ }
}
