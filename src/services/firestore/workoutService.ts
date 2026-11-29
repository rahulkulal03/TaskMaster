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
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../../firebase';
import { Workout, WorkoutExercise } from '../../types';
import { getUserDocId, normalizeDateStr, runTrackedWrite, sanitizeDocId } from './common';

export interface CloudWorkoutEntry {
  workoutId: string;
  uid: string;
  exerciseId: string;
  exerciseName: string;
  category: string;
  date: string;
  sets: number;
  reps: number;
  weight: number;
  completed: boolean;
  notes: string;
  image?: string;
  targetMuscles?: string[];
}

function groupEntriesToWorkouts(entries: CloudWorkoutEntry[]): Workout[] {
  const byDate = new Map<string, WorkoutExercise[]>();
  for (const entry of entries) {
    if (!entry.date) continue;
    const list = byDate.get(entry.date) || [];
    list.push({
      id: entry.workoutId,
      name: entry.exerciseName,
      category: entry.category,
      sets: entry.sets,
      reps: entry.reps,
      weight: entry.weight,
      completed: entry.completed,
      image: entry.image,
      targetMuscles: entry.targetMuscles,
    });
    byDate.set(entry.date, list);
  }

  return Array.from(byDate.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, exercises]) => ({
      id: `workout_${date}`,
      date,
      exercises,
      completed: exercises.length > 0 && exercises.every((e) => e.completed),
    }));
}

function mapDocToWorkoutEntry(data: Record<string, any>): CloudWorkoutEntry {
  return {
    workoutId: String(data.workoutId || ''),
    uid: String(data.uid || ''),
    exerciseId: String(data.exerciseId || data.workoutId || 'ex'),
    exerciseName: String(data.exerciseName || 'Exercise'),
    category: String(data.category || 'General'),
    date: String(data.date || ''),
    sets: typeof data.sets === 'number' ? data.sets : 3,
    reps: typeof data.reps === 'number' ? data.reps : 10,
    weight: typeof data.weight === 'number' ? data.weight : 0,
    completed: Boolean(data.completed),
    notes: typeof data.notes === 'string' ? data.notes : '',
    image: typeof data.image === 'string' && data.image ? data.image : undefined,
    targetMuscles: Array.isArray(data.targetMuscles)
      ? data.targetMuscles.filter((m): m is string => typeof m === 'string')
      : undefined,
  };
}

export async function fetchWorkouts(uid: string): Promise<{
  workouts: Workout[];
  rawCount: number;
}> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/workouts`;
  try {
    const q = query(collection(db, 'users', userDocId, 'workouts'), where('uid', '==', uid));
    const snap = await getDocs(q);
    const entries = snap.docs.map((d) => mapDocToWorkoutEntry(d.data()));
    return { workouts: groupEntriesToWorkouts(entries), rawCount: entries.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeWorkouts(
  uid: string,
  onData: (workouts: Workout[]) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/workouts`;
  const q = query(collection(db, 'users', userDocId, 'workouts'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const entries = snap.docs.map((d) => mapDocToWorkoutEntry(d.data()));
      onData(groupEntriesToWorkouts(entries));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createWorkoutEntryInFirestore(
  uid: string,
  entry: {
    workoutId: string;
    exerciseId: string;
    exerciseName: string;
    category: string;
    date: string;
    sets: number;
    reps: number;
    weight: number;
    completed?: boolean;
    notes?: string;
    image?: string;
    targetMuscles?: string[];
  },
  options?: { skipOfflineQueue?: boolean; isReplay?: boolean }
): Promise<void> {
  const workoutId = sanitizeDocId(entry.workoutId, 'wrk');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/workouts/${workoutId}`;
  const ref = doc(db, 'users', userDocId, 'workouts', workoutId);

  const payload: Record<string, any> = {
    workoutId,
    uid,
    exerciseId: (String(entry.exerciseId || workoutId).trim() || workoutId).slice(0, 128),
    exerciseName: (String(entry.exerciseName || 'Exercise').trim() || 'Exercise').slice(0, 160),
    category: (String(entry.category || 'General').trim() || 'General').slice(0, 80),
    date: normalizeDateStr(entry.date),
    sets: Math.min(100, Math.max(1, Math.floor(entry.sets || 3))),
    reps: Math.min(1000, Math.max(1, Math.floor(entry.reps || 10))),
    weight: Math.min(2000, Math.max(0, Number(entry.weight) || 0)),
    completed: Boolean(entry.completed),
    notes: String(entry.notes || '').slice(0, 500),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (entry.image && entry.image.length <= 500) {
    payload.image = entry.image;
  }
  if (Array.isArray(entry.targetMuscles) && entry.targetMuscles.length > 0) {
    const cleanMuscles = entry.targetMuscles
      .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
      .slice(0, 20);
    if (cleanMuscles.length > 0) {
      payload.targetMuscles = cleanMuscles;
    }
  }

  await runTrackedWrite(
    `workout-create:${workoutId}`,
    `Log exercise "${payload.exerciseName}"`,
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
        kind: 'workout_create',
        payload: { entry },
      },
    }
  );
}

export async function updateWorkoutEntryParamsInFirestore(
  uid: string,
  workoutId: string,
  updates: { sets: number; reps: number; weight: number; notes?: string },
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanId = sanitizeDocId(workoutId, 'wrk');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/workouts/${cleanId}`;
  const ref = doc(db, 'users', userDocId, 'workouts', cleanId);

  await runTrackedWrite(
    `workout-update:${cleanId}`,
    'Update workout sets/reps',
    OperationType.UPDATE,
    path,
    () =>
      updateDoc(ref, {
        sets: Math.min(100, Math.max(1, Math.floor(updates.sets || 3))),
        reps: Math.min(1000, Math.max(1, Math.floor(updates.reps || 10))),
        weight: Math.min(2000, Math.max(0, Number(updates.weight) || 0)),
        notes: String(updates.notes || '').slice(0, 500),
        updatedAt: serverTimestamp(),
      }),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'workout_update',
        payload: { workoutId: cleanId, updates },
      },
    }
  );
}

export async function toggleWorkoutEntryCompletedInFirestore(
  uid: string,
  workoutId: string,
  completed: boolean,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanId = sanitizeDocId(workoutId, 'wrk');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/workouts/${cleanId}`;
  const ref = doc(db, 'users', userDocId, 'workouts', cleanId);

  await runTrackedWrite(
    `workout-toggle:${cleanId}`,
    completed ? 'Complete exercise' : 'Reopen exercise',
    OperationType.UPDATE,
    path,
    () =>
      updateDoc(ref, {
        completed: Boolean(completed),
        updatedAt: serverTimestamp(),
      }),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'workout_toggle',
        payload: { workoutId: cleanId, completed: Boolean(completed) },
      },
    }
  );
}

export async function deleteWorkoutEntryInFirestore(
  uid: string,
  workoutId: string,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const cleanId = sanitizeDocId(workoutId, 'wrk');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/workouts/${cleanId}`;
  const ref = doc(db, 'users', userDocId, 'workouts', cleanId);

  await runTrackedWrite(
    `workout-delete:${cleanId}`,
    'Remove workout exercise',
    OperationType.DELETE,
    path,
    () => deleteDoc(ref),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'workout_delete',
        payload: { workoutId: cleanId },
      },
    }
  );
}

export async function clearWorkoutDateInFirestore(
  uid: string,
  workoutIds: string[],
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  if (workoutIds.length === 0) return;
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/workouts`;
  await runTrackedWrite(
    `workout-clear:${workoutIds.join('_').slice(0, 40)}`,
    'Clear workout day',
    OperationType.DELETE,
    path,
    async () => {
      const batch = writeBatch(db);
      for (const id of workoutIds) {
        const cleanId = sanitizeDocId(id, 'wrk');
        batch.delete(doc(db, 'users', userDocId, 'workouts', cleanId));
      }
      await batch.commit();
    },
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'workout_clear_day',
        payload: { workoutIds },
      },
    }
  );
}
