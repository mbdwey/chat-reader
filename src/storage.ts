const DB_NAME = 'chatreader'
const STORE = 'kv'

let dbPromise: Promise<IDBDatabase> | undefined

function openDB(): Promise<IDBDatabase> {
  return (dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }))
}

async function get<T>(key: string): Promise<T | undefined> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function set(key: string, value: unknown): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

async function del(key: IDBValidKey | IDBKeyRange): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).delete(key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/** Remove everything the app has stored in this browser. */
export async function clearAll(): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).clear()
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

export type SavedFile = { name: string; text: string }

export const saveFile = (file: SavedFile) => set('file', file)
export const loadFile = () => get<SavedFile>('file')
export const clearFile = () => del('file')
export const saveScroll = (pos: number) => set('scroll', pos)
export const loadScroll = () => get<number>('scroll')
export const saveAttachments = (files: File[]) =>
  Promise.all(files.map((f) => set(`att:${f.name}`, f)))
export const loadAttachment = (name: string) => get<Blob>(`att:${name}`)
export const clearAttachments = () =>
  del(IDBKeyRange.bound('att:', 'att:\uffff'))
export const saveBookmarks = (ids: string[]) => set('bookmarks', ids)
export const loadBookmarks = () => get<string[]>('bookmarks')
