import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isFirestoreOfflineError,
  isFirestorePermissionError,
  OperationType,
  setFirestoreNetworkEnabled,
} from '../firebase';
import {
  AchievementRecord,
  ActivityLogItem,
  BodyMeasurementEntry,
  BreakSettings,
  Completions,
  GoalItem,
  LeaderboardEntry,
  Reminder,
  Task,
  Workout,
} from '../types';
import {
  isOfflineNow,
  normalizeDateStr,
  normalizeTimeStr,
  sanitizeDocId,
  setSyncStateDirect,
  timestampToIso,
} from './localSync';
import {
  enqueueOfflineMutation,
  getOfflineMutationQueue,
  OfflineMutationKind,
  OfflineSnapshotPayload,
  QueuedOfflineMutation,
  registerOfflineMutationExecutor,
  removeOfflineMutation,
  replayOfflineMutations,
} from './offlineStore';
import { getRankForStreak, RANK_TIERS, sanitizeBreakDates } from '../utils/ranking';
import { isVerifiedAdminSession } from '../utils/admin';

function isCurrentUserVerified(uid: string): boolean {
  const fbUser = auth.currentUser;
  if (!fbUser || !uid) return false;
  const hasGoogle = fbUser.providerData.some((p) => p.providerId === 'google.com');
  const verified = Boolean(fbUser.emailVerified || hasGoogle);
  if (!verified) return false;
  if (fbUser.uid === uid) return true;
  return isVerifiedAdminSession(fbUser);
}

function stripUndefined<T extends Record<string, any>>(obj: T): T {
  const clean: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean as T;
}

function buildSanitizedProfileFields(uid: string, raw: Record<string, any>) {
  return stripUndefined({
    uid,
    username: String(raw.username || 'user').slice(0, 64),
    displayName: String(raw.displayName || raw.username || 'User').slice(0, 120),
    ...(typeof raw.firstName === 'string' && raw.firstName
      ? { firstName: raw.firstName.slice(0, 80) }
      : {}),
    ...(typeof raw.lastName === 'string' && raw.lastName
      ? { lastName: raw.lastName.slice(0, 80) }
      : {}),
    email: String(raw.email || '').slice(0, 254),
    ...(typeof raw.dob === 'string' && raw.dob ? { dob: raw.dob.slice(0, 20) } : {}),
    ...(typeof raw.gender === 'string' && raw.gender ? { gender: raw.gender.slice(0, 32) } : {}),
    ...(typeof raw.height === 'string' && raw.height ? { height: raw.height.slice(0, 24) } : {}),
    ...(raw.heightUnit === 'cm' || raw.heightUnit === 'ft'
      ? { heightUnit: raw.heightUnit }
      : {}),
    ...(typeof raw.weight === 'string' && raw.weight ? { weight: raw.weight.slice(0, 24) } : {}),
    ...(raw.weightUnit === 'kg' || raw.weightUnit === 'lbs'
      ? { weightUnit: raw.weightUnit }
      : {}),
    ...(typeof raw.avatarUrl === 'string' && raw.avatarUrl.length <= 350000
      ? { avatarUrl: raw.avatarUrl }
      : {}),
    authProvider:
      raw.authProvider === 'google' || raw.authProvider === 'both' ? raw.authProvider : 'password',
    isProfileCreated: Boolean(raw.isProfileCreated),
    onboardingCompleted: Boolean(raw.onboardingCompleted),
    ...(typeof raw.accountCreatedAt === 'string' && raw.accountCreatedAt
      ? { accountCreatedAt: raw.accountCreatedAt.slice(0, 40) }
      : {}),
    ...(typeof raw.lastLoginAt === 'string' && raw.lastLoginAt
      ? { lastLoginAt: raw.lastLoginAt.slice(0, 40) }
      : {}),
  });
}

function buildSanitizedPreferencesFields(uid: string, raw: Record<string, any>) {
  return stripUndefined({
    uid,
    selectedTheme: String(raw.selectedTheme || 'dark').slice(0, 40),
    selectedLanguage: String(raw.selectedLanguage || 'en').slice(0, 16),
    selectedBadgeAnimation: String(
      raw.selectedBadgeAnimation || 'cinematic_particle_reveal'
    ).slice(0, 64),
    alarmTone: String(raw.alarmTone || 'alarm_1').slice(0, 64),
    customRingtoneName:
      raw.customRingtoneName === null || raw.customRingtoneName === undefined
        ? null
        : String(raw.customRingtoneName).slice(0, 160),
    ...(raw.customRingtoneData === null
      ? { customRingtoneData: null }
      : typeof raw.customRingtoneData === 'string' && raw.customRingtoneData.length <= 700000
      ? { customRingtoneData: raw.customRingtoneData }
      : {}),
    onboardingCompleted: Boolean(raw.onboardingCompleted),
  });
}

function buildSanitizedBreakSettingsFields(uid: string, raw: BreakSettings) {
  const cleanDates = sanitizeBreakDates(Array.isArray(raw.breakDates) ? raw.breakDates : []).slice(
    0,
    365
  );
  return {
    uid,
    sundayBreakEnabled: Boolean(raw.sundayBreakEnabled),
    breakDates: cleanDates,
  };
}

function buildSanitizedRankingStatsFields(uid: string, raw: Record<string, any>) {
  const unlockedBadges: Record<string, string> = {};
  if (raw.unlockedBadges && typeof raw.unlockedBadges === 'object') {
    Object.entries(raw.unlockedBadges)
      .slice(0, 32)
      .forEach(([k, v]) => {
        if (typeof v === 'string') {
          unlockedBadges[String(k).slice(0, 64)] = v.slice(0, 20);
        }
      });
  }

  return stripUndefined({
    uid,
    currentStreak: Math.max(0, Math.min(100000, Number(raw.currentStreak) || 0)),
    longestStreak: Math.max(0, Math.min(100000, Number(raw.longestStreak) || 0)),
    rankPoints: Math.max(0, Math.min(1000000, Number(raw.rankPoints) || 0)),
    currentRank: String(raw.currentRank || '').slice(0, 64),
    totalCompletedDays: Math.max(0, Math.min(100000, Number(raw.totalCompletedDays) || 0)),
    lastCompletedDate: String(raw.lastCompletedDate || '').slice(0, 20),
    unlockedBadges,
    ...(typeof raw.eliteAchievedDate === 'string' && raw.eliteAchievedDate
      ? { eliteAchievedDate: raw.eliteAchievedDate.slice(0, 20) }
      : {}),
  });
}

function buildSanitizedLeaderboardFields(
  uid: string,
  raw: {
    username?: string;
    currentRank?: string;
    rankPoints?: number;
    currentStreak?: number;
    longestStreak?: number;
    unlockedBadgeCount?: number;
  }
) {
  const rankPoints = Math.max(0, Math.min(1000000, Math.round(Number(raw.rankPoints) || 0)));
  const derivedRank = getRankForStreak(rankPoints)?.id || '';
  const cleanRank =
    typeof raw.currentRank === 'string' && raw.currentRank.trim()
      ? raw.currentRank.trim().slice(0, 64)
      : derivedRank;
  const cleanUsername =
    String(raw.username || 'user')
      .trim()
      .replace(/^@+/, '')
      .slice(0, 64) || 'user';

  return {
    uid,
    username: cleanUsername,
    currentRank: cleanRank,
    rankPoints,
    currentStreak: Math.max(0, Math.min(100000, Math.round(Number(raw.currentStreak) || 0))),
    longestStreak: Math.max(0, Math.min(100000, Math.round(Number(raw.longestStreak) || 0))),
    unlockedBadgeCount: Math.max(0, Math.min(32, Math.round(Number(raw.unlockedBadgeCount) || 0))),
  };
}

function buildSanitizedHabitFields(uid: string, task: Task, archived = false) {
  const id = sanitizeDocId(task.id, 'hab');
  return stripUndefined({
    id,
    uid,
    title: String(task.title || 'New Task').trim().slice(0, 200) || 'New Task',
    isStarred: Boolean(task.isStarred),
    archived: Boolean(archived),
    ...(typeof task.category === 'string' && task.category
      ? { category: task.category.slice(0, 64) }
      : {}),
    ...(typeof task.priority === 'string' && task.priority
      ? { priority: task.priority.slice(0, 32) }
      : {}),
    ...(typeof task.color === 'string' && task.color ? { color: task.color.slice(0, 32) } : {}),
    ...(typeof task.icon === 'string' && task.icon ? { icon: task.icon.slice(0, 64) } : {}),
    ...(typeof task.reminderTime === 'string' && task.reminderTime
      ? { reminderTime: task.reminderTime.slice(0, 16) }
      : {}),
    ...(typeof task.reminderEnabled === 'boolean'
      ? { reminderEnabled: task.reminderEnabled }
      : {}),
    ...(typeof task.createdAt === 'string' && task.createdAt
      ? { clientCreatedAt: task.createdAt.slice(0, 40) }
      : {}),
  });
}

function buildSanitizedReminderFields(uid: string, reminder: Reminder) {
  const id = sanitizeDocId(reminder.id, 'rem');
  return stripUndefined({
    id,
    uid,
    ...(typeof reminder.text === 'string' ? { text: reminder.text.slice(0, 300) } : {}),
    ...(typeof reminder.taskName === 'string'
      ? { taskName: reminder.taskName.slice(0, 200) }
      : {}),
    ...(typeof reminder.taskId === 'string' ? { taskId: reminder.taskId.slice(0, 128) } : {}),
    date: typeof reminder.date === 'string' && reminder.date.trim() ? normalizeDateStr(reminder.date) : '',
    time: typeof reminder.time === 'string' && reminder.time.trim() ? normalizeTimeStr(reminder.time) : '',
    completed: Boolean(reminder.completed),
    notified: Boolean(reminder.notified),
    ...(typeof reminder.enabled === 'boolean' ? { enabled: reminder.enabled } : {}),
  });
}

function buildSanitizedWorkoutFields(uid: string, workout: Workout) {
  const id = sanitizeDocId(workout.id, 'wrk');
  const exercises = (Array.isArray(workout.exercises) ? workout.exercises : [])
    .slice(0, 100)
    .map((ex) =>
      stripUndefined({
        id: sanitizeDocId(ex.id, 'ex'),
        name: String(ex.name || 'Exercise').slice(0, 140),
        category: String(ex.category || 'General').slice(0, 64),
        sets: Math.max(1, Number(ex.sets) || 1),
        reps: Math.max(0, Number(ex.reps) || 0),
        ...(typeof ex.weight === 'number' ? { weight: ex.weight } : {}),
        completed: Boolean(ex.completed),
        ...(typeof ex.image === 'string' && ex.image ? { image: ex.image.slice(0, 500) } : {}),
        ...(Array.isArray(ex.targetMuscles)
          ? { targetMuscles: ex.targetMuscles.slice(0, 12).map((m) => String(m).slice(0, 40)) }
          : {}),
      })
    );

  return stripUndefined({
    id,
    uid,
    ...(typeof workout.name === 'string' && workout.name
      ? { name: workout.name.slice(0, 160) }
      : {}),
    date: normalizeDateStr(workout.date),
    ...(typeof workout.completed === 'boolean' ? { completed: workout.completed } : {}),
    exercises,
  });
}

function buildSanitizedMeasurementFields(uid: string, entry: BodyMeasurementEntry) {
  const id = sanitizeDocId(entry.date || entry.id, 'bm');
  const cleanMeasurements: Record<string, number> = {};
  Object.entries(entry.measurements || {})
    .slice(0, 30)
    .forEach(([k, v]) => {
      const num = Number(v);
      if (Number.isFinite(num)) {
        cleanMeasurements[String(k).slice(0, 40)] = num;
      }
    });

  let cleanPrevious: Record<string, number> | undefined;
  if (entry.previousMeasurements && typeof entry.previousMeasurements === 'object') {
    cleanPrevious = {};
    Object.entries(entry.previousMeasurements)
      .slice(0, 30)
      .forEach(([k, v]) => {
        const num = Number(v);
        if (Number.isFinite(num)) {
          cleanPrevious![String(k).slice(0, 40)] = num;
        }
      });
  }

  return stripUndefined({
    id,
    uid,
    date: normalizeDateStr(entry.date),
    unit: entry.unit === 'cm' ? 'cm' : 'in',
    measurements: cleanMeasurements,
    ...(cleanPrevious ? { previousMeasurements: cleanPrevious } : {}),
    ...(typeof entry.notes === 'string' && entry.notes
      ? { notes: entry.notes.slice(0, 1000) }
      : {}),
  });
}

function buildSanitizedGoalFields(uid: string, goal: GoalItem) {
  const id = sanitizeDocId(goal.id, 'goal');
  const validCategories = [
    'Fitness',
    'Education',
    'Career',
    'Personal Development',
    'Health',
    'Other',
  ];
  const validPriorities = ['Low', 'Medium', 'High'];

  return stripUndefined({
    id,
    uid,
    title: String(goal.title || 'Goal').trim().slice(0, 160) || 'Goal',
    description: String(goal.description || '').trim().slice(0, 1000),
    category: validCategories.includes(goal.category) ? goal.category : 'Other',
    targetDate: normalizeDateStr(goal.targetDate),
    priority: validPriorities.includes(goal.priority) ? goal.priority : 'Medium',
    progress: Math.max(0, Math.min(100, Math.round(Number(goal.progress) || 0))),
    completed: Boolean(goal.completed),
    ...(typeof goal.createdAt === 'string' && goal.createdAt
      ? { clientCreatedAt: goal.createdAt.slice(0, 40) }
      : {}),
  });
}

function buildSanitizedAchievementFields(uid: string, record: AchievementRecord) {
  const id = sanitizeDocId(record.id, 'ach');
  return {
    id,
    uid,
    achievementType: record.achievementType === 'rank' ? 'rank' : 'milestone',
    title: String(record.title || 'Achievement').slice(0, 160),
    description: String(record.description || '').slice(0, 400),
    unlocked: Boolean(record.unlocked),
    unlockedAt: record.unlockedAt ? String(record.unlockedAt).slice(0, 40) : null,
  };
}

function buildSanitizedActivityFields(uid: string, item: ActivityLogItem) {
  const id = sanitizeDocId(item.id, 'act');
  let cleanMetadata: Record<string, string | number | boolean> | undefined;
  if (item.metadata && typeof item.metadata === 'object') {
    cleanMetadata = {};
    Object.entries(item.metadata)
      .slice(0, 20)
      .forEach(([k, v]) => {
        if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
          cleanMetadata![String(k).slice(0, 40)] = typeof v === 'string' ? v.slice(0, 120) : v;
        }
      });
  }

  return stripUndefined({
    id,
    uid,
    activityType: String(item.activityType || 'activity').slice(0, 60),
    description: String(item.description || 'User activity').slice(0, 400),
    date: normalizeDateStr(item.date),
    ...(cleanMetadata && Object.keys(cleanMetadata).length > 0 ? { metadata: cleanMetadata } : {}),
  });
}

async function upsertDocWithRules(
  pathSegments: [string, ...string[]],
  createFields: Record<string, any>,
  updateFields: Record<string, any>
): Promise<void> {
  const fullPath = pathSegments.join('/');
  const ref = doc(db, ...pathSegments);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...updateFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...createFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      handleFirestoreError(error, OperationType.WRITE, fullPath);
    }
    throw error;
  }
}

async function ensureUserRootExists(uid: string, fallbackProfile?: Record<string, any>): Promise<void> {
  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const fbUser = auth.currentUser;
      const isOwner = Boolean(fbUser && fbUser.uid === uid);
      const base = buildSanitizedProfileFields(uid, {
        username: fallbackProfile?.username || (isOwner ? fbUser?.displayName : undefined) || 'user',
        displayName:
          fallbackProfile?.displayName || (isOwner ? fbUser?.displayName : undefined) || 'User',
        email: fallbackProfile?.email || (isOwner ? fbUser?.email : undefined) || '',
        authProvider: fallbackProfile?.authProvider || 'password',
        isProfileCreated: Boolean(fallbackProfile?.isProfileCreated),
        onboardingCompleted: Boolean(fallbackProfile?.onboardingCompleted),
        accountCreatedAt: fallbackProfile?.accountCreatedAt || new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
        ...fallbackProfile,
      });
      await setDoc(userRef, {
        ...base,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
    }
    throw error;
  }
}

export async function executeCloudMutation(op: QueuedOfflineMutation): Promise<void> {
  const { uid, kind, payload } = op;
  if (!uid || !isCurrentUserVerified(uid)) {
    throw new Error('User is not authenticated with a verified email.');
  }

  switch (kind) {
    case 'user_profile_ensure': {
      await ensureUserRootExists(uid, payload.profile || payload);
      return;
    }
    case 'user_profile_update': {
      await ensureUserRootExists(uid, payload.fullProfile);
      const profileData = buildSanitizedProfileFields(uid, payload.fullProfile || payload);
      const { uid: _u, email: _e, accountCreatedAt: _a, ...updatable } = profileData;
      await upsertDocWithRules(['users', uid], profileData, updatable);
      return;
    }
    case 'user_login_timestamp': {
      await ensureUserRootExists(uid, payload.profile);
      await updateDoc(doc(db, 'users', uid), {
        lastLoginAt: String(payload.lastLoginAt || new Date().toISOString()).slice(0, 40),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    case 'settings_preferences': {
      await ensureUserRootExists(uid);
      const prefs = buildSanitizedPreferencesFields(uid, payload);
      const { uid: _u, ...updatable } = prefs;
      await upsertDocWithRules(['users', uid, 'preferences', 'current'], prefs, updatable);
      return;
    }
    case 'settings_break_days': {
      await ensureUserRootExists(uid);
      const settings = buildSanitizedBreakSettingsFields(uid, payload as BreakSettings);
      const { uid: _u, ...updatable } = settings;
      await upsertDocWithRules(['users', uid, 'breakSettings', 'current'], settings, updatable);
      return;
    }
    case 'ranking_stats': {
      await ensureUserRootExists(uid);
      const stats = buildSanitizedRankingStatsFields(uid, payload);
      const { uid: _u, ...updatable } = stats;
      await upsertDocWithRules(['users', uid, 'rankingStats', 'current'], stats, updatable);
      return;
    }
    case 'habit_create':
    case 'habit_update_title': {
      await ensureUserRootExists(uid);
      const task = (payload.task || payload) as Task;
      const habitId = sanitizeDocId(task.id || payload.habitId, 'hab');
      const fullHabit = buildSanitizedHabitFields(uid, { ...task, id: habitId }, false);
      const updatable = stripUndefined({
        title: fullHabit.title,
        isStarred: fullHabit.isStarred,
        ...(fullHabit.category !== undefined ? { category: fullHabit.category } : {}),
        ...(fullHabit.priority !== undefined ? { priority: fullHabit.priority } : {}),
        ...(fullHabit.color !== undefined ? { color: fullHabit.color } : {}),
        ...(fullHabit.icon !== undefined ? { icon: fullHabit.icon } : {}),
        ...(fullHabit.reminderTime !== undefined ? { reminderTime: fullHabit.reminderTime } : {}),
        ...(fullHabit.reminderEnabled !== undefined
          ? { reminderEnabled: fullHabit.reminderEnabled }
          : {}),
      });
      await upsertDocWithRules(['users', uid, 'habits', habitId], fullHabit, updatable);
      return;
    }
    case 'habit_archive': {
      await ensureUserRootExists(uid);
      const habitId = sanitizeDocId(payload.habitId, 'hab');
      const task = (payload.task || { id: habitId, title: payload.title || 'Habit' }) as Task;
      const fullHabit = buildSanitizedHabitFields(uid, { ...task, id: habitId }, true);
      await upsertDocWithRules(
        ['users', uid, 'habits', habitId],
        fullHabit,
        { archived: true }
      );
      return;
    }
    case 'habit_completion': {
      await ensureUserRootExists(uid);
      const habitId = sanitizeDocId(payload.habitId, 'hab');
      const cleanDates: Record<string, boolean> = {};
      Object.entries(payload.dates || {})
        .slice(0, 5000)
        .forEach(([d, val]) => {
          cleanDates[String(d).slice(0, 20)] = Boolean(val);
        });
      const fullDoc = {
        id: habitId,
        uid,
        habitId,
        dates: cleanDates,
      };
      await upsertDocWithRules(
        ['users', uid, 'completions', habitId],
        fullDoc,
        { dates: cleanDates }
      );
      return;
    }
    case 'reminder_create':
    case 'reminder_update':
    case 'reminder_toggle':
    case 'reminder_snooze': {
      await ensureUserRootExists(uid);
      const reminder = (payload.reminder || payload) as Reminder;
      const reminderId = sanitizeDocId(reminder.id || payload.reminderId, 'rem');
      const fullRem = buildSanitizedReminderFields(uid, { ...reminder, id: reminderId });
      const updatable =
        kind === 'reminder_toggle'
          ? { completed: fullRem.completed, notified: fullRem.notified }
          : {
              ...(fullRem.text !== undefined ? { text: fullRem.text } : {}),
              date: fullRem.date,
              time: fullRem.time,
              completed: fullRem.completed,
              notified: fullRem.notified,
              ...(fullRem.enabled !== undefined ? { enabled: fullRem.enabled } : {}),
            };
      await upsertDocWithRules(['users', uid, 'reminders', reminderId], fullRem, updatable);
      return;
    }
    case 'reminder_delete': {
      const reminderId = sanitizeDocId(payload.reminderId, 'rem');
      const path = `users/${uid}/reminders/${reminderId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'reminders', reminderId));
      } catch (error) {
        if (isFirestorePermissionError(error)) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
        throw error;
      }
      return;
    }
    case 'workout_create':
    case 'workout_update':
    case 'workout_toggle':
    case 'workout_clear_day': {
      await ensureUserRootExists(uid);
      const workout = (payload.workout || payload) as Workout;
      const workoutId = sanitizeDocId(workout.id || payload.workoutId, 'wrk');
      const fullWorkout = buildSanitizedWorkoutFields(uid, { ...workout, id: workoutId });
      const updatable = stripUndefined({
        ...(fullWorkout.name !== undefined ? { name: fullWorkout.name } : {}),
        ...(fullWorkout.completed !== undefined ? { completed: fullWorkout.completed } : {}),
        exercises: fullWorkout.exercises,
      });
      await upsertDocWithRules(['users', uid, 'workouts', workoutId], fullWorkout, updatable);
      return;
    }
    case 'workout_delete': {
      const workoutId = sanitizeDocId(payload.workoutId, 'wrk');
      const path = `users/${uid}/workouts/${workoutId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'workouts', workoutId));
      } catch (error) {
        if (isFirestorePermissionError(error)) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
        throw error;
      }
      return;
    }
    case 'body_measurement_save':
    case 'body_measurement_update_single': {
      await ensureUserRootExists(uid);
      const entry = (payload.entry || payload) as BodyMeasurementEntry;
      const entryId = sanitizeDocId(entry.date || entry.id, 'bm');
      const fullEntry = buildSanitizedMeasurementFields(uid, { ...entry, id: entryId });
      const updatable = stripUndefined({
        unit: fullEntry.unit,
        measurements: fullEntry.measurements,
        ...(fullEntry.previousMeasurements !== undefined
          ? { previousMeasurements: fullEntry.previousMeasurements }
          : {}),
        ...(fullEntry.notes !== undefined ? { notes: fullEntry.notes } : {}),
      });
      await upsertDocWithRules(['users', uid, 'bodyMeasurements', entryId], fullEntry, updatable);
      return;
    }
    case 'goal_create':
    case 'goal_update': {
      await ensureUserRootExists(uid);
      const goal = (payload.goal || payload) as GoalItem;
      const goalId = sanitizeDocId(goal.id || payload.goalId, 'goal');
      const fullGoal = buildSanitizedGoalFields(uid, { ...goal, id: goalId });
      const updatable = {
        title: fullGoal.title,
        description: fullGoal.description,
        category: fullGoal.category,
        targetDate: fullGoal.targetDate,
        priority: fullGoal.priority,
        progress: fullGoal.progress,
        completed: fullGoal.completed,
      };
      await upsertDocWithRules(['users', uid, 'goals', goalId], fullGoal, updatable);
      return;
    }
    case 'goal_delete': {
      const goalId = sanitizeDocId(payload.goalId, 'goal');
      const path = `users/${uid}/goals/${goalId}`;
      try {
        await deleteDoc(doc(db, 'users', uid, 'goals', goalId));
      } catch (error) {
        if (isFirestorePermissionError(error)) {
          handleFirestoreError(error, OperationType.DELETE, path);
        }
        throw error;
      }
      return;
    }
    case 'achievement_save': {
      await ensureUserRootExists(uid);
      const record = (payload.record || payload) as AchievementRecord;
      const achievementId = sanitizeDocId(record.id, 'ach');
      const fullAch = buildSanitizedAchievementFields(uid, { ...record, id: achievementId });
      const updatable = {
        title: fullAch.title,
        description: fullAch.description,
        unlocked: fullAch.unlocked,
        unlockedAt: fullAch.unlockedAt,
      };
      await upsertDocWithRules(
        ['users', uid, 'achievements', achievementId],
        fullAch,
        updatable
      );
      return;
    }
    case 'activity_entry':
    case 'activity_log': {
      await ensureUserRootExists(uid);
      const item = (payload.item || payload) as ActivityLogItem;
      const activityId = sanitizeDocId(item.id, 'act');
      const fullAct = buildSanitizedActivityFields(uid, { ...item, id: activityId });
      const ref = doc(db, 'users', uid, 'activities', activityId);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ...fullAct,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return;
    }
  }
}

registerOfflineMutationExecutor(executeCloudMutation);

const cloudMutationLockByKey = new Map<string, Promise<void>>();
const latestMutationStampByKey = new Map<string, number>();
let mutationStampCounter = 0;

function withCloudKeyLock(lockKey: string, task: () => Promise<void>): Promise<void> {
  const previous = cloudMutationLockByKey.get(lockKey) || Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tail = next.then(
    () => undefined,
    () => undefined
  );
  cloudMutationLockByKey.set(lockKey, tail);
  void tail.finally(() => {
    if (cloudMutationLockByKey.get(lockKey) === tail) {
      cloudMutationLockByKey.delete(lockKey);
    }
  });
  return next;
}

export interface EnqueueMutationOptions {
  rethrowErrors?: boolean;
}

export async function enqueueAndSyncCloudMutation(
  uid: string,
  key: string,
  label: string,
  kind: OfflineMutationKind,
  payload: Record<string, any>,
  options?: EnqueueMutationOptions
): Promise<'synced' | 'offline'> {
  if (!uid) return 'offline';
  const fullLockKey = `${uid}:${key}`;
  const stamp = ++mutationStampCounter;
  latestMutationStampByKey.set(fullLockKey, stamp);

  const queuedCount = await enqueueOfflineMutation(uid, key, label, kind, payload);

  if (isOfflineNow() || !isCurrentUserVerified(uid)) {
    setSyncStateDirect({
      state: 'offline',
      pendingCount: queuedCount,
      lastError: null,
    });
    return 'offline';
  }

  setSyncStateDirect({
    state: 'syncing',
    pendingCount: queuedCount,
    lastError: null,
  });

  let outcome: 'synced' | 'offline' = 'synced';
  await withCloudKeyLock(fullLockKey, async () => {
    try {
      await executeCloudMutation({
        key,
        uid,
        label,
        kind,
        payload,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      const remaining =
        latestMutationStampByKey.get(fullLockKey) === stamp
          ? await removeOfflineMutation(uid, key)
          : (await getOfflineMutationQueue(uid)).length;
      setSyncStateDirect({
        state: remaining > 0 ? 'syncing' : 'synced',
        pendingCount: remaining,
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
      outcome = 'synced';
    } catch (error) {
      const queue = await getOfflineMutationQueue(uid);
      if (isFirestorePermissionError(error)) {
        setSyncStateDirect({
          state: 'error',
          pendingCount: queue.length,
          lastError: 'Missing or insufficient Firestore permissions.',
        });
        throw error;
      }
      if (isFirestoreOfflineError(error)) {
        setSyncStateDirect({
          state: 'offline',
          pendingCount: queue.length,
          lastError: null,
        });
        outcome = 'offline';
        return;
      }
      setSyncStateDirect({
        state: 'error',
        pendingCount: queue.length,
        lastError: error instanceof Error ? error.message : 'Cloud sync failed.',
      });
      if (options?.rethrowErrors) {
        throw error;
      }
    }
  });
  return outcome;
}

export async function flushPendingCloudMutations(uid: string): Promise<boolean> {
  if (!uid || !isCurrentUserVerified(uid)) return false;

  const initialQueue = await getOfflineMutationQueue(uid);
  if (initialQueue.length === 0) {
    if (!isOfflineNow()) {
      await syncPendingOfflineFeedback().catch(() => undefined);
      setSyncStateDirect({
        state: 'synced',
        pendingCount: 0,
        lastError: null,
      });
    }
    return true;
  }

  if (isOfflineNow()) {
    setSyncStateDirect({
      state: 'offline',
      pendingCount: initialQueue.length,
      lastError: null,
    });
    return false;
  }

  await setFirestoreNetworkEnabled(true);

  setSyncStateDirect({
    state: 'syncing',
    pendingCount: initialQueue.length,
    lastError: null,
  });

  const allOk = await replayOfflineMutations(uid);
  await syncPendingOfflineFeedback().catch(() => undefined);
  const remaining = await getOfflineMutationQueue(uid);

  setSyncStateDirect({
    state: remaining.length === 0 ? 'synced' : isOfflineNow() ? 'offline' : 'error',
    pendingCount: remaining.length,
    ...(remaining.length === 0 ? { lastSyncedAt: new Date().toISOString(), lastError: null } : {}),
  });

  return allOk;
}

export interface HydratedCloudBundle {
  profile: Record<string, any> | null;
  preferences: Record<string, any> | null;
  breakSettings: BreakSettings | null;
  rankingStats: Record<string, any> | null;
  tasks: Task[];
  completions: Completions;
  reminders: Reminder[];
  workouts: Workout[];
  bodyMeasurements: BodyMeasurementEntry[];
  goals: GoalItem[];
  achievements: Record<string, AchievementRecord>;
  activities: ActivityLogItem[];
  fromServerOrCache: boolean;
}

export async function loadAndEnsureUserCloudData(params: {
  uid: string;
  fallbackProfile: Record<string, any>;
  fallbackPreferences: Record<string, any>;
  localSnapshot: OfflineSnapshotPayload | null;
}): Promise<HydratedCloudBundle | null> {
  const { uid, fallbackProfile, fallbackPreferences, localSnapshot } = params;
  if (!isCurrentUserVerified(uid) || isOfflineNow()) return null;

  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const userSnap = await getDoc(userRef);

    // 1. New remote account: initialize root + preferences + breakSettings atomically in a batch
    // and migrate any pre-existing local snapshot data up to Firestore.
    if (!userSnap.exists()) {
      if (isOfflineNow()) {
        // Queue root creation + initial prefs offline so they sync when back online
        await enqueueOfflineMutation(
          uid,
          `user_profile_ensure_${uid}`,
          'Create user profile',
          'user_profile_ensure',
          { profile: fallbackProfile }
        );
        await enqueueOfflineMutation(
          uid,
          `settings_preferences_${uid}`,
          'Save initial preferences',
          'settings_preferences',
          fallbackPreferences
        );
        return null;
      }

      const batch = writeBatch(db);
      const profilePayload = buildSanitizedProfileFields(uid, fallbackProfile);
      const prefsPayload = buildSanitizedPreferencesFields(uid, fallbackPreferences);
      const breakPayload = buildSanitizedBreakSettingsFields(
        uid,
        localSnapshot?.breakSettings || { sundayBreakEnabled: false, breakDates: [] }
      );

      batch.set(userRef, {
        ...profilePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid, 'preferences', 'current'), {
        ...prefsPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', uid, 'breakSettings', 'current'), {
        ...breakPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (localSnapshot?.rankingStats) {
        const statsPayload = buildSanitizedRankingStatsFields(uid, localSnapshot.rankingStats);
        batch.set(doc(db, 'users', uid, 'rankingStats', 'current'), {
          ...statsPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();

      // Migrate any local items collected while offline/before DB connection
      if (localSnapshot) {
        for (const task of localSnapshot.tasks || []) {
          const habit = buildSanitizedHabitFields(uid, task, false);
          await setDoc(doc(db, 'users', uid, 'habits', habit.id), {
            ...habit,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        for (const [habitId, dates] of Object.entries(localSnapshot.completions || {})) {
          const cleanId = sanitizeDocId(habitId, 'hab');
          await setDoc(doc(db, 'users', uid, 'completions', cleanId), {
            id: cleanId,
            uid,
            habitId: cleanId,
            dates: dates || {},
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        for (const rem of localSnapshot.reminders || []) {
          const cleanRem = buildSanitizedReminderFields(uid, rem);
          await setDoc(doc(db, 'users', uid, 'reminders', cleanRem.id), {
            ...cleanRem,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        for (const wrk of localSnapshot.workouts || []) {
          const cleanWrk = buildSanitizedWorkoutFields(uid, wrk);
          await setDoc(doc(db, 'users', uid, 'workouts', cleanWrk.id), {
            ...cleanWrk,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        for (const bm of localSnapshot.bodyMeasurements || []) {
          const cleanBm = buildSanitizedMeasurementFields(uid, bm);
          await setDoc(doc(db, 'users', uid, 'bodyMeasurements', cleanBm.id), {
            ...cleanBm,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      return {
        profile: profilePayload,
        preferences: prefsPayload,
        breakSettings: {
          sundayBreakEnabled: breakPayload.sundayBreakEnabled,
          breakDates: breakPayload.breakDates,
        },
        rankingStats: localSnapshot?.rankingStats || null,
        tasks: localSnapshot?.tasks || [],
        completions: localSnapshot?.completions || {},
        reminders: localSnapshot?.reminders || [],
        workouts: localSnapshot?.workouts || [],
        bodyMeasurements: localSnapshot?.bodyMeasurements || [],
        goals: [],
        achievements: {},
        activities: [],
        fromServerOrCache: true,
      };
    }

    // 2. Existing remote account: flush pending offline mutations first so local offline edits aren't overwritten
    if (!isOfflineNow()) {
      await flushPendingCloudMutations(uid);
    }

    const [
      prefsSnap,
      breakSnap,
      rankingSnap,
      habitsSnap,
      completionsSnap,
      remindersSnap,
      workoutsSnap,
      measurementsSnap,
      goalsSnap,
      achievementsSnap,
      activitiesSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'users', uid, 'preferences', 'current')),
      getDoc(doc(db, 'users', uid, 'breakSettings', 'current')),
      getDoc(doc(db, 'users', uid, 'rankingStats', 'current')),
      getDocs(query(collection(db, 'users', uid, 'habits'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'completions'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'reminders'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'workouts'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'bodyMeasurements'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'goals'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'achievements'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'users', uid, 'activities'), where('uid', '==', uid))),
    ]);

    const rawProfile = userSnap.data({ serverTimestamps: 'estimate' });
    const tasks: Task[] = habitsSnap.docs
      .map((d) => d.data({ serverTimestamps: 'estimate' }))
      .filter((d) => !d.archived)
      .map((d) => ({
        id: d.id,
        uid: d.uid,
        title: d.title,
        isStarred: Boolean(d.isStarred),
        category: d.category,
        priority: d.priority,
        color: d.color,
        icon: d.icon,
        reminderTime: d.reminderTime,
        reminderEnabled: d.reminderEnabled,
        createdAt: d.clientCreatedAt || timestampToIso(d.createdAt),
      }))
      .sort((a, b) => Number(Boolean(b.isStarred)) - Number(Boolean(a.isStarred)));

    const completions: Completions = {};
    completionsSnap.docs.forEach((d) => {
      const data = d.data();
      if (data.habitId && data.dates && typeof data.dates === 'object') {
        completions[data.habitId] = data.dates;
      }
    });

    const reminders: Reminder[] = remindersSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        uid: data.uid,
        text: data.text,
        taskName: data.taskName,
        taskId: data.taskId,
        date: data.date,
        time: data.time,
        completed: Boolean(data.completed),
        notified: Boolean(data.notified),
        enabled: data.enabled,
      };
    });

    const workouts: Workout[] = workoutsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        name: data.name,
        date: data.date,
        completed: data.completed,
        exercises: Array.isArray(data.exercises) ? data.exercises : [],
      };
    });

    const bodyMeasurements: BodyMeasurementEntry[] = measurementsSnap.docs
      .map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return {
          id: data.id,
          date: data.date,
          unit: data.unit === 'cm' ? 'cm' : 'in',
          measurements: data.measurements || {},
          previousMeasurements: data.previousMeasurements,
          notes: data.notes,
          createdAt: timestampToIso(data.createdAt),
        } as BodyMeasurementEntry;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const goals: GoalItem[] = goalsSnap.docs.map((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      return {
        id: data.id,
        uid: data.uid,
        title: data.title,
        description: data.description || '',
        category: data.category,
        targetDate: data.targetDate,
        priority: data.priority,
        progress: Number(data.progress) || 0,
        completed: Boolean(data.completed),
        createdAt: data.clientCreatedAt || timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });

    const achievements: Record<string, AchievementRecord> = {};
    achievementsSnap.docs.forEach((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      achievements[data.id] = {
        id: data.id,
        uid: data.uid,
        achievementType: data.achievementType,
        title: data.title,
        description: data.description,
        unlocked: Boolean(data.unlocked),
        unlockedAt: data.unlockedAt ?? null,
        createdAt: timestampToIso(data.createdAt),
      };
    });

    const activities: ActivityLogItem[] = activitiesSnap.docs
      .map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return {
          id: data.id,
          uid: data.uid,
          activityType: data.activityType,
          description: data.description,
          date: data.date,
          metadata: data.metadata,
          createdAt: timestampToIso(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const breakData = breakSnap.exists() ? breakSnap.data() : null;
    const breakSettings: BreakSettings | null = breakData
      ? {
          sundayBreakEnabled: Boolean(breakData.sundayBreakEnabled),
          breakDates: sanitizeBreakDates(breakData.breakDates || []),
        }
      : null;

    // Best-effort update lastLoginAt without failing hydration if offline
    if (!isOfflineNow()) {
      void updateDoc(userRef, {
        lastLoginAt: new Date().toISOString(),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }

    return {
      profile: rawProfile,
      preferences: prefsSnap.exists() ? prefsSnap.data() : null,
      breakSettings,
      rankingStats: rankingSnap.exists() ? rankingSnap.data() : null,
      tasks,
      completions,
      reminders,
      workouts,
      bodyMeasurements,
      goals,
      achievements,
      activities,
      fromServerOrCache: true,
    };
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      handleFirestoreError(error, OperationType.GET, userPath);
    }
    if (isFirestoreOfflineError(error)) {
      setSyncStateDirect({ state: 'offline', lastError: null });
      return null;
    }
    console.warn('Firestore hydration fallback to local snapshot:', error);
    return null;
  }
}

export interface CloudSubscriptionCallbacks {
  onProfile: (profile: Record<string, any>) => void;
  onPreferences: (prefs: Record<string, any>) => void;
  onBreakSettings: (settings: BreakSettings) => void;
  onRankingStats: (stats: Record<string, any>) => void;
  onTasks: (tasks: Task[]) => void;
  onCompletions: (completions: Completions) => void;
  onReminders: (reminders: Reminder[]) => void;
  onWorkouts: (workouts: Workout[]) => void;
  onBodyMeasurements: (entries: BodyMeasurementEntry[]) => void;
}

export function subscribeUserCloudData(
  uid: string,
  callbacks: CloudSubscriptionCallbacks
): () => void {
  if (!uid || !isCurrentUserVerified(uid) || isOfflineNow()) {
    return () => undefined;
  }

  const unsubscribers: Array<() => void> = [];

  const handleSnapError = (path: string) => (error: unknown) => {
    if (isFirestorePermissionError(error)) {
      setSyncStateDirect({
        state: 'error',
        lastError: 'Missing or insufficient Firestore permissions.',
      });
      console.warn(`Firestore listener permission warning on ${path}:`, error);
      return;
    }
    if (isFirestoreOfflineError(error)) {
      setSyncStateDirect({ state: 'offline', lastError: null });
      return;
    }
    console.warn(`Firestore listener warning on ${path}:`, error);
  };

  unsubscribers.push(
    onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists() && !snap.metadata.hasPendingWrites) {
          callbacks.onProfile(snap.data({ serverTimestamps: 'estimate' }));
        }
      },
      handleSnapError(`users/${uid}`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      doc(db, 'users', uid, 'preferences', 'current'),
      (snap) => {
        if (snap.exists() && !snap.metadata.hasPendingWrites) {
          callbacks.onPreferences(snap.data({ serverTimestamps: 'estimate' }));
        }
      },
      handleSnapError(`users/${uid}/preferences/current`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      doc(db, 'users', uid, 'breakSettings', 'current'),
      (snap) => {
        if (snap.exists() && !snap.metadata.hasPendingWrites) {
          const data = snap.data();
          callbacks.onBreakSettings({
            sundayBreakEnabled: Boolean(data.sundayBreakEnabled),
            breakDates: sanitizeBreakDates(data.breakDates || []),
          });
        }
      },
      handleSnapError(`users/${uid}/breakSettings/current`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      doc(db, 'users', uid, 'rankingStats', 'current'),
      (snap) => {
        if (snap.exists() && !snap.metadata.hasPendingWrites) {
          callbacks.onRankingStats(snap.data({ serverTimestamps: 'estimate' }));
        }
      },
      handleSnapError(`users/${uid}/rankingStats/current`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'habits'), where('uid', '==', uid)),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const nextTasks: Task[] = snap.docs
          .map((d) => d.data({ serverTimestamps: 'estimate' }))
          .filter((d) => !d.archived)
          .map((d) => ({
            id: d.id,
            uid: d.uid,
            title: d.title,
            isStarred: Boolean(d.isStarred),
            category: d.category,
            priority: d.priority,
            color: d.color,
            icon: d.icon,
            reminderTime: d.reminderTime,
            reminderEnabled: d.reminderEnabled,
            createdAt: d.clientCreatedAt || timestampToIso(d.createdAt),
          }))
          .sort((a, b) => Number(Boolean(b.isStarred)) - Number(Boolean(a.isStarred)));
        callbacks.onTasks(nextTasks);
      },
      handleSnapError(`users/${uid}/habits`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'completions'), where('uid', '==', uid)),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const nextCompletions: Completions = {};
        snap.docs.forEach((d) => {
          const data = d.data();
          if (data.habitId && data.dates && typeof data.dates === 'object') {
            nextCompletions[data.habitId] = data.dates;
          }
        });
        callbacks.onCompletions(nextCompletions);
      },
      handleSnapError(`users/${uid}/completions`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'reminders'), where('uid', '==', uid)),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const nextReminders: Reminder[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            uid: data.uid,
            text: data.text,
            taskName: data.taskName,
            taskId: data.taskId,
            date: data.date,
            time: data.time,
            completed: Boolean(data.completed),
            notified: Boolean(data.notified),
            enabled: data.enabled,
          };
        });
        callbacks.onReminders(nextReminders);
      },
      handleSnapError(`users/${uid}/reminders`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'workouts'), where('uid', '==', uid)),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const nextWorkouts: Workout[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: data.id,
            name: data.name,
            date: data.date,
            completed: data.completed,
            exercises: Array.isArray(data.exercises) ? data.exercises : [],
          };
        });
        callbacks.onWorkouts(nextWorkouts);
      },
      handleSnapError(`users/${uid}/workouts`)
    )
  );

  unsubscribers.push(
    onSnapshot(
      query(collection(db, 'users', uid, 'bodyMeasurements'), where('uid', '==', uid)),
      (snap) => {
        if (snap.metadata.hasPendingWrites) return;
        const nextEntries: BodyMeasurementEntry[] = snap.docs
          .map((d) => {
            const data = d.data({ serverTimestamps: 'estimate' });
            return {
              id: data.id,
              date: data.date,
              unit: data.unit === 'cm' ? 'cm' : 'in',
              measurements: data.measurements || {},
              previousMeasurements: data.previousMeasurements,
              notes: data.notes,
              createdAt: timestampToIso(data.createdAt),
            } as BodyMeasurementEntry;
          })
          .sort((a, b) => b.date.localeCompare(a.date));
        callbacks.onBodyMeasurements(nextEntries);
      },
      handleSnapError(`users/${uid}/bodyMeasurements`)
    )
  );

  return () => {
    unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors
      }
    });
  };
}

export async function fetchCloudGoals(uid: string): Promise<GoalItem[] | null> {
  if (!uid || !isCurrentUserVerified(uid) || isOfflineNow()) return null;
  const path = `users/${uid}/goals`;
  try {
    const snap = await getDocs(query(collection(db, 'users', uid, 'goals'), where('uid', '==', uid)));
    return snap.docs.map((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      return {
        id: data.id,
        uid: data.uid,
        title: data.title,
        description: data.description || '',
        category: data.category,
        targetDate: data.targetDate,
        priority: data.priority,
        progress: Number(data.progress) || 0,
        completed: Boolean(data.completed),
        createdAt: data.clientCreatedAt || timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
    return null;
  }
}

export async function fetchCloudAchievements(
  uid: string
): Promise<Record<string, AchievementRecord> | null> {
  if (!uid || !isCurrentUserVerified(uid) || isOfflineNow()) return null;
  const path = `users/${uid}/achievements`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'achievements'), where('uid', '==', uid))
    );
    const map: Record<string, AchievementRecord> = {};
    snap.docs.forEach((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      map[data.id] = {
        id: data.id,
        uid: data.uid,
        achievementType: data.achievementType,
        title: data.title,
        description: data.description,
        unlocked: Boolean(data.unlocked),
        unlockedAt: data.unlockedAt ?? null,
        createdAt: timestampToIso(data.createdAt),
      };
    });
    return map;
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
    return null;
  }
}

export async function fetchCloudActivities(uid: string): Promise<ActivityLogItem[] | null> {
  if (!uid || !isCurrentUserVerified(uid) || isOfflineNow()) return null;
  const path = `users/${uid}/activities`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'activities'), where('uid', '==', uid))
    );
    return snap.docs
      .map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return {
          id: data.id,
          uid: data.uid,
          activityType: data.activityType,
          description: data.description,
          date: data.date,
          metadata: data.metadata,
          createdAt: timestampToIso(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
    return null;
  }
}

export async function fetchCloudBodyMeasurements(
  uid: string
): Promise<BodyMeasurementEntry[] | null> {
  if (!uid || !isCurrentUserVerified(uid) || isOfflineNow()) return null;
  const path = `users/${uid}/bodyMeasurements`;
  try {
    const snap = await getDocs(
      query(collection(db, 'users', uid, 'bodyMeasurements'), where('uid', '==', uid))
    );
    return snap.docs
      .map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return {
          id: data.id,
          date: data.date,
          unit: data.unit === 'cm' ? 'cm' : 'in',
          measurements: data.measurements || {},
          previousMeasurements: data.previousMeasurements,
          notes: data.notes,
          createdAt: timestampToIso(data.createdAt),
        } as BodyMeasurementEntry;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
    return null;
  }
}

export function getRankTierOrderIndex(currentRank?: string, rankPoints = 0): number {
  if (currentRank) {
    const idx = RANK_TIERS.findIndex((tier) => tier.id === currentRank);
    if (idx >= 0) return idx;
  }
  const derived = getRankForStreak(rankPoints);
  return derived ? RANK_TIERS.findIndex((tier) => tier.id === derived.id) : -1;
}

export function sortWorldLeaderboard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  const byUid = new Map<string, LeaderboardEntry>();
  for (const entry of entries) {
    if (!entry?.uid) continue;
    const prev = byUid.get(entry.uid);
    if (!prev || entry.rankPoints >= prev.rankPoints) {
      byUid.set(entry.uid, entry);
    }
  }

  return Array.from(byUid.values()).sort((a, b) => {
    const tierDiff =
      getRankTierOrderIndex(b.currentRank, b.rankPoints) -
      getRankTierOrderIndex(a.currentRank, a.rankPoints);
    if (tierDiff !== 0) return tierDiff;
    if (b.rankPoints !== a.rankPoints) return b.rankPoints - a.rankPoints;
    if (b.currentStreak !== a.currentStreak) return b.currentStreak - a.currentStreak;
    if (b.longestStreak !== a.longestStreak) return b.longestStreak - a.longestStreak;
    return a.username.localeCompare(b.username);
  });
}

export async function syncPublicLeaderboardEntry(
  uid: string,
  payload: {
    username?: string;
    currentRank?: string;
    rankPoints?: number;
    currentStreak?: number;
    longestStreak?: number;
    unlockedBadgeCount?: number;
  }
): Promise<'synced' | 'skipped' | 'offline' | 'permission_denied'> {
  if (!uid || !isCurrentUserVerified(uid)) return 'skipped';
  if (isOfflineNow()) return 'offline';

  const clean = buildSanitizedLeaderboardFields(uid, payload);
  try {
    await ensureUserRootExists(uid, { username: clean.username });
    const ref = doc(db, 'leaderboard', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const { uid: _u, ...updatable } = clean;
      await updateDoc(ref, {
        ...updatable,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return 'synced';
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      console.warn(`Leaderboard sync skipped due to Firestore rules on leaderboard/${uid}.`);
      return 'permission_denied';
    }
    if (isFirestoreOfflineError(error)) {
      return 'offline';
    }
    console.warn('Leaderboard sync failed:', error);
    return 'skipped';
  }
}

export async function fetchWorldLeaderboard(
  limitCount = 100
): Promise<{
  entries: LeaderboardEntry[];
  source: 'cloud' | 'permission_denied' | 'offline' | 'error';
}> {
  if (isOfflineNow()) {
    return { entries: [], source: 'offline' };
  }
  const fbUser = auth.currentUser;
  if (!fbUser || !isCurrentUserVerified(fbUser.uid)) {
    return { entries: [], source: 'error' };
  }

  try {
    const q = query(
      collection(db, 'leaderboard'),
      where('rankPoints', '>=', 0),
      orderBy('rankPoints', 'desc'),
      limit(limitCount)
    );
    const snap = await getDocs(q);
    const entries: LeaderboardEntry[] = snap.docs.map((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      const rankPoints = Math.max(0, Number(data.rankPoints) || 0);
      return {
        uid: String(data.uid || d.id),
        username: String(data.username || 'user').replace(/^@+/, ''),
        currentRank: String(data.currentRank || getRankForStreak(rankPoints)?.id || ''),
        rankPoints,
        currentStreak: Math.max(0, Number(data.currentStreak) || 0),
        longestStreak: Math.max(0, Number(data.longestStreak) || 0),
        unlockedBadgeCount: Math.max(0, Number(data.unlockedBadgeCount) || 0),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });
    return { entries: sortWorldLeaderboard(entries), source: 'cloud' };
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      console.warn('World leaderboard read blocked by Firestore rules.');
      return { entries: [], source: 'permission_denied' };
    }
    if (isFirestoreOfflineError(error)) {
      return { entries: [], source: 'offline' };
    }
    console.warn('Failed to fetch world leaderboard:', error);
    return { entries: [], source: 'error' };
  }
}

export interface AdminUserAccountSummary {
  uid: string;
  username: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  email: string;
  dob?: string;
  gender?: string;
  height?: string;
  heightUnit?: 'cm' | 'ft';
  weight?: string;
  weightUnit?: 'kg' | 'lbs';
  avatarUrl?: string;
  authProvider: 'password' | 'google' | 'both';
  isProfileCreated: boolean;
  onboardingCompleted: boolean;
  accountCreatedAt?: string;
  lastLoginAt?: string;
  createdAt?: string;
  updatedAt?: string;
  leaderboard?: LeaderboardEntry | null;
}

export interface AdminUserFullDetails {
  summary: AdminUserAccountSummary;
  preferences: Record<string, any> | null;
  breakSettings: BreakSettings | null;
  rankingStats: Record<string, any> | null;
  activeTasks: Task[];
  archivedTasks: Task[];
  completions: Completions;
  reminders: Reminder[];
  workouts: Workout[];
  bodyMeasurements: BodyMeasurementEntry[];
  goals: GoalItem[];
  achievements: Record<string, AchievementRecord>;
  activities: ActivityLogItem[];
}

function mapRawUserDocToSummary(
  docId: string,
  data: Record<string, any>,
  leaderboard?: LeaderboardEntry | null
): AdminUserAccountSummary {
  const uid = String(data.uid || docId);
  return {
    uid,
    username: String(data.username || 'user').replace(/^@+/, ''),
    displayName: String(data.displayName || data.username || 'User'),
    firstName: typeof data.firstName === 'string' ? data.firstName : undefined,
    lastName: typeof data.lastName === 'string' ? data.lastName : undefined,
    email: String(data.email || ''),
    dob: typeof data.dob === 'string' ? data.dob : undefined,
    gender: typeof data.gender === 'string' ? data.gender : undefined,
    height: typeof data.height === 'string' ? data.height : undefined,
    heightUnit: data.heightUnit === 'ft' || data.heightUnit === 'cm' ? data.heightUnit : undefined,
    weight: typeof data.weight === 'string' ? data.weight : undefined,
    weightUnit:
      data.weightUnit === 'lbs' || data.weightUnit === 'kg' ? data.weightUnit : undefined,
    avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : undefined,
    authProvider:
      data.authProvider === 'google' || data.authProvider === 'both'
        ? data.authProvider
        : 'password',
    isProfileCreated: Boolean(data.isProfileCreated),
    onboardingCompleted: Boolean(data.onboardingCompleted),
    accountCreatedAt:
      typeof data.accountCreatedAt === 'string' ? data.accountCreatedAt : undefined,
    lastLoginAt: typeof data.lastLoginAt === 'string' ? data.lastLoginAt : undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
    leaderboard: leaderboard || null,
  };
}

export async function fetchAllUsersForAdmin(): Promise<{
  users: AdminUserAccountSummary[];
  source: 'cloud' | 'permission_denied' | 'offline' | 'error';
  errorMessage?: string;
}> {
  const fbUser = auth.currentUser;
  if (!fbUser || !isVerifiedAdminSession(fbUser)) {
    return {
      users: [],
      source: 'permission_denied',
      errorMessage: 'Verified administrator credentials are required.',
    };
  }
  if (isOfflineNow()) {
    return {
      users: [],
      source: 'offline',
      errorMessage: 'You are currently offline. Connect to load user accounts.',
    };
  }

  const runDirectoryFetch = async () => {
    const [usersSnap, leaderboardRes] = await Promise.all([
      getDocs(query(collection(db, 'users'), limit(250))),
      fetchWorldLeaderboard(250).catch(() => ({
        entries: [] as LeaderboardEntry[],
        source: 'error' as const,
      })),
    ]);

    const lbMap = new Map<string, LeaderboardEntry>();
    for (const entry of leaderboardRes.entries) {
      lbMap.set(entry.uid, entry);
    }

    return usersSnap.docs
      .map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        const uid = String(data.uid || d.id);
        return mapRawUserDocToSummary(d.id, data, lbMap.get(uid) || null);
      })
      .sort((a, b) => {
        const aTime = a.lastLoginAt || a.updatedAt || a.createdAt || '';
        const bTime = b.lastLoginAt || b.updatedAt || b.createdAt || '';
        return bTime.localeCompare(aTime);
      });
  };

  try {
    const users = await runDirectoryFetch();
    return { users, source: 'cloud' };
  } catch (firstError) {
    if (isFirestorePermissionError(firstError)) {
      // Force-refresh Firebase Auth JWT once in case email_verified claim was cached as false
      try {
        await fbUser.reload().catch(() => undefined);
        await fbUser.getIdToken(true);
        const users = await runDirectoryFetch();
        return { users, source: 'cloud' };
      } catch (retryError) {
        if (isFirestorePermissionError(retryError)) {
          // Best-effort fallback: load the admin's own profile doc and public leaderboard entries
          const fallbackUsers: AdminUserAccountSummary[] = [];
          try {
            const [ownSnap, lbRes] = await Promise.all([
              getDoc(doc(db, 'users', fbUser.uid)).catch(() => null),
              fetchWorldLeaderboard(250).catch(() => ({
                entries: [] as LeaderboardEntry[],
                source: 'error' as const,
              })),
            ]);
            const lbMap = new Map<string, LeaderboardEntry>();
            for (const entry of lbRes.entries) {
              lbMap.set(entry.uid, entry);
            }
            if (ownSnap && ownSnap.exists()) {
              fallbackUsers.push(
                mapRawUserDocToSummary(
                  ownSnap.id,
                  ownSnap.data({ serverTimestamps: 'estimate' }),
                  lbMap.get(fbUser.uid) || null
                )
              );
            } else {
              fallbackUsers.push({
                uid: fbUser.uid,
                username: (fbUser.email || 'admin').split('@')[0],
                displayName: fbUser.displayName || fbUser.email || 'Admin',
                email: fbUser.email || '',
                authProvider: 'password',
                isProfileCreated: true,
                onboardingCompleted: true,
                leaderboard: lbMap.get(fbUser.uid) || null,
              });
            }
            for (const entry of lbRes.entries) {
              if (entry.uid === fbUser.uid) continue;
              fallbackUsers.push({
                uid: entry.uid,
                username: entry.username,
                displayName: `@${entry.username}`,
                email: '',
                authProvider: 'password',
                isProfileCreated: true,
                onboardingCompleted: true,
                updatedAt: entry.updatedAt,
                leaderboard: entry,
              });
            }
          } catch {
            // Ignore fallback errors; banner still guides the admin to publish rules
          }

          return {
            users: fallbackUsers,
            source: 'permission_denied',
            errorMessage:
              'Firestore denied full admin listing on project "taskmaster-com". Copy and publish the updated firestore.rules in Firebase Console → Firestore Database → Rules, then click Retry.',
          };
        }
        if (isFirestoreOfflineError(retryError)) {
          return {
            users: [],
            source: 'offline',
            errorMessage: 'Network unavailable while fetching accounts.',
          };
        }
        return {
          users: [],
          source: 'error',
          errorMessage:
            retryError instanceof Error ? retryError.message : 'Failed to load user directory.',
        };
      }
    }
    if (isFirestoreOfflineError(firstError)) {
      return {
        users: [],
        source: 'offline',
        errorMessage: 'Network unavailable while fetching accounts.',
      };
    }
    console.warn('Admin fetchAllUsersForAdmin failed:', firstError);
    return {
      users: [],
      source: 'error',
      errorMessage:
        firstError instanceof Error ? firstError.message : 'Failed to load user directory.',
    };
  }
}

export async function fetchAdminUserFullDetails(
  targetUid: string
): Promise<{
  details: AdminUserFullDetails | null;
  source: 'cloud' | 'permission_denied' | 'offline' | 'not_found' | 'error';
  errorMessage?: string;
}> {
  const fbUser = auth.currentUser;
  if (!fbUser || !isVerifiedAdminSession(fbUser) || !targetUid) {
    return {
      details: null,
      source: 'permission_denied',
      errorMessage: 'Verified administrator session required.',
    };
  }
  if (isOfflineNow()) {
    return {
      details: null,
      source: 'offline',
      errorMessage: 'Cannot inspect cloud account while offline.',
    };
  }

  const runDetailsFetch = async (): Promise<{
    details: AdminUserFullDetails | null;
    source: 'cloud' | 'not_found';
    errorMessage?: string;
  }> => {
    const userSnap = await getDoc(doc(db, 'users', targetUid));
    if (!userSnap.exists()) {
      return {
        details: null,
        source: 'not_found',
        errorMessage: 'User document no longer exists.',
      };
    }

    const [
      prefsSnap,
      breakSnap,
      rankingSnap,
      habitsSnap,
      completionsSnap,
      remindersSnap,
      workoutsSnap,
      measurementsSnap,
      goalsSnap,
      achievementsSnap,
      activitiesSnap,
    ] = await Promise.all([
      getDoc(doc(db, 'users', targetUid, 'preferences', 'current')),
      getDoc(doc(db, 'users', targetUid, 'breakSettings', 'current')),
      getDoc(doc(db, 'users', targetUid, 'rankingStats', 'current')),
      getDocs(query(collection(db, 'users', targetUid, 'habits'), limit(500))),
      getDocs(query(collection(db, 'users', targetUid, 'completions'), limit(500))),
      getDocs(query(collection(db, 'users', targetUid, 'reminders'), limit(500))),
      getDocs(query(collection(db, 'users', targetUid, 'workouts'), limit(500))),
      getDocs(query(collection(db, 'users', targetUid, 'bodyMeasurements'), limit(500))),
      getDocs(query(collection(db, 'users', targetUid, 'goals'), limit(500))),
      getDocs(query(collection(db, 'users', targetUid, 'achievements'), limit(500))),
      getDocs(query(collection(db, 'users', targetUid, 'activities'), limit(500))),
    ]);

    const rawProfile = userSnap.data({ serverTimestamps: 'estimate' });
    const summary = mapRawUserDocToSummary(targetUid, rawProfile);

    const allTasks = habitsSnap.docs.map((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      return {
        archived: Boolean(data.archived),
        task: {
          id: data.id || d.id,
          uid: data.uid || targetUid,
          title: data.title || 'Habit',
          isStarred: Boolean(data.isStarred),
          category: data.category,
          priority: data.priority,
          color: data.color,
          icon: data.icon,
          reminderTime: data.reminderTime,
          reminderEnabled: data.reminderEnabled,
          createdAt: data.clientCreatedAt || timestampToIso(data.createdAt),
        } as Task,
      };
    });

    const activeTasks = allTasks
      .filter((t) => !t.archived)
      .map((t) => t.task)
      .sort((a, b) => Number(Boolean(b.isStarred)) - Number(Boolean(a.isStarred)));
    const archivedTasks = allTasks.filter((t) => t.archived).map((t) => t.task);

    const completions: Completions = {};
    completionsSnap.docs.forEach((d) => {
      const data = d.data();
      const habId = data.habitId || d.id;
      if (habId && data.dates && typeof data.dates === 'object') {
        completions[habId] = data.dates;
      }
    });

    const reminders: Reminder[] = remindersSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id || d.id,
        uid: data.uid || targetUid,
        text: data.text,
        taskName: data.taskName,
        taskId: data.taskId,
        date: data.date,
        time: data.time,
        completed: Boolean(data.completed),
        notified: Boolean(data.notified),
        enabled: data.enabled,
      };
    });

    const workouts: Workout[] = workoutsSnap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: data.id || d.id,
          name: data.name,
          date: data.date,
          completed: data.completed,
          exercises: Array.isArray(data.exercises) ? data.exercises : [],
        } as Workout;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const bodyMeasurements: BodyMeasurementEntry[] = measurementsSnap.docs
      .map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return {
          id: data.id || d.id,
          date: data.date,
          unit: data.unit === 'cm' ? 'cm' : 'in',
          measurements: data.measurements || {},
          previousMeasurements: data.previousMeasurements,
          notes: data.notes,
          createdAt: timestampToIso(data.createdAt),
        } as BodyMeasurementEntry;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const goals: GoalItem[] = goalsSnap.docs.map((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      return {
        id: data.id || d.id,
        uid: data.uid || targetUid,
        title: data.title,
        description: data.description || '',
        category: data.category,
        targetDate: data.targetDate,
        priority: data.priority,
        progress: Number(data.progress) || 0,
        completed: Boolean(data.completed),
        createdAt: data.clientCreatedAt || timestampToIso(data.createdAt),
        updatedAt: timestampToIso(data.updatedAt),
      };
    });

    const achievements: Record<string, AchievementRecord> = {};
    achievementsSnap.docs.forEach((d) => {
      const data = d.data({ serverTimestamps: 'estimate' });
      const achId = data.id || d.id;
      achievements[achId] = {
        id: achId,
        uid: data.uid || targetUid,
        achievementType: data.achievementType,
        title: data.title,
        description: data.description,
        unlocked: Boolean(data.unlocked),
        unlockedAt: data.unlockedAt ?? null,
        createdAt: timestampToIso(data.createdAt),
      };
    });

    const activities: ActivityLogItem[] = activitiesSnap.docs
      .map((d) => {
        const data = d.data({ serverTimestamps: 'estimate' });
        return {
          id: data.id || d.id,
          uid: data.uid || targetUid,
          activityType: data.activityType,
          description: data.description,
          date: data.date,
          metadata: data.metadata,
          createdAt: timestampToIso(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const breakData = breakSnap.exists() ? breakSnap.data() : null;
    const breakSettings: BreakSettings | null = breakData
      ? {
          sundayBreakEnabled: Boolean(breakData.sundayBreakEnabled),
          breakDates: sanitizeBreakDates(breakData.breakDates || []),
        }
      : null;

    return {
      source: 'cloud',
      details: {
        summary,
        preferences: prefsSnap.exists() ? prefsSnap.data({ serverTimestamps: 'estimate' }) : null,
        breakSettings,
        rankingStats: rankingSnap.exists() ? rankingSnap.data({ serverTimestamps: 'estimate' }) : null,
        activeTasks,
        archivedTasks,
        completions,
        reminders,
        workouts,
        bodyMeasurements,
        goals,
        achievements,
        activities,
      },
    };
  };

  try {
    return await runDetailsFetch();
  } catch (firstError) {
    if (isFirestorePermissionError(firstError)) {
      try {
        await fbUser.reload().catch(() => undefined);
        await fbUser.getIdToken(true);
        return await runDetailsFetch();
      } catch (retryError) {
        if (isFirestorePermissionError(retryError)) {
          return {
            details: null,
            source: 'permission_denied',
            errorMessage:
              'Firestore denied read access for this user account. Ensure the updated firestore.rules are published to project "taskmaster-com".',
          };
        }
        if (isFirestoreOfflineError(retryError)) {
          return {
            details: null,
            source: 'offline',
            errorMessage: 'Network unavailable while reading user details.',
          };
        }
        return {
          details: null,
          source: 'error',
          errorMessage:
            retryError instanceof Error ? retryError.message : 'Failed to load user details.',
        };
      }
    }
    if (isFirestoreOfflineError(firstError)) {
      return {
        details: null,
        source: 'offline',
        errorMessage: 'Network unavailable while reading user details.',
      };
    }
    console.warn('fetchAdminUserFullDetails failed:', firstError);
    return {
      details: null,
      source: 'error',
      errorMessage:
        firstError instanceof Error ? firstError.message : 'Failed to load user details.',
    };
  }
}

export async function loadTargetUserCloudBundleForAdmin(
  targetUid: string
): Promise<HydratedCloudBundle | null> {
  const res = await fetchAdminUserFullDetails(targetUid);
  if (res.source !== 'cloud' || !res.details) {
    return null;
  }
  const { details } = res;
  return {
    profile: {
      uid: details.summary.uid,
      username: details.summary.username,
      displayName: details.summary.displayName,
      firstName: details.summary.firstName || '',
      lastName: details.summary.lastName || '',
      email: details.summary.email,
      dob: details.summary.dob || '',
      gender: details.summary.gender || '',
      height: details.summary.height || '',
      heightUnit: details.summary.heightUnit || 'cm',
      weight: details.summary.weight || '',
      weightUnit: details.summary.weightUnit || 'kg',
      avatarUrl: details.summary.avatarUrl || '',
      authProvider: details.summary.authProvider,
      isProfileCreated: details.summary.isProfileCreated,
      onboardingCompleted: details.summary.onboardingCompleted,
      accountCreatedAt: details.summary.accountCreatedAt || details.summary.createdAt || '',
      lastLoginAt: details.summary.lastLoginAt || '',
    },
    preferences: details.preferences,
    breakSettings: details.breakSettings,
    rankingStats: details.rankingStats,
    tasks: details.activeTasks,
    completions: details.completions,
    reminders: details.reminders,
    workouts: details.workouts,
    bodyMeasurements: details.bodyMeasurements,
    goals: details.goals,
    achievements: details.achievements,
    activities: details.activities,
    fromServerOrCache: true,
  };
}

export type FeedbackCategory = 'bug' | 'wrong_data' | 'idea' | 'other';

export interface AppFeedbackItem {
  id: string;
  uid: string;
  username?: string;
  email?: string;
  category: FeedbackCategory;
  message: string;
  appVersion: string;
  status: 'new' | 'reviewed';
  createdAtIso: string;
  syncedToCloud: boolean;
}

const LOCAL_FEEDBACK_STORAGE_KEY = 'taskmaster_feedback_history_v1';
const LOCAL_FEEDBACK_STATUS_KEY = 'taskmaster_feedback_status_v1';

function readLocalFeedbackItems(): AppFeedbackItem[] {
  try {
    const raw = localStorage.getItem(LOCAL_FEEDBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readLocalFeedbackStatusOverrides(): Record<string, 'new' | 'reviewed'> {
  try {
    const raw = localStorage.getItem(LOCAL_FEEDBACK_STATUS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export async function submitAppFeedback(input: {
  uid?: string;
  username?: string;
  email?: string;
  category: FeedbackCategory;
  message: string;
}): Promise<{ ok: boolean; id?: string; syncedToCloud: boolean; error?: string }> {
  const cleanMessage = String(input.message || '').trim().slice(0, 2000);
  if (!cleanMessage) {
    return { ok: false, syncedToCloud: false, error: 'Please enter a message before sending.' };
  }

  const fbUser = auth.currentUser;
  const uid = String(fbUser?.uid || input.uid || 'local_user');
  const feedbackId = sanitizeDocId(
    `fb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    'fb'
  );
  const category: FeedbackCategory =
    input.category === 'bug' ||
    input.category === 'wrong_data' ||
    input.category === 'idea' ||
    input.category === 'other'
      ? input.category
      : 'other';
  const username = String(input.username || fbUser?.displayName || '').replace(/^@+/, '').slice(0, 64);
  const email = String(input.email || fbUser?.email || '').slice(0, 254);

  const appVersion = getInstalledAppVersion();
  let syncedToCloud = false;

  if (!isOfflineNow() && fbUser && isCurrentUserVerified(fbUser.uid)) {
    try {
      await setDoc(doc(db, 'feedback', feedbackId), {
        id: feedbackId,
        uid: fbUser.uid,
        ...(username ? { username } : {}),
        ...(email ? { email } : {}),
        category,
        message: cleanMessage,
        appVersion,
        status: 'new',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      syncedToCloud = true;
    } catch (err) {
      if (isFirestorePermissionError(err)) {
        // Fallback to user's own activity feed if /feedback rules aren't published yet
        try {
          await ensureUserRootExists(fbUser.uid);
          const dateStr = normalizeDateStr(new Date().toISOString().slice(0, 10));
          const categoryLabel = category.replace('_', ' ').toUpperCase();
          await setDoc(doc(db, 'users', fbUser.uid, 'activities', feedbackId), {
            id: feedbackId,
            uid: fbUser.uid,
            activityType: 'feedback',
            description: `[${categoryLabel}] ${cleanMessage}`.slice(0, 400),
            date: dateStr,
            metadata: {
              category,
              fullLength: cleanMessage.length,
            },
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          syncedToCloud = true;
        } catch {
          syncedToCloud = false;
        }
      }
    }
  }

  try {
    const existing = readLocalFeedbackItems();
    const nextItem: AppFeedbackItem = {
      id: feedbackId,
      uid,
      username: username || undefined,
      email: email || undefined,
      category,
      message: cleanMessage,
      appVersion,
      status: 'new',
      createdAtIso: new Date().toISOString(),
      syncedToCloud,
    };
    const nextList = [nextItem, ...existing].slice(0, 100);
    localStorage.setItem(LOCAL_FEEDBACK_STORAGE_KEY, JSON.stringify(nextList));
  } catch {
    // Ignore localStorage quota failures
  }

  return { ok: true, id: feedbackId, syncedToCloud };
}

export async function syncPendingOfflineFeedback(): Promise<number> {
  if (isOfflineNow()) return 0;
  const fbUser = auth.currentUser;
  if (!fbUser || !isCurrentUserVerified(fbUser.uid)) return 0;

  const localItems = readLocalFeedbackItems();
  const unsynced = localItems.filter(
    (item) => !item.syncedToCloud && (item.uid === fbUser.uid || item.uid === 'local_user')
  );
  if (unsynced.length === 0) return 0;

  let syncedCount = 0;
  const syncedIds = new Set<string>();

  for (const item of unsynced) {
    try {
      await setDoc(doc(db, 'feedback', item.id), {
        id: item.id,
        uid: fbUser.uid,
        ...(item.username ? { username: item.username.slice(0, 64) } : {}),
        ...(item.email || fbUser.email
          ? { email: String(item.email || fbUser.email).slice(0, 254) }
          : {}),
        category: normalizeFeedbackCategory(item.category),
        message: String(item.message || '').slice(0, 2000),
        appVersion: item.appVersion || getInstalledAppVersion(),
        status: 'new',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      syncedIds.add(item.id);
      syncedCount++;
    } catch (err) {
      if (isFirestorePermissionError(err)) {
        try {
          await ensureUserRootExists(fbUser.uid);
          const dateStr = normalizeDateStr(item.createdAtIso.slice(0, 10));
          const categoryLabel = item.category.replace('_', ' ').toUpperCase();
          await setDoc(doc(db, 'users', fbUser.uid, 'activities', item.id), {
            id: item.id,
            uid: fbUser.uid,
            activityType: 'feedback',
            description: `[${categoryLabel}] ${item.message}`.slice(0, 400),
            date: dateStr,
            metadata: {
              category: item.category,
              fullLength: item.message.length,
            },
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          syncedIds.add(item.id);
          syncedCount++;
        } catch {
          // Keep unsynced until rules/network allow
        }
      }
    }
  }

  if (syncedIds.size > 0) {
    try {
      const updated = localItems.map((entry) =>
        syncedIds.has(entry.id)
          ? { ...entry, uid: fbUser.uid, syncedToCloud: true }
          : entry
      );
      localStorage.setItem(LOCAL_FEEDBACK_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota issues
    }
  }

  return syncedCount;
}

function normalizeFeedbackCategory(val: unknown): FeedbackCategory {
  if (val === 'bug' || val === 'wrong_data' || val === 'idea' || val === 'other') {
    return val;
  }
  return 'other';
}

export async function fetchAllFeedbackForAdmin(): Promise<{
  items: AppFeedbackItem[];
  source: 'cloud' | 'permission_denied' | 'offline' | 'error';
  errorMessage?: string;
}> {
  const localItems = readLocalFeedbackItems();
  const statusOverrides = readLocalFeedbackStatusOverrides();
  const applyLocalStatus = (item: AppFeedbackItem): AppFeedbackItem => ({
    ...item,
    status: statusOverrides[item.id] ?? item.status,
  });

  const fbUser = auth.currentUser;
  if (!fbUser || !isVerifiedAdminSession(fbUser)) {
    return {
      items: localItems.map(applyLocalStatus),
      source: 'permission_denied',
      errorMessage: 'Verified administrator credentials are required to load cloud feedback.',
    };
  }
  if (isOfflineNow()) {
    return {
      items: localItems.map(applyLocalStatus),
      source: 'offline',
      errorMessage: 'Offline mode: showing locally saved feedback only.',
    };
  }

  const runCloudFeedbackFetch = async (): Promise<AppFeedbackItem[]> => {
    const snap = await getDocs(query(collection(db, 'feedback'), limit(250)));
    const byId = new Map<string, AppFeedbackItem>();

    for (const d of snap.docs) {
      const data = d.data({ serverTimestamps: 'estimate' });
      const id = String(data.id || d.id);
      const createdAtIso =
        timestampToIso(data.createdAt) ||
        timestampToIso(data.updatedAt) ||
        new Date().toISOString();
      byId.set(id, {
        id,
        uid: String(data.uid || ''),
        username: typeof data.username === 'string' ? data.username : undefined,
        email: typeof data.email === 'string' ? data.email : undefined,
        category: normalizeFeedbackCategory(data.category),
        message: String(data.message || ''),
        appVersion: typeof data.appVersion === 'string' ? data.appVersion : '2.0',
        status: data.status === 'reviewed' ? 'reviewed' : 'new',
        createdAtIso,
        syncedToCloud: true,
      });
    }

    // Merge local items not yet present in cloud
    for (const localItem of localItems) {
      if (!byId.has(localItem.id)) {
        byId.set(localItem.id, applyLocalStatus(localItem));
      }
    }

    return Array.from(byId.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
  };

  try {
    const items = await runCloudFeedbackFetch();
    return { items, source: 'cloud' };
  } catch (firstError) {
    if (isFirestorePermissionError(firstError)) {
      try {
        await fbUser.reload().catch(() => undefined);
        await fbUser.getIdToken(true);
        const items = await runCloudFeedbackFetch();
        return { items, source: 'cloud' };
      } catch (retryError) {
        if (isFirestorePermissionError(retryError)) {
          // Fallback: check admin's own activities for feedback records + localStorage
          const byId = new Map<string, AppFeedbackItem>();
          for (const item of localItems) {
            byId.set(item.id, applyLocalStatus(item));
          }
          try {
            const ownActs = await getDocs(
              query(
                collection(db, 'users', fbUser.uid, 'activities'),
                where('activityType', '==', 'feedback'),
                limit(50)
              )
            );
            for (const d of ownActs.docs) {
              const data = d.data({ serverTimestamps: 'estimate' });
              const id = String(data.id || d.id);
              if (!byId.has(id)) {
                const rawDesc = String(data.description || '');
                const cleanedMsg = rawDesc.replace(/^\[[A-Z_ ]+\]\s*/, '');
                byId.set(
                  id,
                  applyLocalStatus({
                    id,
                    uid: String(data.uid || fbUser.uid),
                    email: fbUser.email || undefined,
                    category: normalizeFeedbackCategory(data.metadata?.category),
                    message: cleanedMsg || rawDesc,
                    appVersion: '2.0',
                    status: 'new',
                    createdAtIso: timestampToIso(data.createdAt) || new Date().toISOString(),
                    syncedToCloud: true,
                  })
                );
              }
            }
          } catch {
            // Ignore fallback error
          }
          return {
            items: Array.from(byId.values()).sort((a, b) =>
              b.createdAtIso.localeCompare(a.createdAtIso)
            ),
            source: 'permission_denied',
            errorMessage:
              'Cloud feedback collection requires publishing the updated firestore.rules. Showing available local and synced feedback.',
          };
        }
      }
    }
    return {
      items: localItems.map(applyLocalStatus),
      source: isFirestoreOfflineError(firstError) ? 'offline' : 'error',
      errorMessage:
        firstError instanceof Error ? firstError.message : 'Unable to load feedback.',
    };
  }
}

export async function updateFeedbackStatusForAdmin(
  item: AppFeedbackItem,
  nextStatus: 'new' | 'reviewed'
): Promise<boolean> {
  try {
    const overrides = readLocalFeedbackStatusOverrides();
    overrides[item.id] = nextStatus;
    localStorage.setItem(LOCAL_FEEDBACK_STATUS_KEY, JSON.stringify(overrides));

    const existing = readLocalFeedbackItems();
    const updatedLocal = existing.map((entry) =>
      entry.id === item.id ? { ...entry, status: nextStatus } : entry
    );
    localStorage.setItem(LOCAL_FEEDBACK_STORAGE_KEY, JSON.stringify(updatedLocal));
  } catch {
    // Ignore storage quota errors
  }

  const fbUser = auth.currentUser;
  if (!isOfflineNow() && fbUser && isVerifiedAdminSession(fbUser)) {
    try {
      await updateDoc(doc(db, 'feedback', item.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function deleteFeedbackForAdmin(item: AppFeedbackItem): Promise<boolean> {
  try {
    const existing = readLocalFeedbackItems();
    const filtered = existing.filter((entry) => entry.id !== item.id);
    localStorage.setItem(LOCAL_FEEDBACK_STORAGE_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore storage quota errors
  }

  const fbUser = auth.currentUser;
  if (!isOfflineNow() && fbUser && isVerifiedAdminSession(fbUser)) {
    try {
      await deleteDoc(doc(db, 'feedback', item.id));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export const DEFAULT_APP_VERSION = '2.0.0';
const APP_INSTALLED_VERSION_KEY = 'taskmaster_installed_version_v1';
const APP_PUBLISHED_RELEASE_KEY = 'taskmaster_published_release_v1';
export const APP_RELEASE_EVENT = 'taskmaster:release-updated';
export const APP_VERSION_EVENT = 'taskmaster:version-installed';

export interface AppReleaseInfo {
  version: string;
  notes: string;
  downloadUrl?: string;
  forceNotice: boolean;
  publishedBy?: string;
  updatedAtIso: string;
  syncedToCloud?: boolean;
}

export function normalizeAppVersion(raw?: string | null): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .replace(/[^0-9.]/g, '')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');
  return cleaned || DEFAULT_APP_VERSION;
}

export function compareAppVersions(a: string, b: string): number {
  const partsA = normalizeAppVersion(a)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const partsB = normalizeAppVersion(b)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const maxLen = Math.max(partsA.length, partsB.length, 3);
  for (let i = 0; i < maxLen; i++) {
    const va = partsA[i] ?? 0;
    const vb = partsB[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function suggestNextAppVersion(current?: string | null): string {
  const norm = normalizeAppVersion(current);
  const parts = norm.split('.').map((n) => parseInt(n, 10) || 0);
  while (parts.length < 3) parts.push(0);
  parts[parts.length - 1] += 1;
  return parts.join('.');
}

export function getInstalledAppVersion(): string {
  try {
    const stored = localStorage.getItem(APP_INSTALLED_VERSION_KEY);
    return stored ? normalizeAppVersion(stored) : DEFAULT_APP_VERSION;
  } catch {
    return DEFAULT_APP_VERSION;
  }
}

export function setInstalledAppVersion(version: string): string {
  const clean = normalizeAppVersion(version);
  try {
    localStorage.setItem(APP_INSTALLED_VERSION_KEY, clean);
  } catch {
    // Ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APP_VERSION_EVENT, { detail: clean }));
  }
  return clean;
}

export function readLocalPublishedRelease(): AppReleaseInfo | null {
  try {
    const raw = localStorage.getItem(APP_PUBLISHED_RELEASE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || typeof parsed.version !== 'string') {
      return null;
    }
    return {
      version: normalizeAppVersion(parsed.version),
      notes: String(parsed.notes || ''),
      downloadUrl: typeof parsed.downloadUrl === 'string' && parsed.downloadUrl ? parsed.downloadUrl : undefined,
      forceNotice: Boolean(parsed.forceNotice ?? true),
      publishedBy: typeof parsed.publishedBy === 'string' ? parsed.publishedBy : undefined,
      updatedAtIso: typeof parsed.updatedAtIso === 'string' ? parsed.updatedAtIso : new Date().toISOString(),
      syncedToCloud: Boolean(parsed.syncedToCloud),
    };
  } catch {
    return null;
  }
}

function writeLocalPublishedRelease(release: AppReleaseInfo | null): void {
  try {
    if (release) {
      localStorage.setItem(APP_PUBLISHED_RELEASE_KEY, JSON.stringify(release));
    } else {
      localStorage.removeItem(APP_PUBLISHED_RELEASE_KEY);
    }
  } catch {
    // Ignore storage quota issues
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APP_RELEASE_EVENT, { detail: release }));
  }
}

export async function publishAppReleaseForAdmin(input: {
  version: string;
  notes: string;
  downloadUrl?: string;
  forceNotice?: boolean;
}): Promise<{
  ok: boolean;
  release?: AppReleaseInfo;
  syncedToCloud: boolean;
  warning?: string;
  error?: string;
}> {
  const cleanVersion = normalizeAppVersion(input.version);
  const cleanNotes = String(input.notes || '').trim().slice(0, 2000);
  if (!cleanNotes) {
    return {
      ok: false,
      syncedToCloud: false,
      error: 'Please enter release notes describing what is new in this update.',
    };
  }

  const rawUrl = String(input.downloadUrl || '').trim().slice(0, 500);
  const cleanUrl =
    rawUrl && /^https?:\/\//i.test(rawUrl) ? rawUrl : undefined;
  const forceNotice = input.forceNotice ?? true;

  const fbUser = auth.currentUser;
  const publishedBy = (fbUser?.email || 'admin').slice(0, 254);
  let syncedToCloud = false;
  let warning: string | undefined;

  if (!isOfflineNow() && fbUser && isVerifiedAdminSession(fbUser)) {
    try {
      await setDoc(doc(db, 'appConfig', 'release'), {
        version: cleanVersion,
        notes: cleanNotes,
        ...(cleanUrl ? { downloadUrl: cleanUrl } : {}),
        forceNotice,
        publishedBy,
        updatedAt: serverTimestamp(),
      });
      syncedToCloud = true;
    } catch (err) {
      if (isFirestorePermissionError(err)) {
        warning =
          'Saved locally for this device. Publish the updated firestore.rules so all remote user devices receive this update live.';
      } else {
        warning = 'Saved locally. Cloud update will sync once connection/rules are available.';
      }
    }
  } else {
    warning = isOfflineNow()
      ? 'Offline mode: saved locally. Connect to the internet to push to all remote users.'
      : 'Verified admin cloud session required for remote broadcast.';
  }

  const release: AppReleaseInfo = {
    version: cleanVersion,
    notes: cleanNotes,
    downloadUrl: cleanUrl,
    forceNotice,
    publishedBy,
    updatedAtIso: new Date().toISOString(),
    syncedToCloud,
  };
  writeLocalPublishedRelease(release);

  return {
    ok: true,
    release,
    syncedToCloud,
    ...(warning ? { warning } : {}),
  };
}

export async function clearPublishedAppReleaseForAdmin(): Promise<boolean> {
  writeLocalPublishedRelease(null);
  const fbUser = auth.currentUser;
  if (!isOfflineNow() && fbUser && isVerifiedAdminSession(fbUser)) {
    try {
      await deleteDoc(doc(db, 'appConfig', 'release'));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export async function fetchLatestAppRelease(): Promise<AppReleaseInfo | null> {
  const localRelease = readLocalPublishedRelease();
  const fbUser = auth.currentUser;
  if (isOfflineNow() || !fbUser || !isCurrentUserVerified(fbUser.uid)) {
    return localRelease;
  }

  try {
    const snap = await getDoc(doc(db, 'appConfig', 'release'));
    if (!snap.exists()) {
      return localRelease;
    }
    const data = snap.data({ serverTimestamps: 'estimate' });
    const cloudRelease: AppReleaseInfo = {
      version: normalizeAppVersion(String(data.version || DEFAULT_APP_VERSION)),
      notes: String(data.notes || ''),
      downloadUrl: typeof data.downloadUrl === 'string' && data.downloadUrl ? data.downloadUrl : undefined,
      forceNotice: Boolean(data.forceNotice ?? true),
      publishedBy: typeof data.publishedBy === 'string' ? data.publishedBy : undefined,
      updatedAtIso: timestampToIso(data.updatedAt),
      syncedToCloud: true,
    };
    writeLocalPublishedRelease(cloudRelease);
    return cloudRelease;
  } catch {
    return localRelease;
  }
}

export function subscribeAppRelease(
  onChange: (release: AppReleaseInfo | null) => void
): () => void {
  onChange(readLocalPublishedRelease());

  const handleLocalEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<AppReleaseInfo | null>).detail;
    onChange(detail !== undefined ? detail : readLocalPublishedRelease());
  };

  const handleStorageEvent = (ev: StorageEvent) => {
    if (ev.key === APP_PUBLISHED_RELEASE_KEY) {
      onChange(readLocalPublishedRelease());
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(APP_RELEASE_EVENT, handleLocalEvent);
    window.addEventListener('storage', handleStorageEvent);
  }

  let unsubFirestore: (() => void) | null = null;
  const fbUser = auth.currentUser;
  if (!isOfflineNow() && fbUser && isCurrentUserVerified(fbUser.uid)) {
    unsubFirestore = onSnapshot(
      doc(db, 'appConfig', 'release'),
      (snap) => {
        if (!snap.exists()) {
          const local = readLocalPublishedRelease();
          if (local?.syncedToCloud) {
            writeLocalPublishedRelease(null);
            onChange(null);
          }
          return;
        }
        const data = snap.data({ serverTimestamps: 'estimate' });
        const cloudRelease: AppReleaseInfo = {
          version: normalizeAppVersion(String(data.version || DEFAULT_APP_VERSION)),
          notes: String(data.notes || ''),
          downloadUrl:
            typeof data.downloadUrl === 'string' && data.downloadUrl
              ? data.downloadUrl
              : undefined,
          forceNotice: Boolean(data.forceNotice ?? true),
          publishedBy: typeof data.publishedBy === 'string' ? data.publishedBy : undefined,
          updatedAtIso: timestampToIso(data.updatedAt),
          syncedToCloud: true,
        };
        writeLocalPublishedRelease(cloudRelease);
        onChange(cloudRelease);
      },
      () => {
        // Ignore permission-denied / offline snapshot errors; local fallback remains active
      }
    );
  }

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener(APP_RELEASE_EVENT, handleLocalEvent);
      window.removeEventListener('storage', handleStorageEvent);
    }
    if (unsubFirestore) {
      try {
        unsubFirestore();
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}


