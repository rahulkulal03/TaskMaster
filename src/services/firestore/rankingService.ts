import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../../firebase';
import { PersistedRankingStats, RankingSummary } from '../../utils/ranking';
import { getUserDocId, runTrackedWrite } from './common';

export interface CloudRankingStats extends PersistedRankingStats {
  currentStreak: number;
  rankPoints: number;
  currentRank: string;
  totalCompletedDays: number;
  lastCompletedDate: string;
}

export async function fetchRankingStats(uid: string): Promise<CloudRankingStats | null> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/ranking/stats`;
  try {
    const snap = await getDoc(doc(db, 'users', userDocId, 'ranking', 'stats'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      currentStreak: typeof data.currentStreak === 'number' ? data.currentStreak : 0,
      longestStreak: typeof data.longestStreak === 'number' ? data.longestStreak : 0,
      rankPoints: typeof data.rankPoints === 'number' ? data.rankPoints : 0,
      currentRank: typeof data.currentRank === 'string' ? data.currentRank : '',
      totalCompletedDays:
        typeof data.totalCompletedDays === 'number' ? data.totalCompletedDays : 0,
      lastCompletedDate:
        typeof data.lastCompletedDate === 'string' ? data.lastCompletedDate : '',
      unlockedBadges:
        data.unlockedBadges && typeof data.unlockedBadges === 'object'
          ? data.unlockedBadges
          : {},
      eliteAchievedDate:
        typeof data.eliteAchievedDate === 'string' && data.eliteAchievedDate
          ? data.eliteAchievedDate
          : undefined,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeRankingStats(
  uid: string,
  onData: (stats: CloudRankingStats | null) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/ranking/stats`;
  return onSnapshot(
    doc(db, 'users', userDocId, 'ranking', 'stats'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      onData({
        currentStreak: typeof data.currentStreak === 'number' ? data.currentStreak : 0,
        longestStreak: typeof data.longestStreak === 'number' ? data.longestStreak : 0,
        rankPoints: typeof data.rankPoints === 'number' ? data.rankPoints : 0,
        currentRank: typeof data.currentRank === 'string' ? data.currentRank : '',
        totalCompletedDays:
          typeof data.totalCompletedDays === 'number' ? data.totalCompletedDays : 0,
        lastCompletedDate:
          typeof data.lastCompletedDate === 'string' ? data.lastCompletedDate : '',
        unlockedBadges:
          data.unlockedBadges && typeof data.unlockedBadges === 'object'
            ? data.unlockedBadges
            : {},
        eliteAchievedDate:
          typeof data.eliteAchievedDate === 'string' && data.eliteAchievedDate
            ? data.eliteAchievedDate
            : undefined,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveRankingStatsToFirestore(
  uid: string,
  summary: RankingSummary,
  extra: {
    totalCompletedDays: number;
    lastCompletedDate: string;
    eliteAchievedDate?: string;
    existingUnlockedBadges?: Record<string, string>;
    existingLongestStreak?: number;
  },
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/ranking/stats`;
  const ref = doc(db, 'users', userDocId, 'ranking', 'stats');

  const mergedBadges: Record<string, string> = {
    ...(extra.existingUnlockedBadges || {}),
    ...(summary.unlockedBadges || {}),
  };

  const payload: Record<string, any> = {
    uid,
    currentStreak: Math.max(0, Math.floor(summary.currentStreak)),
    longestStreak: Math.max(
      0,
      Math.floor(Math.max(extra.existingLongestStreak || 0, summary.longestStreak))
    ),
    rankPoints: Math.max(0, Math.floor(summary.rankPoints)),
    currentRank: (summary.currentRank?.id || '').slice(0, 40),
    totalCompletedDays: Math.max(0, Math.floor(extra.totalCompletedDays)),
    lastCompletedDate: String(extra.lastCompletedDate || '').slice(0, 10),
    unlockedBadges: mergedBadges,
    updatedAt: serverTimestamp(),
  };

  if (extra.eliteAchievedDate) {
    payload.eliteAchievedDate = extra.eliteAchievedDate.slice(0, 10);
  }

  await runTrackedWrite(
    `ranking-stats:${uid}`,
    'Save ranking stats',
    OperationType.WRITE,
    path,
    () => setDoc(ref, payload, { merge: true }),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'ranking_stats',
        payload: {
          summary: {
            currentStreak: summary.currentStreak,
            longestStreak: summary.longestStreak,
            rankPoints: summary.rankPoints,
            currentRank: summary.currentRank ? { id: summary.currentRank.id } : null,
            unlockedBadges: summary.unlockedBadges,
          },
          extra,
        },
      },
    }
  );
}
