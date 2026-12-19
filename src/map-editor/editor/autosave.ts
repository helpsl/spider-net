// Draft storage in IndexedDB (maps with painted layers are too big for
// localStorage). One draft: the current map, in the same format as a saved file.

const DB_NAME = 'r20-editor'
const STORE = 'drafts'
const KEY = 'current'

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = tx.onabort = () => reject(tx.error ?? req.error)
    })
  } finally {
    db.close()
  }
}

export interface Draft { text: string; savedAt: number }

export const saveDraft = (text: string) => run('readwrite', s => s.put({ text, savedAt: Date.now() } satisfies Draft, KEY)).then(() => {})
export const loadDraft = () => run<Draft | undefined>('readonly', s => s.get(KEY)).then(d => d ?? null)
