import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../../firebase';
import { Completions } from '../../types';
import { getUserDocId, normalizeDateStr, runTrackedWrite, sanitizeDocId } from './common';

export function buildCompletionDocId(habitId: string, completionDate: string): string {
  return sanitizeDocId(`${habitId}_${completionDate}`, 'comp');
}

function docsToCompletions(docs: Array<Record<string, any>>): Completions {
  const map: Completions = {};
  for (const data of docs) {
    const habitId = typeof data.habitId === 'string' ? data.habitId : '';
    const dateStr = typeof data.completionDate === 'string' ? data.completionDate : '';
    if (!habitId || !dateStr) continue;
    if (!map[habitId]) map[habitId] = {};
    map[habitId][dateStr] = Boolean(data.completed);
  }
  return map;
}

export async function fetchHabitCompletions(uid: string): Promise<{
  completions: Completions;
  count: number;
}> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/habitCompletions`;
  try {
    const q = query(
      collection(db, 'users', userDocId, 'habitCompletions'),
      where('uid', '==', uid)
    );
    const snap = await getDocs(q);
    const docs = snap.docs.map((d) => d.data());
    return { completions: docsToCompletions(docs), count: docs.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeHabitCompletions(
  uid: string,
  onData: (completions: Completions) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/habitCompletions`;
  const q = query(
    collection(db, 'users', userDocId, 'habitCompletions'),
    where('uid', '==', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(docsToCompletions(snap.docs.map((d) => d.data())));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function setHabitCompletionInFirestore(
  uid: string,
  habitId: string,
  dateStr: string,
  completed: boolean,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanHabitId = sanitizeDocId(habitId, 'hab');
  const cleanDate = normalizeDateStr(dateStr);
  const completionId = buildCompletionDocId(cleanHabitId, cleanDate);
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/habitCompletions/${completionId}`;
  const ref = doc(db, 'users', userDocId, 'habitCompletions', completionId);

  // Merge=true preserves existing record and updates completed/completedAt/updatedAt cleanly
  await runTrackedWrite(
    `completion:${completionId}`,
    `Save habit completion (${cleanDate})`,
    OperationType.WRITE,
    path,
    () =>
      setDoc(
        ref,
        {
          completionId,
          uid,
          habitId: cleanHabitId,
          completionDate: cleanDate,
          completed: Boolean(completed),
          completedAt: completed ? serverTimestamp() : null,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'habit_completion',
        payload: { habitId: cleanHabitId, dateStr: cleanDate, completed: Boolean(completed) },
      },
    }
  );
}
