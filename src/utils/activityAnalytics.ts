import {
  addDays,
  eachDayOfInterval,
  endOfMonth,
  format,
  isSameMonth,
  startOfMonth,
  subDays,
  subMonths,
} from 'date-fns';
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  ActivityLogItem,
  BreakSettings,
  Completions,
  Reminder,
  Task,
  Workout,
} from '../types';
import {
  db,
  ensureUserDocument,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { getUserDocId } from '../services/firestore/common';
import {
  calculateRankingState,
  getDayCompletionCount,
  RankingSummary,
} from './ranking';

export interface DailyPoint {
  dateStr: string;
  label: string;
  completed: number;
  total: number;
  percent: number;
  isToday: boolean;
}

export interface WeeklyBucket {
  label: string;
  completed: number;
  total: number;
  percent: number;
}

export interface WorkoutDayPoint {
  dateStr: string;
  label: string;
  sessions: number;
  sets: number;
  exercises: number;
  isToday: boolean;
}

export interface ActivityDashboardMetrics {
  dailyCompleted: number;
  dailyTotal: number;
  dailyPercent: number;
  weeklyPercent: number;
  prevWeeklyPercent: number;
  weeklyDelta: number;
  weeklyDays: DailyPoint[];
  monthlyPercent: number;
  prevMonthlyPercent: number;
  monthlyDelta: number;
  monthlyCompleted: number;
  monthlyTotal: number;
  monthlyWeeks: WeeklyBucket[];
  currentStreak: number;
  longestStreak: number;
  totalCompletedHabits: number;
  totalWorkoutSessions: number;
  totalExerciseSets: number;
  workoutThisWeekSessions: number;
  workoutPrevWeekSessions: number;
  workoutWeeklyDelta: number;
  workoutDays: WorkoutDayPoint[];
  totalRemindersCompleted: number;
  ranking: RankingSummary;
  hasAnyAllStarredDay: boolean;
}

function countTasksActiveOnDate(tasks: Task[], dateStr: string): number {
  if (tasks.length === 0) return 0;
  let count = 0;
  for (const task of tasks) {
    if (!task.createdAt) {
      count += 1;
    } else {
      const createdDate = new Date(task.createdAt);
      if (!Number.isNaN(createdDate.getTime())) {
        if (format(createdDate, 'yyyy-MM-dd') <= dateStr) {
          count += 1;
        }
      } else {
        count += 1;
      }
    }
  }
  return count > 0 ? count : tasks.length;
}

export function computeActivityAnalytics(params: {
  tasks: Task[];
  completions: Completions;
  workouts: Workout[];
  reminders: Reminder[];
  completedRemindersCount: number;
  breakSettings?: BreakSettings;
}): ActivityDashboardMetrics {
  const {
    tasks,
    completions,
    workouts,
    reminders,
    completedRemindersCount,
    breakSettings,
  } = params;

  const today = new Date();
  const todayStr = format(today, 'yyyy-MM-dd');

  const ranking = calculateRankingState(tasks, completions, undefined, breakSettings);

  // 1. Daily Habit Completion
  const dailyTotal = tasks.length;
  const dailyCompleted = getDayCompletionCount(tasks, completions, todayStr);
  const dailyPercent =
    dailyTotal > 0 ? Math.min(100, Math.round((dailyCompleted / dailyTotal) * 100)) : 0;

  // 2. Weekly Habit Performance (last 7 days vs previous 7 days)
  const weeklyDays: DailyPoint[] = [];
  let weeklyCompletedSum = 0;
  let weeklyTotalSum = 0;

  for (let i = 6; i >= 0; i--) {
    const d = subDays(today, i);
    const dStr = format(d, 'yyyy-MM-dd');
    const completed = getDayCompletionCount(tasks, completions, dStr);
    const total = countTasksActiveOnDate(tasks, dStr);
    const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;
    weeklyCompletedSum += completed;
    weeklyTotalSum += total;
    weeklyDays.push({
      dateStr: dStr,
      label: format(d, 'EEE'),
      completed,
      total,
      percent,
      isToday: dStr === todayStr,
    });
  }

  let prevWeeklyCompletedSum = 0;
  let prevWeeklyTotalSum = 0;
  for (let i = 13; i >= 7; i--) {
    const d = subDays(today, i);
    const dStr = format(d, 'yyyy-MM-dd');
    prevWeeklyCompletedSum += getDayCompletionCount(tasks, completions, dStr);
    prevWeeklyTotalSum += countTasksActiveOnDate(tasks, dStr);
  }

  const weeklyPercent =
    weeklyTotalSum > 0 ? Math.min(100, Math.round((weeklyCompletedSum / weeklyTotalSum) * 100)) : 0;
  const prevWeeklyPercent =
    prevWeeklyTotalSum > 0
      ? Math.min(100, Math.round((prevWeeklyCompletedSum / prevWeeklyTotalSum) * 100))
      : 0;
  const weeklyDelta = weeklyPercent - prevWeeklyPercent;

  // 3. Monthly Habit Performance (current month up to today vs previous month)
  const monthStart = startOfMonth(today);
  const monthDays = eachDayOfInterval({ start: monthStart, end: today });

  let monthlyCompleted = 0;
  let monthlyTotal = 0;
  const weekBucketsMap = new Map<number, { completed: number; total: number }>();

  monthDays.forEach((day, idx) => {
    const dStr = format(day, 'yyyy-MM-dd');
    const c = getDayCompletionCount(tasks, completions, dStr);
    const tot = countTasksActiveOnDate(tasks, dStr);
    monthlyCompleted += c;
    monthlyTotal += tot;

    const weekIdx = Math.floor(idx / 7);
    const bucket = weekBucketsMap.get(weekIdx) || { completed: 0, total: 0 };
    bucket.completed += c;
    bucket.total += tot;
    weekBucketsMap.set(weekIdx, bucket);
  });

  const monthlyWeeks: WeeklyBucket[] = Array.from(weekBucketsMap.entries()).map(
    ([idx, bucket]) => ({
      label: `W${idx + 1}`,
      completed: bucket.completed,
      total: bucket.total,
      percent:
        bucket.total > 0 ? Math.min(100, Math.round((bucket.completed / bucket.total) * 100)) : 0,
    })
  );

  const prevMonthRef = subMonths(today, 1);
  const prevMonthDays = eachDayOfInterval({
    start: startOfMonth(prevMonthRef),
    end: endOfMonth(prevMonthRef),
  });
  let prevMonthlyCompleted = 0;
  let prevMonthlyTotal = 0;
  for (const day of prevMonthDays) {
    const dStr = format(day, 'yyyy-MM-dd');
    prevMonthlyCompleted += getDayCompletionCount(tasks, completions, dStr);
    prevMonthlyTotal += countTasksActiveOnDate(tasks, dStr);
  }

  const monthlyPercent =
    monthlyTotal > 0 ? Math.min(100, Math.round((monthlyCompleted / monthlyTotal) * 100)) : 0;
  const prevMonthlyPercent =
    prevMonthlyTotal > 0
      ? Math.min(100, Math.round((prevMonthlyCompleted / prevMonthlyTotal) * 100))
      : 0;
  const monthlyDelta = monthlyPercent - prevMonthlyPercent;

  // 4. Total Completed Habits & All-Starred Daily Check
  let totalCompletedHabits = 0;
  const activeDatesSet = new Set<string>();
  Object.values(completions).forEach((dateMap) => {
    if (!dateMap) return;
    Object.entries(dateMap).forEach(([dStr, done]) => {
      if (done) {
        totalCompletedHabits += 1;
        activeDatesSet.add(dStr);
      }
    });
  });

  const starredTasks = tasks.filter((t) => Boolean(t.isStarred));
  let hasAnyAllStarredDay = false;
  if (starredTasks.length > 0) {
    for (const dStr of activeDatesSet) {
      if (starredTasks.every((t) => Boolean(completions[t.id]?.[dStr]))) {
        hasAnyAllStarredDay = true;
        break;
      }
    }
  }

  // 5. Workouts & Exercise Sets
  const activeWorkouts = workouts.filter(
    (w) => (Array.isArray(w.exercises) && w.exercises.length > 0) || Boolean(w.completed)
  );
  const totalWorkoutSessions = activeWorkouts.length;
  let totalExerciseSets = 0;
  for (const w of activeWorkouts) {
    for (const ex of w.exercises || []) {
      totalExerciseSets += Number(ex.sets) > 0 ? Number(ex.sets) : 0;
    }
  }

  // Last 7 days workout activity chart + comparison vs prior 7 days
  const workoutDays: WorkoutDayPoint[] = [];
  let workoutThisWeekSessions = 0;
  let workoutPrevWeekSessions = 0;

  for (let i = 6; i >= 0; i--) {
    const d = subDays(today, i);
    const dStr = format(d, 'yyyy-MM-dd');
    const dayWorkouts = activeWorkouts.filter((w) => w.date === dStr);
    let sets = 0;
    let exercises = 0;
    dayWorkouts.forEach((w) => {
      exercises += (w.exercises || []).length;
      (w.exercises || []).forEach((ex) => {
        sets += Number(ex.sets) > 0 ? Number(ex.sets) : 0;
      });
    });
    workoutThisWeekSessions += dayWorkouts.length;
    workoutDays.push({
      dateStr: dStr,
      label: format(d, 'EEE'),
      sessions: dayWorkouts.length,
      sets,
      exercises,
      isToday: dStr === todayStr,
    });
  }

  for (let i = 13; i >= 7; i--) {
    const dStr = format(subDays(today, i), 'yyyy-MM-dd');
    workoutPrevWeekSessions += activeWorkouts.filter((w) => w.date === dStr).length;
  }
  const workoutWeeklyDelta = workoutThisWeekSessions - workoutPrevWeekSessions;

  // 6. Total Reminders Completed
  const activeCompletedReminders = reminders.filter((r) => Boolean(r.completed)).length;
  const totalRemindersCompleted = Math.max(completedRemindersCount, activeCompletedReminders);

  return {
    dailyCompleted,
    dailyTotal,
    dailyPercent,
    weeklyPercent,
    prevWeeklyPercent,
    weeklyDelta,
    weeklyDays,
    monthlyPercent,
    prevMonthlyPercent,
    monthlyDelta,
    monthlyCompleted,
    monthlyTotal,
    monthlyWeeks,
    currentStreak: ranking.currentStreak,
    longestStreak: ranking.longestStreak,
    totalCompletedHabits,
    totalWorkoutSessions,
    totalExerciseSets,
    workoutThisWeekSessions,
    workoutPrevWeekSessions,
    workoutWeeklyDelta,
    workoutDays,
    totalRemindersCompleted,
    ranking,
    hasAnyAllStarredDay,
  };
}

// ============================================================================
// Firestore Activity Log Sync (users/{uid}/activity/{activityId})
// ============================================================================

const LOCAL_ACTIVITY_KEY = (uid: string) => `taskmaster_activity_${uid}`;

function readLocalActivity(uid: string): ActivityLogItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACTIVITY_KEY(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalActivity(uid: string, items: ActivityLogItem[]): void {
  try {
    localStorage.setItem(LOCAL_ACTIVITY_KEY(uid), JSON.stringify(items.slice(0, 60)));
  } catch {
    // Ignore storage quota errors
  }
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (val && typeof (val as any).toDate === 'function') {
    return (val as any).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function logUserActivity(params: {
  uid: string;
  activityType: string;
  description: string;
  date?: string;
  metadata?: Record<string, string | number | boolean>;
  userMeta?: {
    username?: string | null;
    displayName?: string | null;
    email?: string | null;
    authProvider?: 'password' | 'google' | 'both';
  };
}): Promise<ActivityLogItem> {
  const { uid, activityType, description, metadata, userMeta } = params;
  const dateStr = params.date || format(new Date(), 'yyyy-MM-dd');
  const id = `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const nowIso = new Date().toISOString();

  const localItem: ActivityLogItem = {
    id,
    uid,
    activityType: activityType.slice(0, 60),
    description: description.slice(0, 400),
    date: dateStr,
    ...(metadata ? { metadata } : {}),
    createdAt: nowIso,
  };

  const existing = readLocalActivity(uid);
  writeLocalActivity(uid, [localItem, ...existing]);

  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/activity/${id}`;
  try {
    await ensureUserDocument({
      uid,
      username: userMeta?.username,
      displayName: userMeta?.displayName,
      email: userMeta?.email,
      authProvider: userMeta?.authProvider,
    });
    const payload: Record<string, unknown> = {
      id,
      uid,
      activityType: localItem.activityType,
      description: localItem.description,
      date: dateStr,
      createdAt: serverTimestamp(),
    };
    if (metadata && Object.keys(metadata).length > 0) {
      payload.metadata = metadata;
    }
    await setDoc(doc(db, 'users', userDocId, 'activity', id), payload);
  } catch (error) {
    // Log structured Firestore diagnostic without breaking primary user workflow
    try {
      handleFirestoreError(error, OperationType.CREATE, path);
    } catch {
      // Swallowed intentionally for non-blocking activity telemetry
    }
  }

  return localItem;
}

export async function fetchUserActivities(uid: string, maxItems: number = 20): Promise<{
  items: ActivityLogItem[];
  fromCache: boolean;
}> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/activity`;
  try {
    const q = query(collection(db, 'users', userDocId, 'activity'), where('uid', '==', uid));
    const snap = await getDocs(q);
    const items: ActivityLogItem[] = snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          uid: String(data.uid || uid),
          activityType: String(data.activityType || 'activity'),
          description: String(data.description || ''),
          date: String(data.date || format(new Date(), 'yyyy-MM-dd')),
          metadata:
            data.metadata && typeof data.metadata === 'object'
              ? (data.metadata as Record<string, string | number | boolean>)
              : undefined,
          createdAt: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, maxItems);

    if (items.length > 0) {
      writeLocalActivity(uid, items);
      return { items, fromCache: false };
    }
    const local = readLocalActivity(uid).slice(0, maxItems);
    return { items: local, fromCache: local.length > 0 };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      // Fall back to local cache gracefully if offline or Firestore rules not yet published
    }
    return { items: readLocalActivity(uid).slice(0, maxItems), fromCache: true };
  }
}

export function getMonthLabel(date: Date = new Date()): { current: string; prev: string } {
  const prev = subMonths(date, 1);
  return {
    current: isSameMonth(date, new Date()) ? format(date, 'MMM') : format(date, 'MMM'),
    prev: format(prev, 'MMM'),
  };
}
