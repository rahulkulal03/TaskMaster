import { User as FirebaseUser } from 'firebase/auth';
import { Unsubscribe } from 'firebase/firestore';
import { isOfflineFirestoreError, waitForFirestorePendingWrites } from '../firebase';
import {
  BodyMeasurementEntry,
  BreakSettings,
  Completions,
  Reminder,
  Task,
  Workout,
} from '../types';
import { RANK_TIERS } from '../utils/ranking';
import { migrateLegacyLocalDataIfNeeded } from './dataMigration';
import {
  CloudAchievement,
  fetchAchievements,
  saveRankAchievementInFirestore,
  subscribeAchievements,
} from './firestore/achievementService';
import {
  fetchBodyMeasurements,
  subscribeBodyMeasurements,
} from './firestore/bodyMeasurementService';
import {
  fetchHabitCompletions,
  subscribeHabitCompletions,
} from './firestore/habitCompletionService';
import { fetchAllUserHabits, subscribeActiveHabits } from './firestore/habitService';
import {
  CloudRankingStats,
  fetchRankingStats,
  subscribeRankingStats,
} from './firestore/rankingService';
import { fetchReminders, subscribeReminders } from './firestore/reminderService';
import {
  CloudUserPreferences,
  fetchBreakDaySettings,
  fetchUserPreferences,
  subscribeBreakDaySettings,
  subscribeUserPreferences,
} from './firestore/settingsService';
import {
  CloudUserProfile,
  ensureUserProfile,
  fetchUserProfile,
  subscribeUserProfile,
} from './firestore/userService';
import { fetchWorkouts, subscribeWorkouts } from './firestore/workoutService';
import {
  getUserDocId,
  refreshPendingSyncCount,
  setActiveSyncUid,
  setSyncStateDirect,
  setUserDocId,
} from './firestore/common';
import {
  getOfflineMutationQueue,
  loadOfflineSnapshot,
  loadStoredUserDocId,
  replayOfflineMutations,
  saveOfflineSnapshot,
  saveStoredUserDocId,
} from './offlineStore';
import { ensureOfflineMutationExecutorRegistered } from './offlineSyncEngine';

export interface CloudAppData {
  profile: CloudUserProfile;
  tasks: Task[];
  completions: Completions;
  reminders: Reminder[];
  workouts: Workout[];
  bodyMeasurements: BodyMeasurementEntry[];
  breakSettings: BreakSettings;
  preferences: CloudUserPreferences;
  rankingStats: CloudRankingStats | null;
  achievements: CloudAchievement[];
}

async function fetchWithOfflineFallback<T>(
  fetcher: () => Promise<T>,
  fallbackValue: T,
  hasOfflineBackup: boolean
): Promise<{ data: T; usedOfflineFallback: boolean }> {
  try {
    const data = await fetcher();
    return { data, usedOfflineFallback: false };
  } catch (error) {
    if (isOfflineFirestoreError(error) || hasOfflineBackup) {
      if (isOfflineFirestoreError(error)) {
        return { data: fallbackValue, usedOfflineFallback: true };
      }
    }
    throw error;
  }
}

export async function loadAllUserCloudData(
  fbUser: FirebaseUser,
  preferredUsername?: string | null
): Promise<CloudAppData> {
  const uid = fbUser.uid;
  ensureOfflineMutationExecutorRegistered();
  setActiveSyncUid(uid);

  const storedDocId = await loadStoredUserDocId(uid);
  if (storedDocId) {
    setUserDocId(uid, storedDocId);
  }

  const offlineSnapshot = await loadOfflineSnapshot(uid);
  const initialQueue = await getOfflineMutationQueue(uid);
  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;

  setSyncStateDirect({
    state: isOfflineNow ? 'offline' : 'syncing',
    pendingCount: initialQueue.length,
    lastError: null,
  });

  // Step 1: Resolve user profile & userDocId (uses Firestore cache or offlineSnapshot when offline)
  const { profile: ensuredProfile } = await ensureUserProfile(fbUser, preferredUsername);
  const resolvedDocId = getUserDocId(uid);
  await saveStoredUserDocId(uid, resolvedDocId);

  // If offline and we already have a persisted local snapshot, hydrate immediately from it
  // so every offline edit (habits, completions, workouts, measurements, reminders, settings)
  // survives closing/reopening the app offline with zero data loss.
  if (isOfflineNow && offlineSnapshot) {
    const prefsFromSnap: CloudUserPreferences = {
      selectedTheme: offlineSnapshot.preferences?.selectedTheme || 'dark',
      selectedLanguage: offlineSnapshot.preferences?.selectedLanguage || 'en',
      selectedBadgeAnimation:
        offlineSnapshot.preferences?.selectedBadgeAnimation || 'cinematic_particle_reveal',
      alarmTone: offlineSnapshot.preferences?.alarmTone || 'alarm_1',
      customRingtoneName: offlineSnapshot.preferences?.customRingtoneName ?? null,
      onboardingCompleted: Boolean(
        offlineSnapshot.preferences?.onboardingCompleted ??
          offlineSnapshot.profile?.onboardingCompleted
      ),
    };

    setSyncStateDirect({
      state: 'offline',
      pendingCount: initialQueue.length,
      lastError:
        initialQueue.length > 0
          ? `Offline: ${initialQueue.length} local change${initialQueue.length > 1 ? 's' : ''} queued to sync.`
          : 'Offline mode — using locally saved data.',
    });

    return {
      profile: (offlineSnapshot.profile || ensuredProfile) as CloudUserProfile,
      tasks: Array.isArray(offlineSnapshot.tasks) ? offlineSnapshot.tasks : [],
      completions: offlineSnapshot.completions || {},
      reminders: Array.isArray(offlineSnapshot.reminders) ? offlineSnapshot.reminders : [],
      workouts: Array.isArray(offlineSnapshot.workouts) ? offlineSnapshot.workouts : [],
      bodyMeasurements: Array.isArray(offlineSnapshot.bodyMeasurements)
        ? offlineSnapshot.bodyMeasurements
        : [],
      breakSettings: offlineSnapshot.breakSettings || {
        sundayBreakEnabled: false,
        breakDates: [],
      },
      preferences: prefsFromSnap,
      rankingStats: offlineSnapshot.rankingStats || null,
      achievements: Array.isArray(offlineSnapshot.achievements)
        ? offlineSnapshot.achievements
        : [],
    };
  }

  // Step 2 (Online): Flush any offline edits queued from a previous offline session BEFORE fetching,
  // so Firestore reflects all local edits and syncs cleanly across devices.
  if (!isOfflineNow && initialQueue.length > 0) {
    await replayOfflineMutations(uid);
    await waitForFirestorePendingWrites(5000);
  }

  // Step 3: Safe one-time migration of legacy localStorage/IndexedDB data if cloud is empty
  await migrateLegacyLocalDataIfNeeded(uid);

  const hasBackup = Boolean(offlineSnapshot);
  const fallbackPrefs: CloudUserPreferences | null = offlineSnapshot?.preferences
    ? {
        selectedTheme: offlineSnapshot.preferences.selectedTheme || 'dark',
        selectedLanguage: offlineSnapshot.preferences.selectedLanguage || 'en',
        selectedBadgeAnimation:
          offlineSnapshot.preferences.selectedBadgeAnimation || 'cinematic_particle_reveal',
        alarmTone: offlineSnapshot.preferences.alarmTone || 'alarm_1',
        customRingtoneName: offlineSnapshot.preferences.customRingtoneName ?? null,
        onboardingCompleted: Boolean(offlineSnapshot.preferences.onboardingCompleted),
      }
    : null;

  // Step 4: Load all Firestore collections & documents in parallel (with seamless offline fallback)
  const [
    profileRes,
    habitsRes,
    completionsRes,
    rankingRes,
    remindersRes,
    workoutsRes,
    measurementsRes,
    breakRes,
    prefsRes,
    achievementsRes,
  ] = await Promise.all([
    fetchWithOfflineFallback(
      () => fetchUserProfile(uid),
      (offlineSnapshot?.profile as CloudUserProfile | undefined) || ensuredProfile,
      hasBackup
    ),
    fetchWithOfflineFallback(
      () => fetchAllUserHabits(uid),
      { activeTasks: offlineSnapshot?.tasks || [], allHabits: [] },
      hasBackup
    ),
    fetchWithOfflineFallback(
      () => fetchHabitCompletions(uid),
      { completions: offlineSnapshot?.completions || {}, count: 0 },
      hasBackup
    ),
    fetchWithOfflineFallback(
      () => fetchRankingStats(uid),
      (offlineSnapshot?.rankingStats as CloudRankingStats | null) || null,
      hasBackup
    ),
    fetchWithOfflineFallback(
      () => fetchReminders(uid),
      offlineSnapshot?.reminders || [],
      hasBackup
    ),
    fetchWithOfflineFallback(
      () => fetchWorkouts(uid),
      { workouts: offlineSnapshot?.workouts || [], rawCount: 0 },
      hasBackup
    ),
    fetchWithOfflineFallback(
      () => fetchBodyMeasurements(uid),
      { entries: offlineSnapshot?.bodyMeasurements || [], rawCount: 0 },
      hasBackup
    ),
    fetchWithOfflineFallback(
      () => fetchBreakDaySettings(uid),
      offlineSnapshot?.breakSettings || null,
      hasBackup
    ),
    fetchWithOfflineFallback(() => fetchUserPreferences(uid), fallbackPrefs, hasBackup),
    fetchWithOfflineFallback(
      () => fetchAchievements(uid),
      offlineSnapshot?.achievements || [],
      hasBackup
    ),
  ]);

  const anyFallback =
    profileRes.usedOfflineFallback ||
    habitsRes.usedOfflineFallback ||
    completionsRes.usedOfflineFallback ||
    rankingRes.usedOfflineFallback ||
    remindersRes.usedOfflineFallback ||
    workoutsRes.usedOfflineFallback ||
    measurementsRes.usedOfflineFallback ||
    breakRes.usedOfflineFallback ||
    prefsRes.usedOfflineFallback ||
    achievementsRes.usedOfflineFallback;

  const resolvedProfile = profileRes.data || ensuredProfile;
  const resolvedPrefs: CloudUserPreferences = prefsRes.data || {
    selectedTheme: 'dark',
    selectedLanguage: 'en',
    selectedBadgeAnimation: 'cinematic_particle_reveal',
    alarmTone: 'alarm_1',
    onboardingCompleted: Boolean(resolvedProfile.onboardingCompleted),
  };

  const achievements = achievementsRes.data;
  const rankingStats = rankingRes.data;

  // Merge permanently unlocked badges from both ranking/stats and achievements collection
  const mergedBadges: Record<string, string> = {
    ...(rankingStats?.unlockedBadges || {}),
  };
  for (const ach of achievements) {
    if (ach.unlocked && ach.achievementId.startsWith('rank_')) {
      const rankId = ach.achievementId.replace(/^rank_/, '');
      if (!mergedBadges[rankId]) {
        mergedBadges[rankId] = ach.unlockedDate;
      }
    }
  }

  // Backfill any missing achievement document from rankingStats.unlockedBadges
  if (!isOfflineNow && !anyFallback) {
    const existingAchIds = new Set(achievements.map((a) => a.achievementId));
    for (const [rankId, unlockedDate] of Object.entries(mergedBadges)) {
      const tier = RANK_TIERS.find((t) => t.id === rankId);
      if (tier && !existingAchIds.has(`rank_${tier.id}`)) {
        void saveRankAchievementInFirestore(
          uid,
          tier,
          unlockedDate,
          resolvedPrefs.selectedBadgeAnimation
        );
      }
    }
  }

  const mergedRankingStats: CloudRankingStats | null = rankingStats
    ? { ...rankingStats, unlockedBadges: mergedBadges }
    : Object.keys(mergedBadges).length > 0
    ? {
        currentStreak: 0,
        longestStreak: 0,
        rankPoints: 0,
        currentRank: '',
        totalCompletedDays: 0,
        lastCompletedDate: '',
        unlockedBadges: mergedBadges,
      }
    : null;

  const finalData: CloudAppData = {
    profile: resolvedProfile,
    tasks: habitsRes.data.activeTasks,
    completions: completionsRes.data.completions,
    reminders: remindersRes.data,
    workouts: workoutsRes.data.workouts,
    bodyMeasurements: measurementsRes.data.entries,
    breakSettings: breakRes.data || { sundayBreakEnabled: false, breakDates: [] },
    preferences: resolvedPrefs,
    rankingStats: mergedRankingStats,
    achievements,
  };

  // Persist complete UID-isolated local snapshot for instant offline access
  await saveOfflineSnapshot(uid, {
    userDocId: resolvedDocId,
    ...finalData,
  });

  const remainingPending = await refreshPendingSyncCount(uid);
  const offlineState =
    anyFallback || (typeof navigator !== 'undefined' && navigator.onLine === false);

  setSyncStateDirect({
    state: offlineState ? 'offline' : remainingPending > 0 ? 'syncing' : 'synced',
    pendingCount: remainingPending,
    lastSyncedAt: offlineState ? null : new Date().toISOString(),
    lastError: offlineState ? 'Offline mode — using locally saved data.' : null,
  });

  return finalData;
}

export interface CloudSyncCallbacks {
  onProfile: (profile: CloudUserProfile) => void;
  onTasks: (tasks: Task[]) => void;
  onCompletions: (completions: Completions) => void;
  onReminders: (reminders: Reminder[]) => void;
  onWorkouts: (workouts: Workout[]) => void;
  onBodyMeasurements: (entries: BodyMeasurementEntry[]) => void;
  onBreakSettings: (settings: BreakSettings) => void;
  onPreferences: (prefs: CloudUserPreferences) => void;
  onRankingStats: (stats: CloudRankingStats | null) => void;
  onAchievements: (achievements: CloudAchievement[]) => void;
}

export function subscribeToUserCloudData(
  uid: string,
  callbacks: CloudSyncCallbacks
): () => void {
  const unsubs: Unsubscribe[] = [
    subscribeUserProfile(uid, callbacks.onProfile),
    subscribeActiveHabits(uid, callbacks.onTasks),
    subscribeHabitCompletions(uid, callbacks.onCompletions),
    subscribeReminders(uid, callbacks.onReminders),
    subscribeWorkouts(uid, callbacks.onWorkouts),
    subscribeBodyMeasurements(uid, callbacks.onBodyMeasurements),
    subscribeBreakDaySettings(uid, callbacks.onBreakSettings),
    subscribeUserPreferences(uid, callbacks.onPreferences),
    subscribeRankingStats(uid, callbacks.onRankingStats),
    subscribeAchievements(uid, callbacks.onAchievements),
  ];

  return () => {
    unsubs.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // Ignore unsubscribe errors
      }
    });
  };
}
