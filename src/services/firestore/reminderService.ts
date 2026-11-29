import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../../firebase';
import { Reminder } from '../../types';
import {
  getUserDocId,
  normalizeDateStr,
  normalizeTimeStr,
  runTrackedWrite,
  sanitizeDocId,
  timestampToIso,
} from './common';

function mapDocToReminder(data: Record<string, any>): Reminder & { createdAt?: string } {
  const title = String(data.title || 'Untitled Reminder');
  return {
    id: String(data.reminderId || ''),
    uid: String(data.uid || ''),
    text: title,
    taskName: title,
    date: typeof data.date === 'string' ? data.date : undefined,
    time: typeof data.time === 'string' ? data.time : '12:00',
    completed: Boolean(data.completed),
    notified: Boolean(data.notified),
    createdAt: timestampToIso(data.createdAt),
  };
}

export async function fetchReminders(uid: string): Promise<Reminder[]> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/reminders`;
  try {
    const q = query(collection(db, 'users', userDocId, 'reminders'), where('uid', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const { createdAt: _c, ...rem } = mapDocToReminder(d.data());
      return rem;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeReminders(
  uid: string,
  onData: (reminders: Reminder[]) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/reminders`;
  const q = query(collection(db, 'users', userDocId, 'reminders'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const { createdAt: _c, ...rem } = mapDocToReminder(d.data());
          return rem;
        })
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createReminderInFirestore(
  uid: string,
  reminder: {
    id: string;
    title: string;
    description?: string;
    date: string;
    time: string;
    completed?: boolean;
    notified?: boolean;
    alarmTone?: string;
    snoozeDuration?: number;
  },
  options?: { skipOfflineQueue?: boolean; isReplay?: boolean }
): Promise<void> {
  const reminderId = sanitizeDocId(reminder.id, 'rem');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/reminders/${reminderId}`;
  const ref = doc(db, 'users', userDocId, 'reminders', reminderId);
  const title = (reminder.title.trim() || 'Reminder').slice(0, 300);

  await runTrackedWrite(
    `reminder-create:${reminderId}`,
    `Create reminder "${title}"`,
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
      await setDoc(ref, {
        reminderId,
        uid,
        title,
        description: String(reminder.description || '').slice(0, 500),
        date: normalizeDateStr(reminder.date),
        time: normalizeTimeStr(reminder.time),
        completed: Boolean(reminder.completed),
        notified: Boolean(reminder.notified),
        alarmTone: String(reminder.alarmTone || 'alarm_1').slice(0, 64),
        snoozeDuration: Math.min(120, Math.max(0, Math.floor(reminder.snoozeDuration ?? 10))),
        snoozeUntil: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'reminder_create',
        payload: { reminder },
      },
    }
  );
}

export async function updateReminderDetailsInFirestore(
  uid: string,
  reminderId: string,
  updates: {
    title: string;
    description?: string;
    date: string;
    time: string;
    notified?: boolean;
    alarmTone?: string;
  },
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanId = sanitizeDocId(reminderId, 'rem');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/reminders/${cleanId}`;
  const ref = doc(db, 'users', userDocId, 'reminders', cleanId);

  const payload: Record<string, any> = {
    title: (updates.title.trim() || 'Reminder').slice(0, 300),
    description: String(updates.description || '').slice(0, 500),
    date: normalizeDateStr(updates.date),
    time: normalizeTimeStr(updates.time),
    notified: Boolean(updates.notified),
    updatedAt: serverTimestamp(),
  };
  if (updates.alarmTone) {
    payload.alarmTone = updates.alarmTone.slice(0, 64);
  }

  await runTrackedWrite(
    `reminder-update:${cleanId}`,
    'Update reminder',
    OperationType.UPDATE,
    path,
    () => updateDoc(ref, payload),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'reminder_update',
        payload: { reminderId: cleanId, updates },
      },
    }
  );
}

export async function toggleReminderCompletionInFirestore(
  uid: string,
  reminderId: string,
  completed: boolean,
  notified?: boolean,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanId = sanitizeDocId(reminderId, 'rem');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/reminders/${cleanId}`;
  const ref = doc(db, 'users', userDocId, 'reminders', cleanId);

  const payload: Record<string, any> = {
    completed: Boolean(completed),
    snoozeUntil: null,
    updatedAt: serverTimestamp(),
  };
  if (typeof notified === 'boolean') {
    payload.notified = notified;
  }

  await runTrackedWrite(
    `reminder-toggle:${cleanId}`,
    completed ? 'Complete reminder' : 'Reopen reminder',
    OperationType.UPDATE,
    path,
    () => updateDoc(ref, payload),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'reminder_toggle',
        payload: { reminderId: cleanId, completed: Boolean(completed), notified },
      },
    }
  );
}

export async function snoozeReminderInFirestore(
  uid: string,
  reminderId: string,
  date: string,
  time: string,
  snoozeDuration: number,
  snoozeUntilIso: string,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanId = sanitizeDocId(reminderId, 'rem');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/reminders/${cleanId}`;
  const ref = doc(db, 'users', userDocId, 'reminders', cleanId);

  await runTrackedWrite(
    `reminder-snooze:${cleanId}`,
    'Snooze reminder',
    OperationType.UPDATE,
    path,
    () =>
      updateDoc(ref, {
        date: normalizeDateStr(date),
        time: normalizeTimeStr(time),
        notified: false,
        snoozeDuration: Math.min(120, Math.max(0, Math.floor(snoozeDuration))),
        snoozeUntil: snoozeUntilIso.slice(0, 40),
        updatedAt: serverTimestamp(),
      }),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'reminder_snooze',
        payload: { reminderId: cleanId, date, time, snoozeDuration, snoozeUntilIso },
      },
    }
  );
}

export async function deleteReminderInFirestore(
  uid: string,
  reminderId: string,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanId = sanitizeDocId(reminderId, 'rem');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/reminders/${cleanId}`;
  const ref = doc(db, 'users', userDocId, 'reminders', cleanId);

  await runTrackedWrite(
    `reminder-delete:${cleanId}`,
    'Delete reminder',
    OperationType.DELETE,
    path,
    () => deleteDoc(ref),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'reminder_delete',
        payload: { reminderId: cleanId },
      },
    }
  );
}
