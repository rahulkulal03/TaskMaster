import { doc, getDoc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db, OperationType, handleFirestoreError, isOfflineFirestoreError } from '../firebase';
import { BodyMeasurementEntry, BreakSettings, Completions, Reminder, Task, Workout } from '../types';
import { readBackupKey, readStoredJson } from '../utils/storage';
import {
  calculateRankingState,
  PersistedRankingStats,
  RANK_TIERS,
  sanitizeBreakDates,
} from '../utils/ranking';
import { APP_THEMES, BADGE_ANIMATION_STYLES, BadgeAnimationStyleId } from '../constants';
import {
  compressAvatarDataUrl,
  getUserDocId,
  normalizeDateStr,
  normalizeTimeStr,
  sanitizeDocId,
} from './firestore/common';
import { fetchAllUserHabits } from './firestore/habitService';
import { fetchHabitCompletions } from './firestore/habitCompletionService';
import { fetchReminders } from './firestore/reminderService';
import { fetchWorkouts } from './firestore/workoutService';
import { fetchBodyMeasurements } from './firestore/bodyMeasurementService';
import { fetchBreakDaySettings, fetchUserPreferences } from './firestore/settingsService';
import { fetchRankingStats } from './firestore/rankingService';
import { updateUserProfileInFirestore } from './firestore/userService';

export interface MigrationReport {
  status: 'already_migrated' | 'migrated' | 'skipped_no_local_data' | 'partial';
  migratedCollections: string[];
}

const MIGRATION_VERSION = 1;

function safeParseLocal<T>(key: string, fallback: T): T {
  return readStoredJson<T>(key, fallback);
}

export async function migrateLegacyLocalDataIfNeeded(uid: string): Promise<MigrationReport> {
  if (!uid || typeof window === 'undefined') {
    return { status: 'skipped_no_local_data', migratedCollections: [] };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { status: 'skipped_no_local_data', migratedCollections: [] };
  }

  const userDocId = getUserDocId(uid);
  const migrationPath = `users/${userDocId}/settings/migration`;
  const migrationRef = doc(db, 'users', userDocId, 'settings', 'migration');

  try {
    const existingMig = await getDoc(migrationRef);
    if (existingMig.exists() && existingMig.data()?.migrationCompleted === true) {
      return {
        status: 'already_migrated',
        migratedCollections: Array.isArray(existingMig.data()?.migratedCollections)
          ? existingMig.data()?.migratedCollections
          : [],
      };
    }
  } catch (error) {
    if (isOfflineFirestoreError(error)) {
      return { status: 'skipped_no_local_data', migratedCollections: [] };
    }
    handleFirestoreError(error, OperationType.GET, migrationPath);
  }

  // Read legacy localStorage & IndexedDB backup
  let localTasks = safeParseLocal<Task[]>('habit_tasks', []);
  if (localTasks.length === 0) {
    const b = await readBackupKey<Task[]>('habit_tasks');
    if (Array.isArray(b)) localTasks = b;
  }

  let localCompletions = safeParseLocal<Completions>('habit_completions', {});
  if (Object.keys(localCompletions).length === 0) {
    const b = await readBackupKey<Completions>('habit_completions');
    if (b && typeof b === 'object') localCompletions = b;
  }

  let localReminders = safeParseLocal<Reminder[]>('habit_reminders', []);
  if (localReminders.length === 0) {
    const b = await readBackupKey<Reminder[]>('habit_reminders');
    if (Array.isArray(b)) localReminders = b;
  }

  let localWorkouts = safeParseLocal<Workout[]>('habit_workouts', []);
  if (localWorkouts.length === 0) {
    const b = await readBackupKey<Workout[]>('habit_workouts');
    if (Array.isArray(b)) localWorkouts = b;
  }

  const localMeasurementsRaw = safeParseLocal<BodyMeasurementEntry[]>(
    'taskmaster_body_measurements',
    []
  );
  // Do not migrate synthetic demo entries into a user's real cloud history
  const localMeasurements = localMeasurementsRaw.filter(
    (entry) => entry && entry.id !== 'meas_demo_current' && entry.id !== 'meas_demo_prev'
  );

  const localProfile = safeParseLocal<Record<string, any> | null>('habit_profile', null);
  const localAvatar = window.localStorage.getItem('user_profile_avatar') || '';
  const localProfileCompleted =
    window.localStorage.getItem('taskmaster_profile_completed') === 'true';
  const localOnboardingSeen =
    window.localStorage.getItem('taskmaster_onboarding_guide_seen') === 'true';
  const localTheme = window.localStorage.getItem('habit_theme');
  const localBadgeAnim = window.localStorage.getItem('habit_badge_animation') as BadgeAnimationStyleId | null;
  const localCustomRingtoneName = window.localStorage.getItem('custom_ringtone_name');
  const localBreakSettings = safeParseLocal<BreakSettings | null>('habit_break_settings', null);
  const localRankingStats = safeParseLocal<PersistedRankingStats | null>('habit_ranking_stats', null);

  // Check current cloud state so we NEVER overwrite existing cloud documents
  const [
    cloudHabits,
    cloudCompletions,
    cloudReminders,
    cloudWorkouts,
    cloudMeasurements,
    cloudBreakSettings,
    cloudPrefs,
    cloudRanking,
  ] = await Promise.all([
    fetchAllUserHabits(uid),
    fetchHabitCompletions(uid),
    fetchReminders(uid),
    fetchWorkouts(uid),
    fetchBodyMeasurements(uid),
    fetchBreakDaySettings(uid),
    fetchUserPreferences(uid),
    fetchRankingStats(uid),
  ]);

  const migratedCollections: string[] = [];

  // Helper to commit writes in <= 400 operation chunks
  type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
  const pendingOps: BatchOp[] = [];

  // 1. Migrate Profile Details (if any local profile info exists)
  if (localProfile || localAvatar || localProfileCompleted || localOnboardingSeen) {
    const profilePatch: Record<string, any> = {};
    if (localProfile?.displayName) profilePatch.displayName = localProfile.displayName;
    if (localProfile?.firstName) profilePatch.firstName = localProfile.firstName;
    if (localProfile?.lastName) profilePatch.lastName = localProfile.lastName;
    if (localProfile?.dob) profilePatch.dateOfBirth = localProfile.dob;
    if (localProfile?.gender) profilePatch.gender = localProfile.gender;
    if (localProfile?.height) profilePatch.height = String(localProfile.height);
    if (localProfile?.heightUnit) profilePatch.heightUnit = localProfile.heightUnit;
    if (localProfile?.weight) profilePatch.weight = String(localProfile.weight);
    if (localProfile?.weightUnit) profilePatch.weightUnit = localProfile.weightUnit;
    if (localProfileCompleted || (localProfile?.dob && localProfile?.gender && localProfile?.displayName)) {
      profilePatch.isProfileCreated = true;
    }
    if (localOnboardingSeen) {
      profilePatch.onboardingCompleted = true;
    }
    const avatarCandidate = localAvatar || localProfile?.avatarUrl;
    if (typeof avatarCandidate === 'string' && avatarCandidate.length > 0) {
      const compressed = await compressAvatarDataUrl(avatarCandidate, 220000);
      if (compressed) profilePatch.profilePhotoUrl = compressed;
    }

    if (Object.keys(profilePatch).length > 0) {
      await updateUserProfileInFirestore(uid, profilePatch);
      migratedCollections.push('profile');
    }
  }

  // 2. Migrate Habits (only if cloud has no habits yet)
  if (cloudHabits.allHabits.length === 0 && localTasks.length > 0) {
    localTasks.forEach((task, idx) => {
      const habitId = sanitizeDocId(task.id, `hab_${idx}`);
      const ref = doc(db, 'users', userDocId, 'habits', habitId);
      pendingOps.push((batch) =>
        batch.set(ref, {
          habitId,
          uid,
          title: ((task.title || task.name || '').trim() || 'Habit').slice(0, 200),
          description: '',
          starred: Boolean(task.isStarred),
          order: idx,
          archived: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });
    migratedCollections.push('habits');
  }

  // 3. Migrate Habit Completions (only if cloud has no completions yet)
  if (cloudCompletions.count === 0 && Object.keys(localCompletions).length > 0) {
    let addedCompletion = false;
    for (const [rawHabitId, dateMap] of Object.entries(localCompletions)) {
      if (!dateMap || typeof dateMap !== 'object') continue;
      const habitId = sanitizeDocId(rawHabitId, 'hab');
      for (const [rawDate, val] of Object.entries(dateMap)) {
        if (!val) continue;
        const cleanDate = normalizeDateStr(rawDate);
        const completionId = sanitizeDocId(`${habitId}_${cleanDate}`, 'comp');
        const ref = doc(db, 'users', userDocId, 'habitCompletions', completionId);
        pendingOps.push((batch) =>
          batch.set(ref, {
            completionId,
            uid,
            habitId,
            completionDate: cleanDate,
            completed: true,
            completedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        addedCompletion = true;
      }
    }
    if (addedCompletion) {
      migratedCollections.push('habitCompletions');
    }
  }

  // 4. Migrate Reminders (only if cloud has no reminders yet)
  if (cloudReminders.length === 0 && localReminders.length > 0) {
    localReminders.forEach((rem, idx) => {
      const reminderId = sanitizeDocId(rem.id, `rem_${idx}`);
      const ref = doc(db, 'users', userDocId, 'reminders', reminderId);
      const title = ((rem.text || rem.taskName || '').trim() || 'Reminder').slice(0, 300);
      pendingOps.push((batch) =>
        batch.set(ref, {
          reminderId,
          uid,
          title,
          description: '',
          date: normalizeDateStr(rem.date),
          time: normalizeTimeStr(rem.time),
          completed: Boolean(rem.completed),
          notified: Boolean(rem.notified),
          alarmTone: String(localProfile?.alarmSound || 'alarm_1').slice(0, 64),
          snoozeDuration: 10,
          snoozeUntil: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });
    migratedCollections.push('reminders');
  }

  // 5. Migrate Workouts (only if cloud has no workouts yet)
  if (cloudWorkouts.rawCount === 0 && localWorkouts.length > 0) {
    let addedWorkouts = false;
    localWorkouts.forEach((workout) => {
      const date = normalizeDateStr(workout.date);
      (workout.exercises || []).forEach((ex, exIdx) => {
        const workoutId = sanitizeDocId(ex.id || `${date}_${exIdx}`, 'wrk');
        const ref = doc(db, 'users', userDocId, 'workouts', workoutId);
        const payload: Record<string, any> = {
          workoutId,
          uid,
          exerciseId: sanitizeDocId(ex.id || ex.name, 'ex'),
          exerciseName: ((ex.name || '').trim() || 'Exercise').slice(0, 160),
          category: ((ex.category || '').trim() || 'General').slice(0, 80),
          date,
          sets: Math.min(100, Math.max(1, Math.floor(ex.sets || 3))),
          reps: Math.min(1000, Math.max(1, Math.floor(ex.reps || 10))),
          weight: Math.min(2000, Math.max(0, Number(ex.weight) || 0)),
          completed: Boolean(ex.completed),
          notes: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (ex.image && ex.image.length <= 500) {
          payload.image = ex.image;
        }
        if (Array.isArray(ex.targetMuscles) && ex.targetMuscles.length > 0) {
          payload.targetMuscles = ex.targetMuscles
            .filter((m): m is string => typeof m === 'string' && m.length > 0)
            .slice(0, 20);
        }
        pendingOps.push((batch) => batch.set(ref, payload));
        addedWorkouts = true;
      });
    });
    if (addedWorkouts) {
      migratedCollections.push('workouts');
    }
  }

  // 6. Migrate Body Measurements (only if cloud has no measurements yet)
  if (cloudMeasurements.rawCount === 0 && localMeasurements.length > 0) {
    let addedMeas = false;
    for (const entry of localMeasurements) {
      const cleanDate = normalizeDateStr(entry.date);
      const unit: 'in' | 'cm' = entry.unit === 'cm' ? 'cm' : 'in';
      for (const [bodyPart, size] of Object.entries(entry.measurements || {})) {
        const cleanBodyPart = bodyPart.trim().slice(0, 64);
        if (!cleanBodyPart || typeof size !== 'number' || !Number.isFinite(size) || size <= 0 || size > 1000) {
          continue;
        }
        const measurementId = sanitizeDocId(`${cleanDate}_${cleanBodyPart}`, 'meas');
        const ref = doc(db, 'users', userDocId, 'bodyMeasurements', measurementId);
        const payload: Record<string, any> = {
          measurementId,
          uid,
          bodyPart: cleanBodyPart,
          size: Math.round(size * 100) / 100,
          unit,
          date: cleanDate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        const prev = entry.previousMeasurements?.[bodyPart];
        if (typeof prev === 'number' && Number.isFinite(prev) && prev >= 0 && prev <= 1000) {
          payload.previousSize = Math.round(prev * 100) / 100;
        }
        pendingOps.push((batch) => batch.set(ref, payload));
        addedMeas = true;
      }
    }
    if (addedMeas) {
      migratedCollections.push('bodyMeasurements');
    }
  }

  // 7. Migrate Break Settings (only if cloud doc absent)
  if (!cloudBreakSettings && localBreakSettings) {
    const ref = doc(db, 'users', userDocId, 'settings', 'breakDays');
    pendingOps.push((batch) =>
      batch.set(ref, {
        uid,
        sundayBreakEnabled: Boolean(localBreakSettings.sundayBreakEnabled),
        selectedBreakDates: sanitizeBreakDates(localBreakSettings.breakDates || []),
        updatedAt: serverTimestamp(),
      })
    );
    migratedCollections.push('settings/breakDays');
  }

  // 8. Migrate Preferences (only if cloud doc absent)
  if (!cloudPrefs) {
    const validTheme =
      localTheme && APP_THEMES.some((t) => t.id === localTheme) ? localTheme : 'dark';
    const validLanguage =
      typeof localProfile?.language === 'string' && localProfile.language.trim()
        ? localProfile.language.trim()
        : 'en';
    const validAnim =
      localBadgeAnim && BADGE_ANIMATION_STYLES.some((s) => s.id === localBadgeAnim)
        ? localBadgeAnim
        : (localProfile?.badgeAnimation &&
          BADGE_ANIMATION_STYLES.some((s) => s.id === localProfile.badgeAnimation)
            ? localProfile.badgeAnimation
            : 'cinematic_particle_reveal');
    const alarmTone =
      typeof localProfile?.alarmSound === 'string' && localProfile.alarmSound.trim()
        ? localProfile.alarmSound.trim()
        : 'alarm_1';

    const ref = doc(db, 'users', userDocId, 'settings', 'preferences');
    pendingOps.push((batch) =>
      batch.set(ref, {
        uid,
        selectedTheme: validTheme,
        selectedLanguage: validLanguage.slice(0, 20),
        selectedBadgeAnimation: validAnim,
        alarmTone: alarmTone.slice(0, 64),
        customRingtoneName: localCustomRingtoneName ? localCustomRingtoneName.slice(0, 120) : null,
        onboardingCompleted: localOnboardingSeen,
        updatedAt: serverTimestamp(),
      })
    );
    migratedCollections.push('settings/preferences');
  }

  // 9. Migrate Ranking Stats & Achievements (only if cloud ranking/stats absent)
  if (!cloudRanking && (localRankingStats || localTasks.length > 0)) {
    const effectiveBreak = localBreakSettings || { sundayBreakEnabled: false, breakDates: [] };
    const summary = calculateRankingState(
      localTasks,
      localCompletions,
      localRankingStats || undefined,
      effectiveBreak
    );
    const rankRef = doc(db, 'users', userDocId, 'ranking', 'stats');
    const allDates = new Set<string>();
    let latestDate = '';
    Object.values(localCompletions).forEach((dMap) => {
      if (!dMap) return;
      Object.entries(dMap).forEach(([dStr, done]) => {
        if (done) {
          allDates.add(dStr);
          if (dStr > latestDate) latestDate = dStr;
        }
      });
    });

    const sanitizedBadges: Record<string, string> = {};
    for (const [k, v] of Object.entries(summary.unlockedBadges || {}).slice(0, 20)) {
      if (typeof k === 'string' && k && typeof v === 'string') {
        sanitizedBadges[k] = normalizeDateStr(v);
      }
    }

    const rankPayload: Record<string, any> = {
      uid,
      currentStreak: Math.max(0, Math.floor(summary.currentStreak)),
      longestStreak: Math.max(0, Math.floor(summary.longestStreak)),
      rankPoints: Math.max(0, Math.floor(summary.rankPoints)),
      currentRank: (summary.currentRank?.id || '').slice(0, 40),
      totalCompletedDays: allDates.size,
      lastCompletedDate: latestDate ? normalizeDateStr(latestDate) : '',
      unlockedBadges: sanitizedBadges,
      updatedAt: serverTimestamp(),
    };
    if (localRankingStats?.eliteAchievedDate) {
      rankPayload.eliteAchievedDate = normalizeDateStr(localRankingStats.eliteAchievedDate);
    }
    pendingOps.push((batch) => batch.set(rankRef, rankPayload));
    migratedCollections.push('ranking');

    // Also migrate unlocked badge achievements
    const validAnim =
      localBadgeAnim && BADGE_ANIMATION_STYLES.some((s) => s.id === localBadgeAnim)
        ? localBadgeAnim
        : 'cinematic_particle_reveal';
    for (const [rankId, unlockedDate] of Object.entries(sanitizedBadges)) {
      const tier = RANK_TIERS.find((t) => t.id === rankId);
      if (!tier) continue;
      const achId = sanitizeDocId(`rank_${tier.id}`, 'ach');
      const achRef = doc(db, 'users', userDocId, 'achievements', achId);
      pendingOps.push((batch) =>
        batch.set(achRef, {
          achievementId: achId,
          uid,
          achievementType: 'rank_badge',
          title: `${tier.name} Rank`.slice(0, 100),
          description: (tier.motivation || `${tier.name} Rank unlocked`).slice(0, 300),
          unlocked: true,
          unlockedAt: serverTimestamp(),
          unlockedDate: normalizeDateStr(unlockedDate),
          animationType: validAnim,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    if (Object.keys(summary.unlockedBadges || {}).length > 0) {
      migratedCollections.push('achievements');
    }
  }

  // Commit in chunks of 400
  const CHUNK_SIZE = 400;
  try {
    for (let i = 0; i < pendingOps.length; i += CHUNK_SIZE) {
      const chunk = pendingOps.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      chunk.forEach((op) => op(batch));
      await batch.commit();
    }

    // Mark migration complete ONLY after all batches succeed
    await setDoc(migrationRef, {
      uid,
      migrationVersion: MIGRATION_VERSION,
      migrationCompleted: true,
      migrationCompletedAt: serverTimestamp(),
      migratedCollections: migratedCollections.slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, migrationPath);
  }

  return {
    status: migratedCollections.length > 0 ? 'migrated' : 'skipped_no_local_data',
    migratedCollections,
  };
}
