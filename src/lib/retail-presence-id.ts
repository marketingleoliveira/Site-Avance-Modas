const DATABASE = "avance-retail-presence-v1";
const MAX_IDLE_MS = 30 * 60_000;
type Visitor = { id: string; updated: number };
let dbPromise: Promise<IDBDatabase> | undefined;

function database(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      let expired = false;
      const timer = window.setTimeout(() => {
        expired = true;
        reject(new Error("presence_storage_timeout"));
      }, 2500);
      request.onupgradeneeded = () => request.result.createObjectStore("keys");
      request.onerror = () => { clearTimeout(timer); reject(request.error); };
      request.onsuccess = () => {
        clearTimeout(timer);
        const db = request.result;
        if (expired) { db.close(); return; }
        db.onversionchange = () => { db.close(); dbPromise = undefined; };
        resolve(db);
      };
    }).catch(err => { dbPromise = undefined; throw err; });
  }
  return dbPromise;
}

export async function retailPresenceId(): Promise<string> {
  const db = await database();
  return new Promise<string>((resolve, reject) => {
    const tx = db.transaction("keys", "readwrite");
    const store = tx.objectStore("keys");
    let current: string;
    const timer = window.setTimeout(() => {
      try { tx.abort(); } catch { /* already stopped */ }
      reject(new Error("presence_storage_timeout"));
    }, 2500);
    const read = store.get("current");
    read.onsuccess = () => {
      const previous = read.result as Visitor | undefined;
      const updated = Date.now();
      if (previous && /^[0-9a-f]{32}$/.test(previous.id) &&
          updated >= previous.updated && updated - previous.updated < MAX_IDLE_MS) {
        current = previous.id;
      } else {
        current = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, "0")).join("");
      }
      store.put({ id: current, updated }, "current");
    };
    tx.oncomplete = () => { clearTimeout(timer); resolve(current); };
    tx.onabort = () => { clearTimeout(timer); reject(tx.error ?? new Error("presence_storage_aborted")); };
  });
}
