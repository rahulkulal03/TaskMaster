import {
  eachDayOfInterval,
  endOfMonth,
  format,
  isSameMonth,
  startOfMonth,
  subDays,
  subMonths,
} from 'date-fns';
import { getOfflineMutationQueue } from '../services/offlineStore';
import {
  ActivityLogItem,
  BreakSettings,
  Completions,
  Reminder,
  Task,
  Workout,
} from '../types';
import {
  calculateRankingState,
  getDayCompletionCount,
  PersistedRankingStats,
  RankingSummary,
} from './ranking';
import { enqueueAndSyncCloudMutation, fetchCloudActivities } from '../services/firestoreSync';
import { isPRStorageWorkout } from './exercisePRs';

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
  rankingStats?: PersistedRankingStats;
}): ActivityDashboardMetrics {
  const {
    tasks,
    completions,
    workouts,
    reminders,
    completedRemindersCount,
    breakSettings,
    rankingStats,
  } = params;

  const today = new Date();
  const todayStr = format(today, 'yyyy-MM-dd');

  const ranking = calculateRankingState(
    tasks,
    completions,
    rankingStats ?? { longestStreak: 0, unlockedBadges: {} },
    breakSettings
  );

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
    (w) =>
      !isPRStorageWorkout(w) &&
      ((Array.isArray(w.exercises) && w.exercises.length > 0) || Boolean(w.completed))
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
// Activity Log (Cloud Firestore + offline localStorage fallback)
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

export function writeLocalActivity(uid: string, items: ActivityLogItem[]): void {
  try {
    localStorage.setItem(LOCAL_ACTIVITY_KEY(uid), JSON.stringify(items.slice(0, 60)));
  } catch {
    // Ignore storage quota errors
  }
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
  const { uid, activityType, description, metadata } = params;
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

  void enqueueAndSyncCloudMutation(
    uid,
    `activity_${id}`,
    localItem.description,
    'activity_log',
    { item: localItem }
  );

  return localItem;
}

export async function fetchUserActivities(uid: string, maxItems: number = 20): Promise<{
  items: ActivityLogItem[];
  fromCache: boolean;
}> {
  const localItems = readLocalActivity(uid);
  const remoteItems = await fetchCloudActivities(uid);
  if (remoteItems !== null) {
    const queue = await getOfflineMutationQueue(uid).catch(() => []);
    const pendingActivityIds = new Set<string>();
    for (const op of queue) {
      if (op.kind === 'activity_log' || op.kind === 'activity_entry') {
        const pendingItem = (op.payload?.item || op.payload) as ActivityLogItem | undefined;
        if (pendingItem?.id) pendingActivityIds.add(pendingItem.id);
      }
    }

    const remoteIds = new Set(remoteItems.map((item) => item.id));
    const unsyncedLocal = localItems.filter(
      (item) => pendingActivityIds.has(item.id) && !remoteIds.has(item.id)
    );
    const merged = [...unsyncedLocal, ...remoteItems].sort((a, b) =>
      String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
    );
    writeLocalActivity(uid, merged);
    return { items: merged.slice(0, maxItems), fromCache: unsyncedLocal.length > 0 };
  }
  return { items: localItems.slice(0, maxItems), fromCache: true };
}

export function getMonthLabel(date: Date = new Date()): { current: string; prev: string } {
  const prev = subMonths(date, 1);
  return {
    current: isSameMonth(date, new Date()) ? format(date, 'MMM') : format(date, 'MMM'),
    prev: format(prev, 'MMM'),
  };
}
