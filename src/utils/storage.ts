const DB_NAME = 'taskmaster_persistent_store';
const DB_VERSION = 1;
const STORE_NAME = 'keyval';
const IDB_OPEN_TIMEOUT_MS = 2000;
const IDB_TX_TIMEOUT_MS = 2500;

let sharedDbPromise: Promise<IDBDatabase | null> | null = null;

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

function resetSharedDb() {
  sharedDbPromise = null;
}

function getBackupDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  if (sharedDbPromise) {
    return sharedDbPromise;
  }

  sharedDbPromise = new Promise<IDBDatabase | null>((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (!db) {
        resetSharedDb();
      }
      resolve(db);
    };

    const timer = window.setTimeout(() => {
      finish(null);
    }, IDB_OPEN_TIMEOUT_MS);

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => resetSharedDb();
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // ignore
          }
          resetSharedDb();
        };
        if (settled) {
          try {
            db.close();
          } catch {
            // ignore
          }
          return;
        }
        finish(db);
      };
      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch {
      finish(null);
    }
  });

  return sharedDbPromise;
}

function runTxWithTimeout<T>(
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore, resolve: (val: T) => void) => void,
  fallback: T
): Promise<T> {
  return getBackupDb().then((db) => {
    if (!db) return fallback;
    return new Promise<T>((resolve) => {
      let settled = false;
      const done = (val: T) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(val);
      };

      const timer = window.setTimeout(() => {
        done(fallback);
      }, IDB_TX_TIMEOUT_MS);

      try {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        tx.onerror = () => done(fallback);
        tx.onabort = () => done(fallback);
        executor(store, done);
      } catch {
        resetSharedDb();
        done(fallback);
      }
    });
  });
}

export async function readBackupKey<T>(key: string): Promise<T | null> {
  return runTxWithTimeout<T | null>(
    'readonly',
    (store, done) => {
      const req = store.get(key);
      req.onsuccess = () => done((req.result as T) ?? null);
      req.onerror = () => done(null);
    },
    null
  );
}

export async function writeBackupKey<T>(key: string, value: T): Promise<void> {
  return runTxWithTimeout<void>(
    'readwrite',
    (store, done) => {
      const req = store.put(value, key);
      req.onsuccess = () => done();
      req.onerror = () => done();
    },
    undefined
  );
}

export async function removeBackupKey(key: string): Promise<void> {
  return runTxWithTimeout<void>(
    'readwrite',
    (store, done) => {
      const req = store.delete(key);
      req.onsuccess = () => done();
      req.onerror = () => done();
    },
    undefined
  );
}

export async function clearBackupDb(): Promise<void> {
  return runTxWithTimeout<void>(
    'readwrite',
    (store, done) => {
      const req = store.clear();
      req.onsuccess = () => done();
      req.onerror = () => done();
    },
    undefined
  );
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

export async function clearLocalUserSessionCache(_uid?: string): Promise<void> {
  if (typeof window !== 'undefined') {
    try {
      for (const key of USER_LOCAL_CACHE_KEYS) {
        window.localStorage.removeItem(key);
      }
      window.sessionStorage.removeItem('taskmaster_signup_prefill_email');
      window.sessionStorage.removeItem('taskmaster_signup_success_msg');
    } catch {
      // Ignore storage cleanup errors
    }
  }
}
