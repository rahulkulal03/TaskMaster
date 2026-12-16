import { initializeApp } from 'firebase/app';
import { Analytics, getAnalytics, isSupported } from 'firebase/analytics';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  disableNetwork,
  doc,
  enableNetwork,
  Firestore,
  type FirestoreSettings,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  setLogLevel,
} from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyDdU1PWf7ObpCumv-qFsqBLIIyEIUhA5yE',
  authDomain: 'taskmaster-com.firebaseapp.com',
  projectId: 'taskmaster-com',
  storageBucket: 'taskmaster-com.firebasestorage.app',
  messagingSenderId: '791143094648',
  appId: '1:791143094648:web:c8139664df0546ae0fd08d',
  measurementId: 'G-DV2T51BN25',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Keep Firestore SDK's internal transient WebChannel retry warnings silent;
// real permission/operational errors are surfaced explicitly via handleFirestoreError & sync state.
setLogLevel('silent');

type ExtendedFirestoreSettings = FirestoreSettings & {
  useFetchStreams?: boolean;
};

let dbInstance: Firestore;
try {
  const settings: ExtendedFirestoreSettings = {
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: { timeoutSeconds: 15 },
    useFetchStreams: false,
    localCache: memoryLocalCache(),
  };
  dbInstance =
    typeof window !== 'undefined' ? initializeFirestore(app, settings) : getFirestore(app);
} catch {
  dbInstance = getFirestore(app);
}

export const db: Firestore = dbInstance;

let firestoreNetworkEnabled =
  typeof navigator === 'undefined' ? true : navigator.onLine !== false;

if (!firestoreNetworkEnabled) {
  void disableNetwork(dbInstance).catch(() => undefined);
}

export async function testConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore connection offline: please verify Firebase network configuration.');
    }
    return false;
  }
}

export async function setFirestoreNetworkEnabled(enabled: boolean): Promise<void> {
  if (firestoreNetworkEnabled === enabled) return;
  firestoreNetworkEnabled = enabled;
  try {
    if (enabled) {
      await enableNetwork(db);
    } else {
      await disableNetwork(db);
    }
  } catch {
    // Ignore transient network state toggle errors
  }
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

export const analyticsPromise: Promise<Analytics | null> =
  typeof window !== 'undefined'
    ? isSupported()
        .then((supported) => (supported ? getAnalytics(app) : null))
        .catch(() => null)
    : Promise.resolve(null);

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
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestorePermissionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error || '');
  const code = (error as { code?: string } | null)?.code || '';
  return (
    code === 'permission-denied' ||
    code === 'PERMISSION_DENIED' ||
    message.includes('Missing or insufficient permissions') ||
    message.includes('PERMISSION_DENIED')
  );
}

export function isFirestoreOfflineError(error: unknown): boolean {
  const message = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  const code = ((error as { code?: string } | null)?.code || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    message.includes('the client is offline') ||
    message.includes('could not reach cloud firestore backend') ||
    message.includes('unavailable') ||
    message.includes('network error') ||
    message.includes('failed to get document because the client is offline') ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  );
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
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
