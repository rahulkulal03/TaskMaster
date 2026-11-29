import { initializeApp } from 'firebase/app';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { browserLocalPersistence, getAuth, GoogleAuthProvider, setPersistence } from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  waitForPendingWrites,
} from 'firebase/firestore';

// Your web app's Firebase configuration (taskmaster-0)
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: 'AIzaSyABdLyJZ4julss8n_caMXJ12JCIhNB4U38',
  authDomain: 'taskmaster-0.firebaseapp.com',
  projectId: 'taskmaster-0',
  storageBucket: 'taskmaster-0.firebasestorage.app',
  messagingSenderId: '153690265071',
  appId: '1:153690265071:web:e6c199fdb900f921bc521a',
  measurementId: 'G-4Z9Q8ZLR3J',
};

// Initialize Firebase Authentication, Cloud Firestore (with persistent offline cache), and Analytics for taskmaster-0
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback gracefully in restricted storage environments
  });
}

function createPersistentFirestore() {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    });
  } catch {
    return getFirestore(app);
  }
}

export const db = createPersistentFirestore();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function waitForFirestorePendingWrites(timeoutMs = 8000): Promise<boolean> {
  try {
    await Promise.race([
      waitForPendingWrites(db),
      new Promise<void>((_, reject) =>
        setTimeout(() => reject(new Error('waitForPendingWrites timeout')), timeoutMs)
      ),
    ]);
    return true;
  } catch {
    return false;
  }
}

export let analytics: ReturnType<typeof getAnalytics> | null = null;
if (typeof window !== 'undefined') {
  isSupported()
    .then((supported) => {
      if (supported) {
        analytics = getAnalytics(app);
      }
    })
    .catch(() => {
      // Ignore analytics initialization errors in restricted environments
    });
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function isOfflineFirestoreError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: string } | null)?.code || '';
  return (
    code === 'unavailable' ||
    msg.toLowerCase().includes('the client is offline') ||
    msg.toLowerCase().includes('network') ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  );
}

export interface ParsedFirestoreError {
  rawMessage: string;
  friendlyMessage: string;
  hint?: string;
  operationType?: string;
  path?: string | null;
  isPermissionDenied: boolean;
  isOffline: boolean;
  isDatabaseMissing: boolean;
}

export function parseFirestoreError(error: unknown): ParsedFirestoreError {
  const rawMessage = error instanceof Error ? error.message : String(error || 'Unknown cloud error');
  let underlyingError = rawMessage;
  let operationType: string | undefined;
  let path: string | null | undefined;

  try {
    const parsed = JSON.parse(rawMessage) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string') {
      underlyingError = parsed.error;
      operationType = parsed.operationType;
      path = parsed.path;
    }
  } catch {
    // Not JSON-serialized FirestoreErrorInfo
  }

  const lower = underlyingError.toLowerCase();
  const isPermissionDenied =
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied') ||
    lower.includes('permission_denied');
  const isDatabaseMissing =
    lower.includes('database (default) does not exist') ||
    (lower.includes('not_found') && lower.includes('database'));
  const isOffline = isOfflineFirestoreError(underlyingError);

  if (isDatabaseMissing) {
    return {
      rawMessage,
      friendlyMessage:
        'Cloud Firestore database is not enabled yet for Firebase project "taskmaster-0".',
      hint: 'Open Firebase Console for project taskmaster-0 → Build → Firestore Database → Create database, then publish firestore.rules.',
      operationType,
      path,
      isPermissionDenied: false,
      isOffline: false,
      isDatabaseMissing: true,
    };
  }

  if (isPermissionDenied) {
    return {
      rawMessage,
      friendlyMessage:
        'Firebase Firestore denied access ("Missing or insufficient permissions").',
      hint: 'Make sure the latest firestore.rules are published in Firebase Console (project: taskmaster-0 → Firestore Database → Rules) and that your email is verified.',
      operationType,
      path,
      isPermissionDenied: true,
      isOffline: false,
      isDatabaseMissing: false,
    };
  }

  if (isOffline) {
    return {
      rawMessage,
      friendlyMessage:
        'Unable to reach Firebase Firestore because your connection appears offline or blocked.',
      hint: 'Check your internet connection or VPN/firewall and click Retry Cloud Sync.',
      operationType,
      path,
      isPermissionDenied: false,
      isOffline: true,
      isDatabaseMissing: false,
    };
  }

  return {
    rawMessage,
    friendlyMessage: underlyingError || 'Unable to load your TaskMaster cloud data from Firebase Firestore.',
    operationType,
    path,
    isPermissionDenied: false,
    isOffline: false,
    isDatabaseMissing: false,
  };
}

let connectionTested = false;
export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration (client is offline).');
      return false;
    }
    // Other errors (such as permission-denied on /test/connection) confirm server reachability
    return true;
  }
}

export async function ensureUserDocument(params: {
  uid: string;
  username?: string | null;
  displayName?: string | null;
  email?: string | null;
  authProvider?: 'password' | 'google' | 'both';
}): Promise<void> {
  if (!params.uid) return;
  try {
    let docId = '';
    if (typeof window !== 'undefined') {
      try {
        const rawStored = window.localStorage.getItem(`tm_user_doc_id_v1_${params.uid}`);
        if (rawStored) {
          const parsed = JSON.parse(rawStored);
          if (typeof parsed === 'string' && parsed) docId = parsed;
        }
      } catch {
        // Ignore storage read error
      }
    }
    if (!docId) {
      const candidate = (params.username || '')
        .trim()
        .replace(/^@+/, '')
        .replace(/[^a-zA-Z0-9_]+/g, '_');
      docId = candidate.length >= 3 ? `${candidate}${params.uid}` : params.uid;
    }
    await getDoc(doc(db, 'users', docId));
  } catch {
    // Primary user document creation is handled by createRegisteredUserDocument & ensureUserProfile
  }
}

if (typeof window !== 'undefined' && !connectionTested) {
  connectionTested = true;
  void testConnection();
}
