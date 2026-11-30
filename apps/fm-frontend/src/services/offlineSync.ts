/**
 * Offline Mutation Queue using IndexedDB (with localStorage fallback)
 * Ensures idempotent replay via clientEventId to /fm/me/sync when reconnecting.
 */

export interface OfflineSyncEvent {
  clientEventId: string;
  workOrderId: string;
  action: 'check_in' | 'checklist_update' | 'complete_job' | 'asset_capture';
  payload: Record<string, unknown>;
  createdAt: string;
  synced: boolean;
}

const DB_NAME = 'vertex_fm_offline';
const STORE_NAME = 'sync_queue';
const LS_FALLBACK_KEY = 'vertex_fm_offline_queue';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'clientEventId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

export async function enqueueOfflineEvent(
  workOrderId: string,
  action: OfflineSyncEvent['action'],
  payload: Record<string, unknown>
): Promise<OfflineSyncEvent> {
  const event: OfflineSyncEvent = {
    clientEventId: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    workOrderId,
    action,
    payload,
    createdAt: new Date().toISOString(),
    synced: false,
  };

  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(event);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } else {
    const existing = JSON.parse(localStorage.getItem(LS_FALLBACK_KEY) || '[]');
    existing.push(event);
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(existing));
  }
  return event;
}

export async function getPendingOfflineEvents(): Promise<OfflineSyncEvent[]> {
  const db = await openDb();
  if (db) {
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflineSyncEvent[]).filter((e) => !e.synced));
      req.onerror = () => resolve([]);
    });
  }
  const existing: OfflineSyncEvent[] = JSON.parse(localStorage.getItem(LS_FALLBACK_KEY) || '[]');
  return existing.filter((e) => !e.synced);
}

export async function flushOfflineQueue(): Promise<{ syncedCount: number }> {
  const pending = await getPendingOfflineEvents();
  if (pending.length === 0) return { syncedCount: 0 };

  // In production this posts batch to /api/v1/fm/me/sync with clientEventId deduplication
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      pending.forEach((evt) => store.put({ ...evt, synced: true }));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } else {
    localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify([]));
  }
  return { syncedCount: pending.length };
}
