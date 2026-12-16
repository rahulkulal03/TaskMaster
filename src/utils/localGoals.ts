import { GoalCategory, GoalItem, GoalPriority } from '../types';
import { enqueueAndSyncCloudMutation, fetchCloudGoals } from '../services/firestoreSync';
import { isOfflineNow } from '../services/localSync';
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

export function writeGoalsCache(uid: string, goals: GoalItem[]): void {
  try {
    localStorage.setItem(GOALS_CACHE_KEY(uid), JSON.stringify(goals));
  } catch {
    // Ignore storage quota errors
  }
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
  const remoteGoals = await fetchCloudGoals(uid);
  if (remoteGoals !== null) {
    const sorted = sortGoals(remoteGoals);
    writeGoalsCache(uid, sorted);
    return { goals: sorted, fromCache: false };
  }
  return { goals: sortGoals(readGoalsCache(uid)), fromCache: true };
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

  void enqueueAndSyncCloudMutation(
    uid,
    `goal_${id}`,
    `Create goal "${goal.title}"`,
    'goal_create',
    { goal }
  );

  void logUserActivity({
    uid,
    activityType: 'goal_created',
    description: `Created goal: ${goal.title}`,
    metadata: { category: goal.category, priority: goal.priority },
    userMeta,
  });

  return { goal, syncedToCloud: !isOfflineNow() };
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

  void enqueueAndSyncCloudMutation(
    uid,
    `goal_${updatedGoal.id}`,
    `Update goal "${updatedGoal.title}"`,
    'goal_update',
    { goal: updatedGoal }
  );

  if (!currentGoal.completed && updatedGoal.completed) {
    void logUserActivity({
      uid,
      activityType: 'goal_completed',
      description: `Completed goal: ${updatedGoal.title}`,
      metadata: { category: updatedGoal.category },
      userMeta,
    });
  }

  return { goal: updatedGoal, syncedToCloud: !isOfflineNow() };
}

export async function deleteUserGoal(uid: string, goalId: string): Promise<void> {
  const cached = readGoalsCache(uid);
  writeGoalsCache(
    uid,
    cached.filter((g) => g.id !== goalId)
  );

  void enqueueAndSyncCloudMutation(
    uid,
    `goal_delete_${goalId}`,
    `Delete goal`,
    'goal_delete',
    { goalId }
  );
}

export function getCachedGoals(uid: string): GoalItem[] {
  return sortGoals(readGoalsCache(uid));
}
