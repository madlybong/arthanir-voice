import type { LedgerEntry } from './orchestrator'

const DB_NAME = 'arthanir_voice_db'
const STORE_NAME = 'ledger_entries'
const DB_VERSION = 1
const LS_FALLBACK_KEY = 'arthanir_voice_ledger_v1'

export interface PersistedLedgerEntry extends Omit<LedgerEntry, 'audioUrl'> {
  audioDataUrl: string
}

export async function blobUrlToDataUrl(blobUrl: string): Promise<string> {
  if (blobUrl.startsWith('data:')) return blobUrl
  try {
    const resp = await fetch(blobUrl)
    const blob = await resp.blob()
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '')
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  } catch {
    return ''
  }
}

function openLedgerIdb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function loadPersistedLedger(): Promise<LedgerEntry[] | null> {
  const db = await openLedgerIdb()
  if (db) {
    const items = await new Promise<PersistedLedgerEntry[] | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const store = tx.objectStore(STORE_NAME)
      const req = store.getAll()
      req.onsuccess = () => resolve((req.result as PersistedLedgerEntry[]) ?? null)
      req.onerror = () => resolve(null)
    })
    db.close()
    if (items && items.length > 0) {
      return items
        .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
        .map(({ audioDataUrl, ...rest }) => ({
          ...rest,
          audioUrl: audioDataUrl,
        }))
    }
  }

  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(LS_FALLBACK_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedLedgerEntry[]
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(({ audioDataUrl, ...rest }) => ({
            ...rest,
            audioUrl: audioDataUrl,
          }))
        }
      }
    } catch {
      // Ignore storage quota or parse errors
    }
  }

  return null
}

export async function savePersistedLedger(entries: LedgerEntry[]): Promise<void> {
  const serialized: PersistedLedgerEntry[] = await Promise.all(
    entries.map(async ({ audioUrl, ...rest }) => ({
      ...rest,
      audioDataUrl: await blobUrlToDataUrl(audioUrl),
    })),
  )

  const db = await openLedgerIdb()
  if (db) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      store.clear()
      for (const row of serialized) {
        store.put(row)
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    db.close()
  }

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(serialized.slice(0, 25)))
    } catch {
      // Ignore localStorage quota limits when IndexedDB succeeded
    }
  }
}

export async function clearPersistedLedger(): Promise<void> {
  const db = await openLedgerIdb()
  if (db) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).clear()
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    db.close()
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(LS_FALLBACK_KEY)
  }
}
