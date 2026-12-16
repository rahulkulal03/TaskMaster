import {
  getOfflineMutationQueue,
  loadStoredUserDocIdSync,
  saveStoredUserDocId,
} from './offlineStore';

export type CloudSyncState = 'synced' | 'syncing' | 'offline' | 'error';

export interface CloudSyncSnapshot {
  state: CloudSyncState;
  pendingCount: number;
  lastSyncedAt: string | null;
  lastError: string | null;
}

type SyncListener = (snapshot: CloudSyncSnapshot) => void;

export function isOfflineNow(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

let currentSnapshot: CloudSyncSnapshot = {
  state: isOfflineNow() ? 'offline' : 'synced',
  pendingCount: 0,
  lastSyncedAt: null,
  lastError: null,
};

let activeSyncUid: string | null = null;
const syncListeners = new Set<SyncListener>();
const userDocIdMap = new Map<string, string>();

export function setActiveSyncUid(uid: string | null): void {
  activeSyncUid = uid;
}

export function getActiveSyncUid(): string | null {
  return activeSyncUid;
}

export function buildUserDocId(_username: string, uid: string): string {
  return uid;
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
  if (!uid) return 0;
  const queue = await getOfflineMutationQueue(uid);
  const count = queue.length;
  setSyncStateDirect({
    pendingCount: count,
    state: isOfflineNow() ? 'offline' : count > 0 ? 'syncing' : currentSnapshot.state,
  });
  return count;
}

export function resetSyncStateForLogout() {
  activeSyncUid = null;
  userDocIdMap.clear();
  currentSnapshot = {
    state: isOfflineNow() ? 'offline' : 'synced',
    pendingCount: 0,
    lastSyncedAt: null,
    lastError: null,
  };
  notifySyncListeners();
}

export function timestampToIso(value: unknown, fallbackIso?: string): string {
  if (!value) return fallbackIso || new Date().toISOString();
  if (typeof value === 'string') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof (value as any).toDate === 'function') {
    try {
      return (value as any).toDate().toISOString();
    } catch {
      return fallbackIso || new Date().toISOString();
    }
  }
  if (typeof (value as any).seconds === 'number') {
    return new Date((value as any).seconds * 1000).toISOString();
  }
  return fallbackIso || new Date().toISOString();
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

export function formatTime12Hour(raw?: string | null): string {
  if (!raw || !raw.trim()) return '--:--';
  const match = raw.trim().match(/^(\d{1,2}):(\d{1,2})/);
  if (!match) return raw.trim();
  const hh = Math.min(23, Math.max(0, parseInt(match[1], 10)));
  const mm = Math.min(59, Math.max(0, parseInt(match[2], 10)));
  const period = hh >= 12 ? 'PM' : 'AM';
  const hour12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${hour12}:${String(mm).padStart(2, '0')} ${period}`;
}

export async function compressAvatarDataUrl(
  rawDataUrl: string,
  maxBytes = 220000
): Promise<string> {
  if (!rawDataUrl) return '';
  if (!rawDataUrl.startsWith('data:image/')) {
    return rawDataUrl.length <= maxBytes ? rawDataUrl : '';
  }
  if (rawDataUrl.length <= maxBytes) {
    return rawDataUrl;
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return '';
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        for (const maxDim of [256, 192, 128, 96]) {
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
            resolve('');
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          for (const quality of [0.82, 0.68, 0.52, 0.38, 0.25]) {
            const compressed = canvas.toDataURL('image/jpeg', quality);
            if (compressed.length <= maxBytes) {
              resolve(compressed);
              return;
            }
          }
        }
        resolve('');
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = rawDataUrl;
  });
}
