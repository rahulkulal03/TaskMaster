const DB_NAME = 'taskmaster_persistent_store';
const DB_VERSION = 1;
const STORE_NAME = 'keyval';

export function readStoredJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function writeStoredJson<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`Failed to persist ${key} to localStorage:`, err);
    return false;
  }
}

export function removeStoredKey(key: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

export async function requestPersistentStorage(): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return;
  try {
    const persisted = await navigator.storage.persisted();
    if (!persisted) {
      await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported storage persistence environments
  }
}

function openBackupDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readBackupKey<T>(key: string): Promise<T | null> {
  const db = await openBackupDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function writeBackupKey<T>(key: string, value: T): Promise<void> {
  const db = await openBackupDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function removeBackupKey(key: string): Promise<void> {
  const db = await openBackupDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function clearBackupDb(): Promise<void> {
  const db = await openBackupDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

const USER_LOCAL_CACHE_KEYS = [
  'habit_tasks',
  'habit_completions',
  'habit_reminders',
  'habit_workouts',
  'habit_ranking_stats',
  'habit_break_settings',
  'habit_profile',
  'user_profile_avatar',
  'taskmaster_profile_completed',
  'taskmaster_onboarding_guide_seen',
  'taskmaster_body_measurements',
  'custom_ringtone_name',
];

export async function clearLocalUserSessionCache(uid?: string): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      for (const key of USER_LOCAL_CACHE_KEYS) {
        window.localStorage.removeItem(key);
      }
      if (uid) {
        window.localStorage.removeItem(`taskmaster_username_${uid}`);
        window.localStorage.removeItem(`tm_offline_snapshot_v1_${uid}`);
        window.localStorage.removeItem(`tm_offline_queue_v1_${uid}`);
        window.localStorage.removeItem(`tm_user_doc_id_v1_${uid}`);
        window.localStorage.removeItem(`taskmaster_goals_${uid}`);
        window.localStorage.removeItem(`taskmaster_activity_${uid}`);
        window.localStorage.removeItem(`taskmaster_achievements_${uid}`);
      }
      window.sessionStorage.removeItem('taskmaster_signup_prefill_email');
      window.sessionStorage.removeItem('taskmaster_signup_success_msg');
    } catch {
      // Ignore storage cleanup errors
    }
  }
  if (uid) {
    await Promise.all([
      removeBackupKey(`tm_offline_snapshot_v1_${uid}`),
      removeBackupKey(`tm_offline_queue_v1_${uid}`),
      removeBackupKey(`tm_user_doc_id_v1_${uid}`),
    ]);
  }
}
