import {
  collection,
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
import { Task } from '../../types';
import { getUserDocId, runTrackedWrite, sanitizeDocId, timestampToIso } from './common';

export interface CloudHabitRecord {
  habitId: string;
  uid: string;
  title: string;
  description: string;
  starred: boolean;
  order: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

function mapDocToTask(data: Record<string, any>): Task {
  return {
    id: String(data.habitId || ''),
    uid: String(data.uid || ''),
    title: String(data.title || 'Habit'),
    isStarred: Boolean(data.starred),
    createdAt: timestampToIso(data.createdAt),
  };
}

export async function fetchAllUserHabits(uid: string): Promise<{
  activeTasks: Task[];
  allHabits: CloudHabitRecord[];
}> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/habits`;
  try {
    const q = query(collection(db, 'users', userDocId, 'habits'), where('uid', '==', uid));
    const snap = await getDocs(q);
    const allHabits: CloudHabitRecord[] = [];
    snap.forEach((d) => {
      const data = d.data();
      allHabits.push({
        habitId: String(data.habitId || d.id),
        uid: String(data.uid || uid),
        title: String(data.title || 'Habit'),
        description: String(data.description || ''),
        starred: Boolean(data.starred),
        order: typeof data.order === 'number' ? data.order : 0,
        archived: Boolean(data.archived),
        createdAt: timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      });
    });

    allHabits.sort((a, b) => {
      if (a.starred !== b.starred) return Number(b.starred) - Number(a.starred);
      if (a.order !== b.order) return a.order - b.order;
      return a.createdAt.localeCompare(b.createdAt);
    });

    const activeTasks = allHabits
      .filter((h) => !h.archived)
      .map((h) => ({
        id: h.habitId,
        uid: h.uid,
        title: h.title,
        isStarred: h.starred,
        createdAt: h.createdAt,
      }));

    return { activeTasks, allHabits };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeActiveHabits(
  uid: string,
  onData: (tasks: Task[]) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/habits`;
  const q = query(collection(db, 'users', userDocId, 'habits'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const rows: (Task & { order: number; archived: boolean })[] = [];
      snap.forEach((d) => {
        const data = d.data();
        if (data.archived === true) return;
        rows.push({
          ...mapDocToTask(data),
          order: typeof data.order === 'number' ? data.order : 0,
          archived: Boolean(data.archived),
        });
      });
      rows.sort((a, b) => {
        const starDiff = Number(Boolean(b.isStarred)) - Number(Boolean(a.isStarred));
        if (starDiff !== 0) return starDiff;
        if (a.order !== b.order) return a.order - b.order;
        return (a.createdAt || '').localeCompare(b.createdAt || '');
      });
      onData(rows.map(({ order: _o, archived: _a, ...task }) => task));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createHabitInFirestore(
  uid: string,
  habit: {
    habitId: string;
    title: string;
    description?: string;
    starred: boolean;
    order: number;
  },
  options?: { skipOfflineQueue?: boolean; isReplay?: boolean }
): Promise<void> {
  const habitId = sanitizeDocId(habit.habitId, 'hab');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/habits/${habitId}`;
  const ref = doc(db, 'users', userDocId, 'habits', habitId);
  const title = (habit.title.trim() || 'New Task').slice(0, 200);
  const description = String(habit.description || '').slice(0, 500);

  await runTrackedWrite(
    `habit-create:${habitId}`,
    `Create habit "${title}"`,
    OperationType.CREATE,
    path,
    async () => {
      if (options?.isReplay) {
        try {
          const snap = await getDoc(ref);
          if (snap.exists()) return;
        } catch {
          // Proceed with setDoc if check cannot run
        }
      }
      await setDoc(ref, {
        habitId,
        uid,
        title,
        description,
        starred: Boolean(habit.starred),
        order: Number.isFinite(habit.order) && habit.order >= 0 ? habit.order : 0,
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'habit_create',
        payload: { habit },
      },
    }
  );
}

export async function updateHabitTitleInFirestore(
  uid: string,
  habitId: string,
  title: string,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanId = sanitizeDocId(habitId, 'hab');
  const cleanTitle = (title.trim() || 'Task').slice(0, 200);
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/habits/${cleanId}`;
  const ref = doc(db, 'users', userDocId, 'habits', cleanId);

  await runTrackedWrite(
    `habit-update:${cleanId}`,
    `Update habit "${cleanTitle}"`,
    OperationType.UPDATE,
    path,
    () =>
      updateDoc(ref, {
        title: cleanTitle,
        updatedAt: serverTimestamp(),
      }),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'habit_update_title',
        payload: { habitId: cleanId, title: cleanTitle },
      },
    }
  );
}

export async function archiveHabitInFirestore(
  uid: string,
  habitId: string,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanId = sanitizeDocId(habitId, 'hab');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/habits/${cleanId}`;
  const ref = doc(db, 'users', userDocId, 'habits', cleanId);

  await runTrackedWrite(
    `habit-archive:${cleanId}`,
    'Archive habit',
    OperationType.UPDATE,
    path,
    () =>
      updateDoc(ref, {
        archived: true,
        updatedAt: serverTimestamp(),
      }),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'habit_archive',
        payload: { habitId: cleanId },
      },
    }
  );
}
