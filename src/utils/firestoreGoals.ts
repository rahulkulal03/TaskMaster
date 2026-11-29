import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  ensureUserDocument,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { getUserDocId } from '../services/firestore/common';
import { GoalCategory, GoalItem, GoalPriority } from '../types';
import { logUserActivity } from './activityAnalytics';

export interface GoalUserMeta {
  username?: string | null;
  displayName?: string | null;
  email?: string | null;
  authProvider?: 'password' | 'google' | 'both';
}

export interface CreateGoalInput {
  title: string;
  description: string;
  category: GoalCategory;
  targetDate: string;
  priority: GoalPriority;
}

export interface UpdateGoalInput {
  title?: string;
  description?: string;
  category?: GoalCategory;
  targetDate?: string;
  priority?: GoalPriority;
  progress?: number;
  completed?: boolean;
}

const GOALS_CACHE_KEY = (uid: string) => `taskmaster_goals_${uid}`;

function readGoalsCache(uid: string): GoalItem[] {
  try {
    const raw = localStorage.getItem(GOALS_CACHE_KEY(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGoalsCache(uid: string, goals: GoalItem[]): void {
  try {
    localStorage.setItem(GOALS_CACHE_KEY(uid), JSON.stringify(goals));
  } catch {
    // Ignore storage quota errors
  }
}

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as any).toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function sortGoals(items: GoalItem[]): GoalItem[] {
  return [...items].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function fetchUserGoals(uid: string): Promise<{
  goals: GoalItem[];
  fromCache: boolean;
}> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/goals`;
  try {
    const q = query(collection(db, 'users', userDocId, 'goals'), where('uid', '==', uid));
    const snap = await getDocs(q);
    const goals: GoalItem[] = sortGoals(
      snap.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          uid: String(data.uid || uid),
          title: String(data.title || ''),
          description: String(data.description || ''),
          category: (data.category as GoalCategory) || 'Other',
          targetDate: String(data.targetDate || ''),
          priority: (data.priority as GoalPriority) || 'Medium',
          progress: Math.max(0, Math.min(100, Number(data.progress ?? 0))),
          completed: Boolean(data.completed),
          createdAt: toIso(data.createdAt),
          updatedAt: toIso(data.updatedAt),
        };
      })
    );
    writeGoalsCache(uid, goals);
    return { goals, fromCache: false };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      // Graceful fallback to cached goals if offline or Firestore is unavailable
    }
    return { goals: sortGoals(readGoalsCache(uid)), fromCache: true };
  }
}

export async function createUserGoal(
  uid: string,
  input: CreateGoalInput,
  userMeta?: GoalUserMeta
): Promise<{ goal: GoalItem; syncedToCloud: boolean }> {
  const id = `goal_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();

  const goal: GoalItem = {
    id,
    uid,
    title: input.title.trim().slice(0, 160),
    description: input.description.trim().slice(0, 1000),
    category: input.category,
    targetDate: input.targetDate,
    priority: input.priority,
    progress: 0,
    completed: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const cached = readGoalsCache(uid);
  writeGoalsCache(uid, sortGoals([goal, ...cached]));

  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/goals/${id}`;
  try {
    await ensureUserDocument({
      uid,
      username: userMeta?.username,
      displayName: userMeta?.displayName,
      email: userMeta?.email,
      authProvider: userMeta?.authProvider,
    });
    await setDoc(doc(db, 'users', userDocId, 'goals', id), {
      id,
      uid,
      title: goal.title,
      description: goal.description,
      category: goal.category,
      targetDate: goal.targetDate,
      priority: goal.priority,
      progress: 0,
      completed: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    void logUserActivity({
      uid,
      activityType: 'goal_created',
      description: `Created goal: ${goal.title}`,
      metadata: { category: goal.category, priority: goal.priority },
      userMeta,
    });
    return { goal, syncedToCloud: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateUserGoal(
  uid: string,
  currentGoal: GoalItem,
  updates: UpdateGoalInput,
  userMeta?: GoalUserMeta
): Promise<{ goal: GoalItem; syncedToCloud: boolean }> {
  const nextProgress =
    typeof updates.progress === 'number'
      ? Math.max(0, Math.min(100, Math.round(updates.progress)))
      : currentGoal.progress;
  const nextCompleted =
    typeof updates.completed === 'boolean'
      ? updates.completed
      : nextProgress >= 100;
  const normalizedProgress = nextCompleted ? 100 : nextProgress >= 100 ? 90 : nextProgress;

  const updatedGoal: GoalItem = {
    ...currentGoal,
    title: (updates.title ?? currentGoal.title).trim().slice(0, 160),
    description: (updates.description ?? currentGoal.description).trim().slice(0, 1000),
    category: updates.category ?? currentGoal.category,
    targetDate: updates.targetDate ?? currentGoal.targetDate,
    priority: updates.priority ?? currentGoal.priority,
    progress: normalizedProgress,
    completed: nextCompleted,
    updatedAt: new Date().toISOString(),
  };

  const cached = readGoalsCache(uid);
  writeGoalsCache(
    uid,
    sortGoals(cached.map((g) => (g.id === currentGoal.id ? updatedGoal : g)))
  );

  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/goals/${currentGoal.id}`;
  try {
    await ensureUserDocument({
      uid,
      username: userMeta?.username,
      displayName: userMeta?.displayName,
      email: userMeta?.email,
      authProvider: userMeta?.authProvider,
    });
    await updateDoc(doc(db, 'users', userDocId, 'goals', currentGoal.id), {
      title: updatedGoal.title,
      description: updatedGoal.description,
      category: updatedGoal.category,
      targetDate: updatedGoal.targetDate,
      priority: updatedGoal.priority,
      progress: updatedGoal.progress,
      completed: updatedGoal.completed,
      updatedAt: serverTimestamp(),
    });
    if (!currentGoal.completed && updatedGoal.completed) {
      void logUserActivity({
        uid,
        activityType: 'goal_completed',
        description: `Completed goal: ${updatedGoal.title}`,
        metadata: { category: updatedGoal.category },
        userMeta,
      });
    }
    return { goal: updatedGoal, syncedToCloud: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserGoal(uid: string, goalId: string): Promise<void> {
  const cached = readGoalsCache(uid);
  writeGoalsCache(
    uid,
    cached.filter((g) => g.id !== goalId)
  );

  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/goals/${goalId}`;
  try {
    await deleteDoc(doc(db, 'users', userDocId, 'goals', goalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function getCachedGoals(uid: string): GoalItem[] {
  return sortGoals(readGoalsCache(uid));
}
