import { openCacheDatabase } from './indexedDb';
// Offline cache for Quran recitation audio and tafsir text (IndexedDB).
// Audio blobs live in the 'qaudio' store, tafsir JSON maps in 'qtafsir'.
// Keys are plain strings the caller builds (see key helpers in OnlineQuran).

const DB_NAME = 'M360QuranDB';
const DB_VER  = 1;
const STORES  = ['qaudio', 'qtafsir'] as const;
export type QuranStore = typeof STORES[number];

function openDB(): Promise<IDBDatabase> {
  return openCacheDatabase(DB_NAME, STORES);
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror    = () => reject(tx.error);
    tx.onabort    = () => reject(tx.error ?? new Error('IDB aborted'));
  });
}

export async function saveBlob(store: QuranStore, key: string, blob: Blob): Promise<void> {
  const buffer = await blob.arrayBuffer();
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put({ buffer, type: blob.type }, key);
  return txDone(tx);
}

/** Returns a revocable object URL, or null if not cached. Caller revokes it. */
export async function getBlobUrl(store: QuranStore, key: string): Promise<string | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).get(key);
    req.onsuccess = () => {
      const v = req.result;
      if (!v) return resolve(null);
      if (v instanceof Blob) return resolve(URL.createObjectURL(v));
      if (v?.buffer instanceof ArrayBuffer) return resolve(URL.createObjectURL(new Blob([v.buffer], { type: v.type || 'audio/mpeg' })));
      resolve(null);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveJSON(store: QuranStore, key: string, data: unknown): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(data, key);
  return txDone(tx);
}

export async function getJSON<T = unknown>(store: QuranStore, key: string): Promise<T | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).get(key);
    req.onsuccess = () => resolve((req.result ?? null) as T | null);
    req.onerror   = () => reject(req.error);
  });
}

export async function hasKey(store: QuranStore, key: string): Promise<boolean> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getKey(key);
    req.onsuccess = () => resolve(req.result != null);
    req.onerror   = () => reject(req.error);
  });
}

export async function deleteByPrefix(store: QuranStore, prefix: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  await new Promise<void>((resolve, reject) => {
    const req = os.openKeyCursor();
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) return resolve();
      if (String(cur.key).startsWith(prefix)) os.delete(cur.key);
      cur.continue();
    };
    req.onerror = () => reject(req.error);
  });
  return txDone(tx);
}
