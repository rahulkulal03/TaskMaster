import {
  readBackupKey,
  readStoredJson,
  removeBackupKey,
  removeStoredKey,
  writeBackupKey,
  writeStoredJson,
} from '../utils/storage';

export type OfflineMutationKind =
  | 'user_profile_ensure'
  | 'user_profile_update'
  | 'user_login_timestamp'
  | 'habit_create'
  | 'habit_update_title'
  | 'habit_archive'
  | 'habit_completion'
  | 'ranking_stats'
  | 'achievement_save'
  | 'reminder_create'
  | 'reminder_update'
  | 'reminder_toggle'
  | 'reminder_snooze'
  | 'reminder_delete'
  | 'workout_create'
  | 'workout_update'
  | 'workout_toggle'
  | 'workout_delete'
  | 'workout_clear_day'
  | 'body_measurement_save'
  | 'body_measurement_update_single'
  | 'settings_break_days'
  | 'settings_preferences'
  | 'goal_create'
  | 'goal_update'
  | 'goal_delete'
  | 'leaderboard_sync'
  | 'activity_entry'
  | 'activity_log';

export interface OfflineMutationSpec {
  uid: string;
  kind: OfflineMutationKind;
  payload: Record<string, any>;
}

export interface QueuedOfflineMutation {
  key: string;
  uid: string;
  label: string;
  kind: OfflineMutationKind;
  payload: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export type OfflineSnapshotPayload = {
  userDocId?: string;
  profile: any;
  tasks: any[];
  completions: Record<string, Record<string, boolean>>;
  reminders: any[];
  workouts: any[];
  bodyMeasurements: any[];
  breakSettings: { sundayBreakEnabled: boolean; breakDates: string[] };
  preferences: Record<string, any>;
  rankingStats: any;
  achievements: any[];
  savedAt: string;
};

const snapshotKey = (uid: string) => `tm_offline_snapshot_v1_${uid}`;
const queueKey = (uid: string) => `tm_offline_queue_v1_${uid}`;
const userDocIdKey = (uid: string) => `tm_user_doc_id_v1_${uid}`;

let replayExecutor: ((op: QueuedOfflineMutation) => Promise<void>) | null = null;
const inFlightReplayByUid = new Map<string, Promise<boolean>>();
const queueLockByUid = new Map<string, Promise<unknown>>();

function withQueueLock<T>(uid: string, task: () => Promise<T>): Promise<T> {
  const previous = queueLockByUid.get(uid) || Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tail = next.then(
    () => undefined,
    () => undefined
  );
  queueLockByUid.set(uid, tail);
  void tail.finally(() => {
    if (queueLockByUid.get(uid) === tail) {
      queueLockByUid.delete(uid);
    }
  });
  return next;
}

export function registerOfflineMutationExecutor(
  executor: (op: QueuedOfflineMutation) => Promise<void>
): void {
  replayExecutor = executor;
}

export async function saveStoredUserDocId(uid: string, userDocId: string): Promise<void> {
  if (!uid || !userDocId) return;
  writeStoredJson(userDocIdKey(uid), userDocId);
  await writeBackupKey(userDocIdKey(uid), userDocId);
}

export async function loadStoredUserDocId(uid: string): Promise<string | null> {
  if (!uid) return null;
  const fromLocal = readStoredJson<string | null>(userDocIdKey(uid), null);
  if (fromLocal && typeof fromLocal === 'string') return fromLocal;
  const fromIdb = await readBackupKey<string>(userDocIdKey(uid));
  return typeof fromIdb === 'string' && fromIdb ? fromIdb : null;
}

export function loadStoredUserDocIdSync(uid: string): string | null {
  if (!uid) return null;
  const fromLocal = readStoredJson<string | null>(userDocIdKey(uid), null);
  return typeof fromLocal === 'string' && fromLocal ? fromLocal : null;
}

export async function saveOfflineSnapshot(
  uid: string,
  snapshot: Omit<OfflineSnapshotPayload, 'savedAt'> & { savedAt?: string }
): Promise<void> {
  if (!uid) return;
  const payload: OfflineSnapshotPayload = {
    ...snapshot,
    savedAt: snapshot.savedAt || new Date().toISOString(),
  };
  // Write synchronously to localStorage first so sudden tab closes retain data
  writeStoredJson(snapshotKey(uid), payload);
  await writeBackupKey(snapshotKey(uid), payload);
}

export async function loadOfflineSnapshot(uid: string): Promise<OfflineSnapshotPayload | null> {
  if (!uid) return null;
  const fromIdb = await readBackupKey<OfflineSnapshotPayload>(snapshotKey(uid));
  const fromLocal = readStoredJson<OfflineSnapshotPayload | null>(snapshotKey(uid), null);

  if (fromIdb && fromLocal) {
    return (fromIdb.savedAt || '') >= (fromLocal.savedAt || '') ? fromIdb : fromLocal;
  }
  return fromIdb || fromLocal || null;
}

export async function getOfflineMutationQueue(uid: string): Promise<QueuedOfflineMutation[]> {
  if (!uid) return [];
  const fromIdb = await readBackupKey<QueuedOfflineMutation[]>(queueKey(uid));
  const fromLocal = readStoredJson<QueuedOfflineMutation[]>(queueKey(uid), []);
  const idbList = Array.isArray(fromIdb) ? fromIdb : [];
  const localList = Array.isArray(fromLocal) ? fromLocal : [];
  return idbList.length >= localList.length ? idbList : localList;
}

async function persistOfflineMutationQueue(
  uid: string,
  list: QueuedOfflineMutation[]
): Promise<void> {
  if (!uid) return;
  if (list.length === 0) {
    removeStoredKey(queueKey(uid));
    await removeBackupKey(queueKey(uid));
    return;
  }
  writeStoredJson(queueKey(uid), list);
  await writeBackupKey(queueKey(uid), list);
}

export async function enqueueOfflineMutation(
  uid: string,
  key: string,
  label: string,
  kind: OfflineMutationKind,
  payload: Record<string, any>
): Promise<number> {
  if (!uid || !key) return 0;
  return withQueueLock(uid, async () => {
    const now = new Date().toISOString();
    let queue = await getOfflineMutationQueue(uid);

    // Conflict resolution inside queue before appending
    if (kind === 'habit_archive') {
      const habitId = payload.habitId;
      queue = queue.filter((op) => !(op.kind === 'habit_update_title' && op.payload?.habitId === habitId));
    } else if (kind === 'reminder_delete') {
      const reminderId = payload.reminderId;
      queue = queue.filter(
        (op) =>
          !(
            (op.kind === 'reminder_create' ||
              op.kind === 'reminder_update' ||
              op.kind === 'reminder_toggle' ||
              op.kind === 'reminder_snooze') &&
            op.payload?.reminderId === reminderId &&
            op.payload?.id !== reminderId
          ) &&
          !(
            op.kind === 'reminder_create' &&
            op.payload?.reminder?.id === reminderId
          )
      );
    } else if (kind === 'workout_delete') {
      const workoutId = payload.workoutId;
      queue = queue.filter(
        (op) =>
          !(
            (op.kind === 'workout_update' || op.kind === 'workout_toggle') &&
            op.payload?.workoutId === workoutId
          ) &&
          !(op.kind === 'workout_create' && op.payload?.entry?.workoutId === workoutId)
      );
    } else if (kind === 'workout_clear_day' && Array.isArray(payload.workoutIds)) {
      const idSet = new Set<string>(payload.workoutIds);
      queue = queue.filter(
        (op) =>
          !(
            (op.kind === 'workout_update' ||
              op.kind === 'workout_toggle' ||
              op.kind === 'workout_delete') &&
            idSet.has(op.payload?.workoutId)
          ) &&
          !(op.kind === 'workout_create' && idSet.has(op.payload?.entry?.workoutId))
      );
    }

    const existingIdx = queue.findIndex((item) => item.key === key);
    const nextEntry: QueuedOfflineMutation = {
      key,
      uid,
      label,
      kind,
      payload,
      createdAt: existingIdx >= 0 ? queue[existingIdx].createdAt : now,
      updatedAt: now,
    };

    if (existingIdx >= 0) {
      queue[existingIdx] = nextEntry;
    } else {
      queue.push(nextEntry);
    }

    await persistOfflineMutationQueue(uid, queue);
    return queue.length;
  });
}

export async function removeOfflineMutation(uid: string, key: string): Promise<number> {
  if (!uid || !key) return 0;
  return withQueueLock(uid, async () => {
    const queue = await getOfflineMutationQueue(uid);
    const filtered = queue.filter((item) => item.key !== key);
    if (filtered.length !== queue.length) {
      await persistOfflineMutationQueue(uid, filtered);
    }
    return filtered.length;
  });
}

export async function replayOfflineMutations(uid: string): Promise<boolean> {
  if (!uid || !replayExecutor) return true;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const existingPromise = inFlightReplayByUid.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const runner = (async () => {
    const rawQueue = await withQueueLock(uid, () => getOfflineMutationQueue(uid));
    if (rawQueue.length === 0) return true;

    const priority = (kind: OfflineMutationKind): number => {
      if (kind === 'user_profile_ensure') return 0;
      if (kind === 'user_profile_update' || kind === 'user_login_timestamp') return 1;
      return 2;
    };
    const queue = [...rawQueue].sort((a, b) => priority(a.kind) - priority(b.kind));

    const failedKeys = new Set<string>();
    const succeededKeys = new Set<string>();
    let abortedOffline = false;

    for (let i = 0; i < queue.length; i++) {
      const op = queue[i];
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        abortedOffline = true;
        break;
      }
      try {
        await replayExecutor!(op);
        succeededKeys.add(op.key);
      } catch {
        failedKeys.add(op.key);
      }
    }

    return withQueueLock(uid, async () => {
      // Only remove operations whose timestamp wasn't superseded by a newer mutation queued during replay
      const latestQueue = await getOfflineMutationQueue(uid);
      const snapshotUpdatedAt = new Map(queue.map((q) => [q.key, q.updatedAt]));
      const nextRemaining = latestQueue.filter((item) => {
        if (succeededKeys.has(item.key) && snapshotUpdatedAt.get(item.key) === item.updatedAt) {
          return false;
        }
        return true;
      });
      await persistOfflineMutationQueue(uid, nextRemaining);
      return !abortedOffline && failedKeys.size === 0 && nextRemaining.length === 0;
    });
  })().finally(() => {
    inFlightReplayByUid.delete(uid);
  });

  inFlightReplayByUid.set(uid, runner);
  return runner;
}
