import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { RANK_TIERS } from '../utils/ranking';
import { saveRankAchievementInFirestore } from './firestore/achievementService';
import { logUserActivity } from './firestore/activityLogService';
import {
  saveBodyMeasurementEntryInFirestore,
  updateSingleBodyMeasurementInFirestore,
} from './firestore/bodyMeasurementService';
import { setHabitCompletionInFirestore } from './firestore/habitCompletionService';
import {
  archiveHabitInFirestore,
  createHabitInFirestore,
  updateHabitTitleInFirestore,
} from './firestore/habitService';
import { saveRankingStatsToFirestore } from './firestore/rankingService';
import {
  createReminderInFirestore,
  deleteReminderInFirestore,
  snoozeReminderInFirestore,
  toggleReminderCompletionInFirestore,
  updateReminderDetailsInFirestore,
} from './firestore/reminderService';
import {
  saveBreakDaySettingsToFirestore,
  saveUserPreferencesToFirestore,
} from './firestore/settingsService';
import {
  updateUserLoginTimestampInFirestore,
  updateUserProfileInFirestore,
} from './firestore/userService';
import {
  clearWorkoutDateInFirestore,
  createWorkoutEntryInFirestore,
  deleteWorkoutEntryInFirestore,
  toggleWorkoutEntryCompletedInFirestore,
  updateWorkoutEntryParamsInFirestore,
} from './firestore/workoutService';
import { getUserDocId } from './firestore/common';
import { QueuedOfflineMutation, registerOfflineMutationExecutor } from './offlineStore';

let initialized = false;

export function ensureOfflineMutationExecutorRegistered(): void {
  if (initialized) return;
  initialized = true;

  registerOfflineMutationExecutor(async (op: QueuedOfflineMutation) => {
    const { uid, kind, payload } = op;
    switch (kind) {
      case 'user_login_timestamp':
        await updateUserLoginTimestampInFirestore(uid, { skipOfflineQueue: true });
        return;

      case 'user_profile_update':
        await updateUserProfileInFirestore(uid, payload.updates || {}, { skipOfflineQueue: true });
        return;

      case 'habit_create':
        await createHabitInFirestore(uid, payload.habit, {
          skipOfflineQueue: true,
          isReplay: true,
        });
        return;

      case 'habit_update_title':
        await updateHabitTitleInFirestore(uid, payload.habitId, payload.title, {
          skipOfflineQueue: true,
        });
        return;

      case 'habit_archive':
        await archiveHabitInFirestore(uid, payload.habitId, { skipOfflineQueue: true });
        return;

      case 'habit_completion':
        await setHabitCompletionInFirestore(
          uid,
          payload.habitId,
          payload.dateStr,
          Boolean(payload.completed),
          { skipOfflineQueue: true }
        );
        return;

      case 'ranking_stats': {
        const tierObj = payload.summary?.currentRank?.id
          ? RANK_TIERS.find((t) => t.id === payload.summary.currentRank.id) || null
          : null;
        await saveRankingStatsToFirestore(
          uid,
          {
            currentStreak: payload.summary?.currentStreak ?? 0,
            longestStreak: payload.summary?.longestStreak ?? 0,
            rankPoints: payload.summary?.rankPoints ?? 0,
            currentRank: tierObj,
            nextRank: null,
            targetDays: 0,
            progressPercent: 0,
            isElite: false,
            eliteAchieved: Boolean(payload.extra?.eliteAchievedDate),
            unlockedBadges: payload.summary?.unlockedBadges || {},
            unlockedBadgeCount: Object.keys(payload.summary?.unlockedBadges || {}).length,
            todayCompletedCount: 0,
            todayTotalCount: 0,
            todayAllCompleted: false,
          },
          payload.extra,
          { skipOfflineQueue: true }
        );
        return;
      }

      case 'achievement_save': {
        const tier =
          RANK_TIERS.find((t) => t.id === payload.tier?.id) ||
          ({
            id: String(payload.tier?.id || 'badge'),
            name: String(payload.tier?.name || 'Badge'),
            motivation: String(payload.tier?.motivation || ''),
            emoji: '🏅',
            streakRequired: 1,
            badgeUnlockDay: 1,
            color: '#3B82F6',
            glow: '#3B82F6',
            gradient: '',
            quote: '',
          } as any);
        await saveRankAchievementInFirestore(
          uid,
          tier,
          payload.unlockedDate,
          payload.animationType,
          { skipOfflineQueue: true }
        );
        return;
      }

      case 'reminder_create':
        await createReminderInFirestore(uid, payload.reminder, {
          skipOfflineQueue: true,
          isReplay: true,
        });
        return;

      case 'reminder_update':
        await updateReminderDetailsInFirestore(uid, payload.reminderId, payload.updates, {
          skipOfflineQueue: true,
        });
        return;

      case 'reminder_toggle':
        await toggleReminderCompletionInFirestore(
          uid,
          payload.reminderId,
          Boolean(payload.completed),
          payload.notified,
          { skipOfflineQueue: true }
        );
        return;

      case 'reminder_snooze':
        await snoozeReminderInFirestore(
          uid,
          payload.reminderId,
          payload.date,
          payload.time,
          payload.snoozeDuration,
          payload.snoozeUntilIso,
          { skipOfflineQueue: true }
        );
        return;

      case 'reminder_delete':
        await deleteReminderInFirestore(uid, payload.reminderId, { skipOfflineQueue: true });
        return;

      case 'workout_create':
        await createWorkoutEntryInFirestore(uid, payload.entry, {
          skipOfflineQueue: true,
          isReplay: true,
        });
        return;

      case 'workout_update':
        await updateWorkoutEntryParamsInFirestore(uid, payload.workoutId, payload.updates, {
          skipOfflineQueue: true,
        });
        return;

      case 'workout_toggle':
        await toggleWorkoutEntryCompletedInFirestore(
          uid,
          payload.workoutId,
          Boolean(payload.completed),
          { skipOfflineQueue: true }
        );
        return;

      case 'workout_delete':
        await deleteWorkoutEntryInFirestore(uid, payload.workoutId, { skipOfflineQueue: true });
        return;

      case 'workout_clear_day':
        await clearWorkoutDateInFirestore(uid, payload.workoutIds || [], {
          skipOfflineQueue: true,
        });
        return;

      case 'body_measurement_save':
        await saveBodyMeasurementEntryInFirestore(uid, payload.entry, {
          skipOfflineQueue: true,
        });
        return;

      case 'body_measurement_update_single':
        await updateSingleBodyMeasurementInFirestore(
          uid,
          payload.date,
          payload.bodyPart,
          payload.size,
          payload.unit,
          payload.previousSize,
          { skipOfflineQueue: true }
        );
        return;

      case 'settings_break_days':
        await saveBreakDaySettingsToFirestore(uid, payload.settings, {
          skipOfflineQueue: true,
        });
        return;

      case 'settings_preferences':
        await saveUserPreferencesToFirestore(uid, payload.prefs, payload.prefs, {
          skipOfflineQueue: true,
        });
        return;

      case 'activity_log': {
        const userDocId = getUserDocId(uid);
        const ref = doc(db, 'users', userDocId, 'activityLogs', payload.activityId);
        try {
          const snap = await getDoc(ref);
          if (snap.exists()) return;
        } catch {
          // Continue with replay
        }
        await logUserActivity(
          uid,
          payload.activityType,
          payload.description,
          payload.relatedItemId,
          payload.metadata,
          { skipOfflineQueue: true, existingActivityId: payload.activityId, isReplay: true }
        );
        return;
      }

      default: {
        // Fallback safety
        const _exhaustive: never = kind;
        void _exhaustive;
        void serverTimestamp;
        void setDoc;
      }
    }
  });
}
