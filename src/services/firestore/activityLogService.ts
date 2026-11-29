import { collection, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, OperationType } from '../../firebase';
import { createDocId, getUserDocId, runTrackedWrite } from './common';

export type ActivityType =
  | 'habit_created'
  | 'habit_completed'
  | 'habit_unchecked'
  | 'habit_edited'
  | 'habit_archived'
  | 'workout_logged'
  | 'workout_completed'
  | 'workout_deleted'
  | 'measurement_added'
  | 'reminder_created'
  | 'reminder_completed'
  | 'reminder_edited'
  | 'reminder_deleted'
  | 'rank_unlocked'
  | 'badge_unlocked'
  | 'profile_updated'
  | 'settings_changed';

const BLOCKED_META_KEYS = new Set([
  'password',
  'pass',
  'token',
  'idtoken',
  'accesstoken',
  'refreshtoken',
  'secret',
  'credential',
  'apikey',
]);

function sanitizeMetadata(
  raw?: Record<string, unknown>
): Record<string, string | number | boolean> {
  if (!raw || typeof raw !== 'object') return {};
  const clean: Record<string, string | number | boolean> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 15) break;
    const key = String(k).replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
    if (!key || BLOCKED_META_KEYS.has(key.toLowerCase())) continue;
    if (typeof v === 'string') {
      clean[key] = v.slice(0, 120);
      count++;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      clean[key] = v;
      count++;
    } else if (typeof v === 'boolean') {
      clean[key] = v;
      count++;
    }
  }
  return clean;
}

export async function logUserActivity(
  uid: string,
  activityType: ActivityType,
  description: string,
  relatedItemId = '',
  metadata?: Record<string, unknown>,
  options?: { skipOfflineQueue?: boolean; existingActivityId?: string; isReplay?: boolean }
): Promise<void> {
  if (!uid) return;
  const activityId = options?.existingActivityId || createDocId('act');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/activityLogs/${activityId}`;
  const ref = doc(collection(db, 'users', userDocId, 'activityLogs'), activityId);

  const cleanDescription = (String(description || activityType).trim() || activityType).slice(0, 300);
  const cleanRelated = String(relatedItemId || '').slice(0, 128);
  const cleanMeta = sanitizeMetadata(metadata);

  const payload = {
    activityId,
    uid,
    activityType: String(activityType).slice(0, 60),
    description: cleanDescription,
    relatedItemId: cleanRelated,
    metadata: cleanMeta,
    timestamp: serverTimestamp(),
  };

  await runTrackedWrite(
    `activity:${activityId}`,
    `Activity log (${activityType})`,
    OperationType.CREATE,
    path,
    async () => {
      if (options?.isReplay) {
        try {
          const snap = await getDoc(ref);
          if (snap.exists()) return;
        } catch {
          // Proceed with setDoc
        }
      }
      await setDoc(ref, payload);
    },
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'activity_log',
        payload: {
          activityId,
          activityType,
          description: cleanDescription,
          relatedItemId: cleanRelated,
          metadata: cleanMeta,
        },
      },
    }
  );
}
