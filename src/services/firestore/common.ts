import { Timestamp } from 'firebase/firestore';
import {
  OperationType,
  handleFirestoreError,
  isOfflineFirestoreError,
  waitForFirestorePendingWrites,
} from '../../firebase';
import {
  OfflineMutationSpec,
  enqueueOfflineMutation,
  getOfflineMutationQueue,
  loadStoredUserDocIdSync,
  removeOfflineMutation,
  replayOfflineMutations,
  saveStoredUserDocId,
} from '../offlineStore';

export type CloudSyncState = 'synced' | 'syncing' | 'offline' | 'error';

export interface CloudSyncSnapshot {
  state: CloudSyncState;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

type SyncListener = (snapshot: CloudSyncSnapshot) => void;

interface PendingRetryItem {
  id: string;
  label: string;
  run: () => Promise<void>;
}

let currentSnapshot: CloudSyncSnapshot = {
  state: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'synced',
  pendingCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

let activeWrites = 0;
let activeSyncUid: string | null = null;
let persistedPendingCount = 0;
const syncListeners = new Set<SyncListener>();
const retryQueue = new Map<string, PendingRetryItem>();
const userDocIdMap = new Map<string, string>();

export function setActiveSyncUid(uid: string | null): void {
  activeSyncUid = uid;
}

export function getActiveSyncUid(): string | null {
  return activeSyncUid;
}

export function buildUserDocId(username: string, uid: string): string {
  const cleanUsername = String(username || '').trim().replace(/^@+/, '');
  return cleanUsername ? `${cleanUsername}${uid}` : uid;
}

export function setUserDocId(uid: string, userDocId: string): void {
  if (uid && userDocId) {
    userDocIdMap.set(uid, userDocId);
    void saveStoredUserDocId(uid, userDocId);
  }
}

export function getUserDocId(uid: string): string {
  return userDocIdMap.get(uid) || loadStoredUserDocIdSync(uid) || uid;
}

function notifySyncListeners() {
  const copy = { ...currentSnapshot };
  syncListeners.forEach((listener) => {
    try {
      listener(copy);
    } catch {
      // Ignore listener errors
    }
  });
}

export function subscribeSyncStatus(listener: SyncListener): () => void {
  syncListeners.add(listener);
  listener({ ...currentSnapshot });
  return () => {
    syncListeners.delete(listener);
  };
}

export function getSyncSnapshot(): CloudSyncSnapshot {
  return { ...currentSnapshot };
}

export function setSyncStateDirect(partial: Partial<CloudSyncSnapshot>) {
  currentSnapshot = { ...currentSnapshot, ...partial };
  notifySyncListeners();
}

export async function refreshPendingSyncCount(uid: string): Promise<number> {
  if (!uid) {
    persistedPendingCount = 0;
    return 0;
  }
  const q = await getOfflineMutationQueue(uid);
  persistedPendingCount = q.length;
  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
  currentSnapshot = {
    ...currentSnapshot,
    state: isOfflineNow ? 'offline' : persistedPendingCount > 0 ? 'syncing' : currentSnapshot.state,
    pendingCount: Math.max(activeWrites + retryQueue.size, persistedPendingCount),
  };
  notifySyncListeners();
  return persistedPendingCount;
}

export function resetSyncStateForLogout() {
  activeWrites = 0;
  activeSyncUid = null;
  persistedPendingCount = 0;
  retryQueue.clear();
  userDocIdMap.clear();
  currentSnapshot = {
    state: typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'synced',
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  };
  notifySyncListeners();
}

function computeTotalPending(): number {
  return Math.max(activeWrites + retryQueue.size, persistedPendingCount);
}

export async function runTrackedWrite<T>(
  retryKey: string,
  label: string,
  operationType: OperationType,
  path: string,
  writer: () => Promise<T>,
  options?: {
    throwOnError?: boolean;
    offlineSpec?: OfflineMutationSpec;
    skipOfflineQueue?: boolean;
  }
): Promise<T | undefined> {
  const spec = options?.offlineSpec;
  if (spec && !options?.skipOfflineQueue) {
    persistedPendingCount = await enqueueOfflineMutation(
      spec.uid,
      retryKey,
      label,
      spec.kind,
      spec.payload
    );
  }

  const clearPersistedIfOwned = async () => {
    if (spec && !options?.skipOfflineQueue) {
      persistedPendingCount = await removeOfflineMutation(spec.uid, retryKey);
    }
  };

  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (isOfflineNow) {
    retryQueue.set(retryKey, {
      id: retryKey,
      label,
      run: async () => {
        await writer();
      },
    });
    currentSnapshot = {
      ...currentSnapshot,
      state: 'offline',
      pendingCount: computeTotalPending(),
      lastError: `Offline: ${label} saved locally and will auto-sync.`,
    };
    notifySyncListeners();

    // Execute Firestore SDK write anyway so persistentLocalCache saves it optimistically in IndexedDB
    try {
      const bgWrite = writer();
      bgWrite
        .then(async () => {
          retryQueue.delete(retryKey);
          await clearPersistedIfOwned();
          const remaining = computeTotalPending();
          currentSnapshot = {
            state:
              typeof navigator !== 'undefined' && navigator.onLine === false
                ? 'offline'
                : remaining > 0
                ? 'syncing'
                : 'synced',
            pendingCount: remaining,
            lastSyncedAt: remaining === 0 ? new Date().toISOString() : currentSnapshot.lastSyncedAt,
            lastError: null,
          };
          notifySyncListeners();
        })
        .catch(() => {
          // Remains queued in retryQueue & offlineStore for reconnect replay
        });
    } catch {
      // Remains queued in offlineStore for reconnect replay
    }

    if (options?.throwOnError) {
      throw new Error('You appear to be offline. Changes were saved locally and will sync when back online.');
    }
    return undefined;
  }

  activeWrites += 1;
  currentSnapshot = {
    ...currentSnapshot,
    state: 'syncing',
    pendingCount: computeTotalPending(),
    lastError: null,
  };
  notifySyncListeners();

  try {
    const writePromise = writer();
    // Guard against silent network drops where Firestore waits indefinitely for server ACK
    const raceOutcome = await Promise.race<
      { settled: true; result: T } | { settled: false }
    >([
      writePromise.then((result) => ({ settled: true as const, result })),
      new Promise<{ settled: false }>((resolve) =>
        setTimeout(() => resolve({ settled: false }), 7000)
      ),
    ]);

    if (!raceOutcome.settled) {
      activeWrites = Math.max(0, activeWrites - 1);
      retryQueue.set(retryKey, {
        id: retryKey,
        label,
        run: async () => {
          await writer();
        },
      });
      currentSnapshot = {
        ...currentSnapshot,
        state: 'offline',
        pendingCount: computeTotalPending(),
        lastError: `Waiting for connection to sync: ${label}`,
      };
      notifySyncListeners();

      // Still resolve cleanup if the slow background write completes
      writePromise
        .then(async () => {
          retryQueue.delete(retryKey);
          await clearPersistedIfOwned();
          const remaining = computeTotalPending();
          currentSnapshot = {
            state: remaining > 0 ? 'syncing' : 'synced',
            pendingCount: remaining,
            lastSyncedAt: new Date().toISOString(),
            lastError: null,
          };
          notifySyncListeners();
        })
        .catch(() => {
          // Retained in offlineStore for replay
        });

      return undefined;
    }

    retryQueue.delete(retryKey);
    await clearPersistedIfOwned();
    activeWrites = Math.max(0, activeWrites - 1);
    const remaining = computeTotalPending();
    currentSnapshot = {
      state:
        retryQueue.size > 0
          ? currentSnapshot.state === 'offline'
            ? 'offline'
            : 'error'
          : remaining > 0
          ? 'syncing'
          : 'synced',
      pendingCount: remaining,
      lastSyncedAt: new Date().toISOString(),
      lastError: retryQueue.size > 0 ? currentSnapshot.lastError : null,
    };
    notifySyncListeners();
    return raceOutcome.result;
  } catch (error) {
    activeWrites = Math.max(0, activeWrites - 1);
    const offline = isOfflineFirestoreError(error);
    const errMsg = error instanceof Error ? error.message : String(error);

    if (offline) {
      retryQueue.set(retryKey, {
        id: retryKey,
        label,
        run: async () => {
          await writer();
        },
      });
    } else if (spec && !options?.skipOfflineQueue) {
      // Non-offline validation/permission failure: do not infinitely retry non-offline rejection
      await clearPersistedIfOwned();
    }

    currentSnapshot = {
      ...currentSnapshot,
      state: offline ? 'offline' : 'error',
      pendingCount: computeTotalPending(),
      lastError: offline ? `Offline while saving: ${label}` : errMsg,
    };
    notifySyncListeners();

    if (options?.throwOnError) {
      handleFirestoreError(error, operationType, path);
    } else if (!offline) {
      try {
        handleFirestoreError(error, operationType, path);
      } catch {
        // Error logged via handleFirestoreError; status bar reflects error
      }
    }
    return undefined;
  }
}

export async function retryPendingFirestoreWrites(explicitUid?: string | null): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    currentSnapshot = {
      ...currentSnapshot,
      state: 'offline',
      pendingCount: computeTotalPending(),
      lastError: 'Offline. Local changes will auto-sync when connected.',
    };
    notifySyncListeners();
    return false;
  }

  const targetUid = explicitUid || activeSyncUid;
  const items = Array.from(retryQueue.values());
  const queuedInStore = targetUid ? await getOfflineMutationQueue(targetUid) : [];
  persistedPendingCount = queuedInStore.length;

  if (items.length === 0 && queuedInStore.length === 0) {
    const flushedSdk = await waitForFirestorePendingWrites(4000);
    currentSnapshot = {
      ...currentSnapshot,
      state: flushedSdk ? 'synced' : 'offline',
      pendingCount: 0,
      lastError: null,
      lastSyncedAt: currentSnapshot.lastSyncedAt || new Date().toISOString(),
    };
    notifySyncListeners();
    return flushedSdk;
  }

  currentSnapshot = {
    ...currentSnapshot,
    state: 'syncing',
    pendingCount: Math.max(items.length, queuedInStore.length),
    lastError: null,
  };
  notifySyncListeners();

  let allSucceeded = true;

  // Replay durable persisted queue first (handles page reloads after offline edits)
  if (targetUid && queuedInStore.length > 0) {
    const ok = await replayOfflineMutations(targetUid);
    if (!ok) allSucceeded = false;
    persistedPendingCount = (await getOfflineMutationQueue(targetUid)).length;
  }

  // Also drain any in-memory retry descriptors not backed by offlineSpec
  for (const item of items) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      allSucceeded = false;
      break;
    }
    try {
      await Promise.race([
        item.run(),
        new Promise<void>((_, reject) => setTimeout(() => reject(new Error('network timeout')), 7000)),
      ]);
      retryQueue.delete(item.id);
    } catch (error) {
      allSucceeded = false;
      const offline = isOfflineFirestoreError(error);
      currentSnapshot = {
        ...currentSnapshot,
        state: offline ? 'offline' : 'error',
        pendingCount: computeTotalPending(),
        lastError: error instanceof Error ? error.message : String(error),
      };
      notifySyncListeners();
    }
  }

  if (allSucceeded) {
    await waitForFirestorePendingWrites(5000);
  }

  const finalPending = computeTotalPending();
  if (allSucceeded && finalPending === 0) {
    currentSnapshot = {
      state: 'synced',
      pendingCount: 0,
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
    };
    notifySyncListeners();
  } else {
    currentSnapshot = {
      ...currentSnapshot,
      state:
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'offline'
          : finalPending > 0
          ? 'error'
          : 'synced',
      pendingCount: finalPending,
    };
    notifySyncListeners();
  }
  return allSucceeded && finalPending === 0;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void retryPendingFirestoreWrites();
  });
  window.addEventListener('offline', () => {
    currentSnapshot = {
      ...currentSnapshot,
      state: 'offline',
      pendingCount: computeTotalPending(),
      lastError: 'Offline mode — changes saved locally.',
    };
    notifySyncListeners();
  });
}

export function sanitizeDocId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
  if (cleaned.length > 0) return cleaned;
  return `${fallbackPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createDocId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeDateStr(raw?: string | null): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    return raw.trim();
  }
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeTimeStr(raw?: string | null): string {
  if (raw) {
    const match = raw.trim().match(/^(\d{1,2}):(\d{1,2})/);
    if (match) {
      const hh = Math.min(23, Math.max(0, parseInt(match[1], 10)));
      const mm = Math.min(59, Math.max(0, parseInt(match[2], 10)));
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    }
  }
  return '12:00';
}

export function timestampToIso(value: unknown, fallback?: string): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  return fallback || new Date().toISOString();
}

export async function compressAvatarDataUrl(
  rawDataUrl: string,
  maxBytes = 220000
): Promise<string> {
  if (!rawDataUrl || !rawDataUrl.startsWith('data:image/')) {
    return rawDataUrl.slice(0, maxBytes);
  }
  if (rawDataUrl.length <= maxBytes) {
    return rawDataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl.slice(0, maxBytes);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 256;
        let width = img.width || maxDim;
        let height = img.height || maxDim;
        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height >= width && height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl.slice(0, maxBytes));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        for (const quality of [0.82, 0.68, 0.52, 0.38]) {
          const compressed = canvas.toDataURL('image/jpeg', quality);
          if (compressed.length <= maxBytes) {
            resolve(compressed);
            return;
          }
        }
        resolve(canvas.toDataURL('image/jpeg', 0.3).slice(0, maxBytes));
      } catch {
        resolve(rawDataUrl.slice(0, maxBytes));
      }
    };
    img.onerror = () => resolve('');
    img.src = rawDataUrl;
  });
}
