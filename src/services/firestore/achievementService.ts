import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  Unsubscribe,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../../firebase';
import { RankTier } from '../../utils/ranking';
import { BadgeAnimationStyleId } from '../../constants';
import { getUserDocId, normalizeDateStr, runTrackedWrite, sanitizeDocId, timestampToIso } from './common';

export interface CloudAchievement {
  achievementId: string;
  uid: string;
  achievementType: string;
  title: string;
  description: string;
  unlocked: boolean;
  unlockedAt: string;
  unlockedDate: string;
  animationType: string;
  createdAt: string;
  updatedAt: string;
}

function mapDocToAchievement(data: Record<string, any>): CloudAchievement {
  return {
    achievementId: String(data.achievementId || ''),
    uid: String(data.uid || ''),
    achievementType: String(data.achievementType || 'rank_badge'),
    title: String(data.title || ''),
    description: String(data.description || ''),
    unlocked: Boolean(data.unlocked),
    unlockedAt: timestampToIso(data.unlockedAt),
    unlockedDate: String(data.unlockedDate || ''),
    animationType: String(data.animationType || 'cinematic_particle_reveal'),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export async function fetchAchievements(uid: string): Promise<CloudAchievement[]> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/achievements`;
  try {
    const q = query(collection(db, 'users', userDocId, 'achievements'), where('uid', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToAchievement(d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeAchievements(
  uid: string,
  onData: (achievements: CloudAchievement[]) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/achievements`;
  const q = query(collection(db, 'users', userDocId, 'achievements'), where('uid', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapDocToAchievement(d.data())));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveRankAchievementInFirestore(
  uid: string,
  tier: RankTier,
  unlockedDate: string,
  animationType: BadgeAnimationStyleId | string,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  const achievementId = sanitizeDocId(`rank_${tier.id}`, 'ach');
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/achievements/${achievementId}`;
  const ref = doc(db, 'users', userDocId, 'achievements', achievementId);
  const cleanDate = normalizeDateStr(unlockedDate);

  await runTrackedWrite(
    `achievement:${achievementId}`,
    `Unlock ${tier.name} badge`,
    OperationType.CREATE,
    path,
    async () => {
      try {
        const cached = await getDocFromCache(ref);
        if (cached.exists() && cached.data()?.unlocked === true) {
          return;
        }
      } catch {
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          try {
            const existing = await getDoc(ref);
            if (existing.exists() && existing.data()?.unlocked === true) {
              return;
            }
          } catch {
            // Proceed to setDoc
          }
        }
      }
      await setDoc(ref, {
        achievementId,
        uid,
        achievementType: 'rank_badge',
        title: `${tier.name} Rank`.slice(0, 100),
        description: (tier.motivation || `Unlocked ${tier.name} rank`).slice(0, 300),
        unlocked: true,
        unlockedAt: serverTimestamp(),
        unlockedDate: cleanDate,
        animationType: String(animationType || 'cinematic_particle_reveal').slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    },
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'achievement_save',
        payload: {
          tier: { id: tier.id, name: tier.name, motivation: tier.motivation },
          unlockedDate: cleanDate,
          animationType,
        },
      },
    }
  );
}
