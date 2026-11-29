import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  db,
  ensureUserDocument,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { getUserDocId } from '../services/firestore/common';
import { AchievementRecord, MilestoneDefinition } from '../types';
import { ActivityDashboardMetrics, logUserActivity } from './activityAnalytics';
import { RANK_TIERS, RankTier } from './ranking';

export const MILESTONE_DEFINITIONS: MilestoneDefinition[] = [
  {
    id: 'milestone_first_habit',
    titleKey: 'achievements.m_first_habit_title',
    descKey: 'achievements.m_first_habit_desc',
    icon: 'check',
    accentColor: '#10B981',
    glowRgba: 'rgba(16, 185, 129, 0.36)',
    targetCount: 1,
  },
  {
    id: 'milestone_streak_7',
    titleKey: 'achievements.m_streak_7_title',
    descKey: 'achievements.m_streak_7_desc',
    icon: 'flame',
    accentColor: '#F59E0B',
    glowRgba: 'rgba(245, 158, 11, 0.36)',
    targetCount: 7,
  },
  {
    id: 'milestone_streak_30',
    titleKey: 'achievements.m_streak_30_title',
    descKey: 'achievements.m_streak_30_desc',
    icon: 'zap',
    accentColor: '#38BDF8',
    glowRgba: 'rgba(56, 189, 248, 0.36)',
    targetCount: 30,
  },
  {
    id: 'milestone_habits_100',
    titleKey: 'achievements.m_habits_100_title',
    descKey: 'achievements.m_habits_100_desc',
    icon: 'award',
    accentColor: '#8B5CF6',
    glowRgba: 'rgba(139, 92, 246, 0.36)',
    targetCount: 100,
  },
  {
    id: 'milestone_first_workout',
    titleKey: 'achievements.m_first_workout_title',
    descKey: 'achievements.m_first_workout_desc',
    icon: 'dumbbell',
    accentColor: '#EC4899',
    glowRgba: 'rgba(236, 72, 153, 0.36)',
    targetCount: 1,
  },
  {
    id: 'milestone_workouts_50',
    titleKey: 'achievements.m_workouts_50_title',
    descKey: 'achievements.m_workouts_50_desc',
    icon: 'trophy',
    accentColor: '#6366F1',
    glowRgba: 'rgba(99, 102, 241, 0.36)',
    targetCount: 50,
  },
  {
    id: 'milestone_all_starred_daily',
    titleKey: 'achievements.m_all_starred_title',
    descKey: 'achievements.m_all_starred_desc',
    icon: 'star',
    accentColor: '#FBBF24',
    glowRgba: 'rgba(251, 191, 36, 0.38)',
    targetCount: 1,
  },
  {
    id: 'milestone_consistency_100',
    titleKey: 'achievements.m_consistency_100_title',
    descKey: 'achievements.m_consistency_100_desc',
    icon: 'sparkles',
    accentColor: '#2DD4BF',
    glowRgba: 'rgba(45, 212, 191, 0.38)',
    targetCount: 100,
  },
];

export const MILESTONE_ENGLISH_META: Record<string, { title: string; description: string }> = {
  milestone_first_habit: {
    title: 'First Habit Completed',
    description: 'Complete your first daily habit.',
  },
  milestone_streak_7: {
    title: '7-Day Streak',
    description: 'Maintain a 7-day habit consistency streak.',
  },
  milestone_streak_30: {
    title: '30-Day Streak',
    description: 'Maintain a 30-day habit consistency streak.',
  },
  milestone_habits_100: {
    title: '100 Habits Completed',
    description: 'Complete 100 total daily habit check-ins.',
  },
  milestone_first_workout: {
    title: 'First Workout Completed',
    description: 'Log and complete your first workout session.',
  },
  milestone_workouts_50: {
    title: '50 Workout Sessions',
    description: 'Complete 50 logged workout sessions.',
  },
  milestone_all_starred_daily: {
    title: 'All Daily Starred Tasks Completed',
    description: 'Complete every starred priority habit in a single day.',
  },
  milestone_consistency_100: {
    title: '100-Day Consistency',
    description: 'Reach a 100-day habit consistency streak.',
  },
};

const ACHIEVEMENTS_CACHE_KEY = (uid: string) => `taskmaster_achievements_${uid}`;
const CELEBRATED_KEY = (uid: string) => `taskmaster_celebrated_achievements_${uid}`;

function readAchievementsCache(uid: string): Record<string, AchievementRecord> {
  try {
    const raw = localStorage.getItem(ACHIEVEMENTS_CACHE_KEY(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAchievementsCache(uid: string, map: Record<string, AchievementRecord>): void {
  try {
    localStorage.setItem(ACHIEVEMENTS_CACHE_KEY(uid), JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCelebratedAchievementIds(uid: string): Set<string> {
  try {
    const raw = localStorage.getItem(CELEBRATED_KEY(uid));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

export function markAchievementsCelebrated(uid: string, ids: string[]): void {
  if (ids.length === 0) return;
  const current = getCelebratedAchievementIds(uid);
  ids.forEach((id) => current.add(id));
  try {
    localStorage.setItem(CELEBRATED_KEY(uid), JSON.stringify(Array.from(current)));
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

export function evaluateMilestoneProgress(
  metrics: ActivityDashboardMetrics
): Record<string, { unlocked: boolean; current: number; target: number }> {
  const bestStreak = Math.max(metrics.currentStreak, metrics.longestStreak);
  return {
    milestone_first_habit: {
      unlocked: metrics.totalCompletedHabits >= 1,
      current: Math.min(1, metrics.totalCompletedHabits),
      target: 1,
    },
    milestone_streak_7: {
      unlocked: bestStreak >= 7,
      current: Math.min(7, bestStreak),
      target: 7,
    },
    milestone_streak_30: {
      unlocked: bestStreak >= 30,
      current: Math.min(30, bestStreak),
      target: 30,
    },
    milestone_habits_100: {
      unlocked: metrics.totalCompletedHabits >= 100,
      current: Math.min(100, metrics.totalCompletedHabits),
      target: 100,
    },
    milestone_first_workout: {
      unlocked: metrics.totalWorkoutSessions >= 1,
      current: Math.min(1, metrics.totalWorkoutSessions),
      target: 1,
    },
    milestone_workouts_50: {
      unlocked: metrics.totalWorkoutSessions >= 50,
      current: Math.min(50, metrics.totalWorkoutSessions),
      target: 50,
    },
    milestone_all_starred_daily: {
      unlocked: metrics.hasAnyAllStarredDay,
      current: metrics.hasAnyAllStarredDay ? 1 : 0,
      target: 1,
    },
    milestone_consistency_100: {
      unlocked: bestStreak >= 100,
      current: Math.min(100, bestStreak),
      target: 100,
    },
  };
}

export function milestoneToRankTier(def: MilestoneDefinition, title: string, motivation: string): RankTier {
  return {
    id: def.id,
    name: title,
    emoji: '🏆',
    minDays: def.targetCount,
    maxDays: null,
    rangeLabel: `${def.targetCount}`,
    badgeUnlockDay: def.targetCount,
    motivation,
    badgeImage: RANK_TIERS[2].badgeImage,
    accentColor: def.accentColor,
    glowRgba: def.glowRgba,
  };
}

export async function fetchUserAchievements(uid: string): Promise<{
  records: Record<string, AchievementRecord>;
  fromCache: boolean;
}> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/achievements`;
  try {
    const q = query(collection(db, 'users', userDocId, 'achievements'), where('uid', '==', uid));
    const snap = await getDocs(q);
    const map: Record<string, AchievementRecord> = {};
    snap.docs.forEach((d) => {
      const data = d.data();
      const id = String(data.id || d.id);
      map[id] = {
        id,
        uid: String(data.uid || uid),
        achievementType: data.achievementType === 'rank' ? 'rank' : 'milestone',
        title: String(data.title || ''),
        description: String(data.description || ''),
        unlocked: Boolean(data.unlocked),
        unlockedAt: data.unlockedAt ? toIso(data.unlockedAt) : null,
        createdAt: toIso(data.createdAt),
      };
    });
    const merged = { ...readAchievementsCache(uid), ...map };
    writeAchievementsCache(uid, merged);
    return { records: merged, fromCache: false };
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      // Fallback gracefully when offline or Firestore not enabled yet
    }
    return { records: readAchievementsCache(uid), fromCache: true };
  }
}

export async function syncUnlockedAchievements(params: {
  uid: string;
  metrics: ActivityDashboardMetrics;
  userMeta?: {
    username?: string | null;
    displayName?: string | null;
    email?: string | null;
    authProvider?: 'password' | 'google' | 'both';
  };
}): Promise<{
  records: Record<string, AchievementRecord>;
  newlyUnlockedIds: string[];
}> {
  const { uid, metrics, userMeta } = params;
  const cached = readAchievementsCache(uid);
  const progressMap = evaluateMilestoneProgress(metrics);
  const newlyUnlockedIds: string[] = [];

  const desiredUnlocked: Array<{
    id: string;
    achievementType: 'milestone' | 'rank';
    title: string;
    description: string;
    unlockedAtHint?: string;
  }> = [];

  for (const def of MILESTONE_DEFINITIONS) {
    if (progressMap[def.id]?.unlocked) {
      const meta = MILESTONE_ENGLISH_META[def.id];
      desiredUnlocked.push({
        id: def.id,
        achievementType: 'milestone',
        title: meta.title,
        description: meta.description,
      });
    }
  }

  for (const tier of RANK_TIERS) {
    const unlockedDate = metrics.ranking.unlockedBadges[tier.id];
    if (unlockedDate) {
      desiredUnlocked.push({
        id: `rank_${tier.id}`,
        achievementType: 'rank',
        title: `${tier.name} Rank`,
        description: tier.motivation,
        unlockedAtHint: unlockedDate,
      });
    }
  }

  const nowIso = new Date().toISOString();
  const nextCache: Record<string, AchievementRecord> = { ...cached };

  for (const item of desiredUnlocked) {
    if (nextCache[item.id]?.unlocked) continue;
    newlyUnlockedIds.push(item.id);
    nextCache[item.id] = {
      id: item.id,
      uid,
      achievementType: item.achievementType,
      title: item.title,
      description: item.description,
      unlocked: true,
      unlockedAt: item.unlockedAtHint ? `${item.unlockedAtHint}T00:00:00.000Z` : nowIso,
      createdAt: nowIso,
    };
  }

  if (newlyUnlockedIds.length > 0) {
    writeAchievementsCache(uid, nextCache);

    // Persist to Firestore using transactions to prevent duplicates
    try {
      await ensureUserDocument({
        uid,
        username: userMeta?.username,
        displayName: userMeta?.displayName,
        email: userMeta?.email,
        authProvider: userMeta?.authProvider,
      });

      const userDocId = getUserDocId(uid);
      for (const id of newlyUnlockedIds) {
        const entry = nextCache[id];
        const achRef = doc(db, 'users', userDocId, 'achievements', id);
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(achRef);
          if (!snap.exists()) {
            tx.set(achRef, {
              id,
              uid,
              achievementType: entry.achievementType,
              title: entry.title,
              description: entry.description,
              unlocked: true,
              unlockedAt: serverTimestamp(),
              createdAt: serverTimestamp(),
            });
          } else if (!snap.data()?.unlocked) {
            tx.update(achRef, {
              unlocked: true,
              unlockedAt: serverTimestamp(),
              title: entry.title,
              description: entry.description,
            });
          }
        });

        void logUserActivity({
          uid,
          activityType: 'achievement_unlocked',
          description: `Unlocked achievement: ${entry.title}`,
          metadata: { achievementId: id, achievementType: entry.achievementType },
          userMeta,
        });
      }
    } catch (error) {
      try {
        const userDocId = getUserDocId(uid);
        handleFirestoreError(error, OperationType.WRITE, `users/${userDocId}/achievements`);
      } catch {
        // Swallowed intentionally so local state & offline mode remain smooth
      }
    }
  }

  return { records: nextCache, newlyUnlockedIds };
}

export function getCachedAchievements(uid: string): Record<string, AchievementRecord> {
  return readAchievementsCache(uid);
}
