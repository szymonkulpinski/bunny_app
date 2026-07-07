export interface Trophy {
  id?: number;
  ts: number; // epoch ms when caught
  points: number;
  blob: Blob; // jpeg of the frozen frame with the basket composited
}

const DB_NAME = 'bunny-hunt';
const STORE = 'trophies';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    tx.oncomplete = () => db.close();
  });
}

export function saveTrophy(t: Trophy): Promise<IDBValidKey> {
  return withStore('readwrite', (s) => s.add(t));
}

export function listTrophies(): Promise<Trophy[]> {
  return withStore('readonly', (s) => s.getAll() as IDBRequest<Trophy[]>);
}

export async function clearTrophies(): Promise<void> {
  await withStore('readwrite', (s) => s.clear());
}
