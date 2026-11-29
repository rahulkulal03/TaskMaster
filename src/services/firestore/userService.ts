import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromCache,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  onSnapshot,
  Unsubscribe,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../../firebase';
import { formatPersonName } from '../../utils/name';
import {
  loadOfflineSnapshot,
  loadStoredUserDocId,
  saveStoredUserDocId,
} from '../offlineStore';
import {
  buildUserDocId,
  compressAvatarDataUrl,
  getUserDocId,
  runTrackedWrite,
  setUserDocId,
  timestampToIso,
} from './common';

export { buildUserDocId };

export interface CloudUserProfile {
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
  authProvider: 'google' | 'password' | 'both';
  isProfileCreated?: boolean;
  onboardingCompleted?: boolean;
  accountCreatedAt: string;
  lastLoginAt: string;
  updatedAt: string;
}

export function normalizeUsernameCandidate(
  raw?: string | null,
  email?: string | null,
  uid?: string
): string {
  const source = raw || email?.split('@')[0] || 'user';
  let cleaned = source
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  if (cleaned.length < 3) {
    const suffix = uid ? uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 4) : 'tm';
    cleaned = `${cleaned || 'user'}_${suffix || 'tm'}`.slice(0, 24);
  }
  return cleaned;
}

export async function isUsernameAvailableInFirestore(
  rawUsername: string
): Promise<{ available: boolean; reason?: string }> {
  const trimmed = rawUsername.trim().replace(/^@+/, '');
  if (!trimmed) {
    return { available: false, reason: 'Username is required' };
  }
  if (trimmed.length < 3) {
    return { available: false, reason: 'At least 3 characters required' };
  }
  if (trimmed.length > 24) {
    return { available: false, reason: 'Max 24 characters allowed' };
  }
  if (!/^[a-zA-Z0-9_]+$/.test(trimmed)) {
    return { available: false, reason: 'Letters, numbers & underscores only' };
  }

  return { available: true };
}

function mapDocToUserProfile(
  uid: string,
  data: Record<string, any>
): CloudUserProfile {
  return {
    uid,
    username: typeof data.username === 'string' ? data.username : 'user',
    displayName: typeof data.displayName === 'string' ? data.displayName : 'User',
    firstName: typeof data.firstName === 'string' ? data.firstName : undefined,
    lastName: typeof data.lastName === 'string' ? data.lastName : undefined,
    email: typeof data.email === 'string' ? data.email : '',
    dob: typeof data.dateOfBirth === 'string' && data.dateOfBirth ? data.dateOfBirth : undefined,
    gender: typeof data.gender === 'string' && data.gender ? data.gender : undefined,
    height: typeof data.height === 'string' && data.height ? data.height : undefined,
    heightUnit: data.heightUnit === 'ft' || data.heightUnit === 'cm' ? data.heightUnit : 'cm',
    weight: typeof data.weight === 'string' && data.weight ? data.weight : undefined,
    weightUnit: data.weightUnit === 'lbs' || data.weightUnit === 'kg' ? data.weightUnit : 'kg',
    avatarUrl: typeof data.profilePhotoUrl === 'string' && data.profilePhotoUrl ? data.profilePhotoUrl : undefined,
    authProvider:
      data.authProvider === 'google' || data.authProvider === 'both'
        ? data.authProvider
        : 'password',
    isProfileCreated: Boolean(data.isProfileCreated),
    onboardingCompleted: Boolean(data.onboardingCompleted),
    accountCreatedAt: timestampToIso(data.accountCreatedAt),
    lastLoginAt: timestampToIso(data.lastLoginAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code || '';
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error || '').toLowerCase();
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

export async function createRegisteredUserDocument(
  fbUser: FirebaseUser,
  rawUsername: string
): Promise<{ userDocId: string; profile: CloudUserProfile; created: boolean }> {
  const uid = fbUser.uid;
  const username = normalizeUsernameCandidate(rawUsername, fbUser.email, uid);
  const userDocId = buildUserDocId(username, uid);
  const path = `users/${userDocId}`;
  const userRef = doc(db, 'users', userDocId);

  setUserDocId(uid, userDocId);
  await saveStoredUserDocId(uid, userDocId);

  const displayName =
    formatPersonName(username).slice(0, 80) || username;
  const email = (fbUser.email || `${uid}@taskmaster.local`).trim().toLowerCase().slice(0, 160);

  const profilePayload: Record<string, any> = {
    uid,
    username,
    displayName,
    email,
    authProvider: 'password',
    accountCreatedAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    isProfileCreated: false,
    onboardingCompleted: false,
  };

  try {
    const existingSnap = await getDoc(userRef);
    if (existingSnap.exists()) {
      return {
        userDocId,
        profile: mapDocToUserProfile(uid, existingSnap.data()),
        created: false,
      };
    }

    await setDoc(userRef, profilePayload);
    return {
      userDocId,
      profile: mapDocToUserProfile(uid, profilePayload),
      created: true,
    };
  } catch (error) {
    if (!fbUser.emailVerified && isPermissionDeniedError(error)) {
      // If deployed rules in Firebase Console still require email_verified before initial creation,
      // allow registration + verification email to proceed and let ensureUserProfile complete on first verified login.
      console.warn(
        `Deferring Firestore profile creation for ${path} until email verification is completed.`
      );
      return {
        userDocId,
        profile: mapDocToUserProfile(uid, profilePayload),
        created: false,
      };
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchUserProfile(uid: string): Promise<CloudUserProfile | null> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}`;
  try {
    const snap = await getDoc(doc(db, 'users', userDocId));
    if (!snap.exists()) return null;
    return mapDocToUserProfile(uid, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserLoginTimestampInFirestore(
  uid: string,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  if (!uid) return;
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}`;
  const userRef = doc(db, 'users', userDocId);
  await runTrackedWrite(
    `user-login:${uid}`,
    'Update last login timestamp',
    OperationType.UPDATE,
    path,
    () =>
      updateDoc(userRef, {
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'user_login_timestamp',
        payload: {},
      },
    }
  );
}

function buildMigratedProfilePayload(
  uid: string,
  username: string,
  sourceData: Record<string, any>,
  fbUser?: FirebaseUser | null
): Record<string, any> {
  const displayName =
    (typeof sourceData.displayName === 'string' && sourceData.displayName.trim()
      ? sourceData.displayName.trim()
      : formatPersonName(fbUser?.displayName || username)) || username;
  const email = (
    (typeof sourceData.email === 'string' && sourceData.email.trim()) ||
    fbUser?.email ||
    `${uid}@taskmaster.local`
  )
    .trim()
    .slice(0, 160);

  const payload: Record<string, any> = {
    uid,
    username,
    displayName: displayName.slice(0, 80),
    email,
    authProvider:
      sourceData.authProvider === 'google' || sourceData.authProvider === 'both'
        ? sourceData.authProvider
        : 'password',
    isProfileCreated: Boolean(sourceData.isProfileCreated),
    onboardingCompleted: Boolean(sourceData.onboardingCompleted),
    accountCreatedAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (typeof sourceData.firstName === 'string' && sourceData.firstName) {
    payload.firstName = sourceData.firstName.slice(0, 60);
  }
  if (typeof sourceData.lastName === 'string' && sourceData.lastName) {
    payload.lastName = sourceData.lastName.slice(0, 60);
  }
  if (typeof sourceData.dateOfBirth === 'string' && sourceData.dateOfBirth) {
    payload.dateOfBirth = sourceData.dateOfBirth.slice(0, 20);
  }
  if (typeof sourceData.gender === 'string' && sourceData.gender) {
    payload.gender = sourceData.gender.slice(0, 30);
  }
  if (typeof sourceData.height === 'string' && sourceData.height) {
    payload.height = sourceData.height.slice(0, 20);
  }
  if (sourceData.heightUnit === 'cm' || sourceData.heightUnit === 'ft') {
    payload.heightUnit = sourceData.heightUnit;
  }
  if (typeof sourceData.weight === 'string' && sourceData.weight) {
    payload.weight = sourceData.weight.slice(0, 20);
  }
  if (sourceData.weightUnit === 'kg' || sourceData.weightUnit === 'lbs') {
    payload.weightUnit = sourceData.weightUnit;
  }
  if (
    typeof sourceData.profilePhotoUrl === 'string' &&
    sourceData.profilePhotoUrl.length > 0 &&
    sourceData.profilePhotoUrl.length <= 260000
  ) {
    payload.profilePhotoUrl = sourceData.profilePhotoUrl;
  }

  return payload;
}

const MIGRATABLE_SUBCOLLECTIONS = [
  'habits',
  'habitCompletions',
  'ranking',
  'reminders',
  'workouts',
  'bodyMeasurements',
  'settings',
  'achievements',
  'activityLogs',
] as const;

function sanitizeMigratedSubdoc(
  subcollection: (typeof MIGRATABLE_SUBCOLLECTIONS)[number],
  docId: string,
  uid: string,
  raw: Record<string, any>
): Record<string, any> | null {
  switch (subcollection) {
    case 'habits':
      return {
        habitId: docId,
        uid,
        title: (String(raw.title || 'Habit').trim() || 'Habit').slice(0, 200),
        description: String(raw.description || '').slice(0, 500),
        starred: Boolean(raw.starred),
        order: typeof raw.order === 'number' && raw.order >= 0 ? raw.order : 0,
        archived: Boolean(raw.archived),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

    case 'habitCompletions':
      if (typeof raw.completionDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.completionDate)) {
        return null;
      }
      return {
        completionId: docId,
        uid,
        habitId: String(raw.habitId || 'hab').slice(0, 128),
        completionDate: raw.completionDate,
        completed: Boolean(raw.completed),
        completedAt: raw.completed ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      };

    case 'ranking':
      if (docId !== 'stats') return null;
      return {
        uid,
        currentStreak: Math.max(0, Math.floor(Number(raw.currentStreak) || 0)),
        longestStreak: Math.max(0, Math.floor(Number(raw.longestStreak) || 0)),
        rankPoints: Math.max(0, Math.floor(Number(raw.rankPoints) || 0)),
        currentRank: String(raw.currentRank || '').slice(0, 40),
        totalCompletedDays: Math.max(0, Math.floor(Number(raw.totalCompletedDays) || 0)),
        lastCompletedDate: String(raw.lastCompletedDate || '').slice(0, 10),
        unlockedBadges:
          raw.unlockedBadges && typeof raw.unlockedBadges === 'object' ? raw.unlockedBadges : {},
        ...(typeof raw.eliteAchievedDate === 'string' && raw.eliteAchievedDate
          ? { eliteAchievedDate: raw.eliteAchievedDate.slice(0, 10) }
          : {}),
        updatedAt: serverTimestamp(),
      };

    case 'reminders':
      if (typeof raw.date !== 'string' || typeof raw.time !== 'string') return null;
      return {
        reminderId: docId,
        uid,
        title: (String(raw.title || 'Reminder').trim() || 'Reminder').slice(0, 300),
        description: String(raw.description || '').slice(0, 500),
        date: raw.date.slice(0, 10),
        time: raw.time.slice(0, 5),
        completed: Boolean(raw.completed),
        notified: Boolean(raw.notified),
        alarmTone: String(raw.alarmTone || 'alarm_1').slice(0, 64),
        snoozeDuration: Math.min(120, Math.max(0, Math.floor(Number(raw.snoozeDuration) || 10))),
        snoozeUntil: typeof raw.snoozeUntil === 'string' ? raw.snoozeUntil.slice(0, 40) : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

    case 'workouts':
      if (typeof raw.date !== 'string') return null;
      return {
        workoutId: docId,
        uid,
        exerciseId: String(raw.exerciseId || docId).slice(0, 128),
        exerciseName: (String(raw.exerciseName || 'Exercise').trim() || 'Exercise').slice(0, 160),
        category: (String(raw.category || 'General').trim() || 'General').slice(0, 80),
        date: raw.date.slice(0, 10),
        sets: Math.min(100, Math.max(1, Math.floor(Number(raw.sets) || 3))),
        reps: Math.min(1000, Math.max(1, Math.floor(Number(raw.reps) || 10))),
        weight: Math.min(2000, Math.max(0, Number(raw.weight) || 0)),
        completed: Boolean(raw.completed),
        notes: String(raw.notes || '').slice(0, 500),
        ...(typeof raw.image === 'string' && raw.image.length <= 500 ? { image: raw.image } : {}),
        ...(Array.isArray(raw.targetMuscles)
          ? {
              targetMuscles: raw.targetMuscles
                .filter((m): m is string => typeof m === 'string' && m.length > 0)
                .slice(0, 20),
            }
          : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

    case 'bodyMeasurements':
      if (typeof raw.bodyPart !== 'string' || typeof raw.date !== 'string') return null;
      return {
        measurementId: docId,
        uid,
        bodyPart: raw.bodyPart.slice(0, 64),
        size: Math.min(1000, Math.max(0.1, Number(raw.size) || 1)),
        unit: raw.unit === 'cm' ? 'cm' : 'in',
        date: raw.date.slice(0, 10),
        ...(typeof raw.previousSize === 'number' && Number.isFinite(raw.previousSize)
          ? { previousSize: raw.previousSize }
          : {}),
        ...(typeof raw.notes === 'string' ? { notes: raw.notes.slice(0, 500) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

    case 'settings':
      if (docId === 'breakDays') {
        return {
          uid,
          sundayBreakEnabled: Boolean(raw.sundayBreakEnabled),
          selectedBreakDates: Array.isArray(raw.selectedBreakDates)
            ? raw.selectedBreakDates.filter((d): d is string => typeof d === 'string').slice(0, 500)
            : [],
          updatedAt: serverTimestamp(),
        };
      }
      if (docId === 'preferences') {
        return {
          uid,
          selectedTheme: String(raw.selectedTheme || 'dark').slice(0, 40),
          selectedLanguage: String(raw.selectedLanguage || 'en').slice(0, 20),
          selectedBadgeAnimation: String(raw.selectedBadgeAnimation || 'cinematic_particle_reveal').slice(0, 60),
          alarmTone: String(raw.alarmTone || 'alarm_1').slice(0, 64),
          customRingtoneName:
            typeof raw.customRingtoneName === 'string' ? raw.customRingtoneName.slice(0, 120) : null,
          onboardingCompleted: Boolean(raw.onboardingCompleted),
          updatedAt: serverTimestamp(),
        };
      }
      if (docId === 'migration') {
        return {
          uid,
          migrationVersion: Math.max(1, Math.floor(Number(raw.migrationVersion) || 1)),
          migrationCompleted: Boolean(raw.migrationCompleted),
          migrationCompletedAt: serverTimestamp(),
          migratedCollections: Array.isArray(raw.migratedCollections)
            ? raw.migratedCollections.filter((c): c is string => typeof c === 'string').slice(0, 20)
            : [],
          updatedAt: serverTimestamp(),
        };
      }
      return null;

    case 'achievements':
      return {
        achievementId: docId,
        uid,
        achievementType: String(raw.achievementType || 'rank_badge').slice(0, 40),
        title: (String(raw.title || 'Badge').trim() || 'Badge').slice(0, 100),
        description: (String(raw.description || 'Achievement unlocked').trim() || 'Achievement unlocked').slice(0, 300),
        unlocked: Boolean(raw.unlocked),
        unlockedAt: serverTimestamp(),
        unlockedDate:
          typeof raw.unlockedDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.unlockedDate)
            ? raw.unlockedDate
            : new Date().toISOString().slice(0, 10),
        animationType: String(raw.animationType || 'cinematic_particle_reveal').slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

    case 'activityLogs':
      return {
        activityId: docId,
        uid,
        activityType: String(raw.activityType || 'activity').slice(0, 60),
        description: (String(raw.description || 'Activity').trim() || 'Activity').slice(0, 300),
        relatedItemId: String(raw.relatedItemId || '').slice(0, 128),
        metadata: raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {},
        timestamp: serverTimestamp(),
      };
  }
}

export async function migrateLegacyUserDocumentIfNeeded(params: {
  uid: string;
  legacyDocs: Array<{ id: string; data: Record<string, any> }>;
  existingCanonicalDoc?: { id: string; data: Record<string, any> } | null;
  targetUsername: string;
  fbUser?: FirebaseUser | null;
}): Promise<{ userDocId: string; data: Record<string, any> }> {
  const { uid, legacyDocs, existingCanonicalDoc, targetUsername, fbUser } = params;
  const canonicalDocId = buildUserDocId(targetUsername, uid);
  const canonicalRef = doc(db, 'users', canonicalDocId);

  const primaryLegacy = legacyDocs[0];
  let resolvedCanonicalData = existingCanonicalDoc?.data || null;

  if (!resolvedCanonicalData && primaryLegacy) {
    const profilePayload = buildMigratedProfilePayload(
      uid,
      targetUsername,
      primaryLegacy.data,
      fbUser
    );
    await setDoc(canonicalRef, profilePayload);
    const createdSnap = await getDoc(canonicalRef);
    resolvedCanonicalData = createdSnap.exists() ? createdSnap.data() : profilePayload;
  }

  // Safely copy subcollections from every legacy user doc into users/{username}{uid}/...
  type BatchOp = (batch: ReturnType<typeof writeBatch>) => void;
  const pendingOps: BatchOp[] = [];

  for (const legacyDoc of legacyDocs) {
    if (legacyDoc.id === canonicalDocId) continue;

    for (const subName of MIGRATABLE_SUBCOLLECTIONS) {
      try {
        const legacySubQ = query(
          collection(db, 'users', legacyDoc.id, subName),
          where('uid', '==', uid)
        );
        const [legacySnap, canonicalSubSnap] = await Promise.all([
          getDocs(legacySubQ),
          getDocs(query(collection(db, 'users', canonicalDocId, subName), where('uid', '==', uid))),
        ]);

        const existingDestIds = new Set(canonicalSubSnap.docs.map((d) => d.id));
        for (const subDoc of legacySnap.docs) {
          if (existingDestIds.has(subDoc.id)) continue;
          const migratedData = sanitizeMigratedSubdoc(subName, subDoc.id, uid, subDoc.data());
          if (!migratedData) continue;
          const destRef = doc(db, 'users', canonicalDocId, subName, subDoc.id);
          pendingOps.push((batch) => batch.set(destRef, migratedData));
        }
      } catch {
        // Continue migrating remaining subcollections safely
      }
    }
  }

  const CHUNK_SIZE = 400;
  for (let i = 0; i < pendingOps.length; i += CHUNK_SIZE) {
    const chunk = pendingOps.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach((op) => op(batch));
    await batch.commit();
  }

  // Verify canonical parent doc exists before cleaning up legacy duplicate user docs
  const canonicalVerify = await getDoc(canonicalRef);
  if (canonicalVerify.exists()) {
    resolvedCanonicalData = canonicalVerify.data();
    for (const legacyDoc of legacyDocs) {
      if (legacyDoc.id === canonicalDocId) continue;
      try {
        await deleteDoc(doc(db, 'users', legacyDoc.id));
      } catch {
        // Ignore if console rules have not yet been refreshed to permit legacy doc cleanup
      }
    }
  }

  setUserDocId(uid, canonicalDocId);
  await saveStoredUserDocId(uid, canonicalDocId);

  return {
    userDocId: canonicalDocId,
    data: resolvedCanonicalData || primaryLegacy?.data || {},
  };
}

export async function resolveUsernameForLogin(fbUser: FirebaseUser): Promise<string | null> {
  const uid = fbUser.uid;
  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;

  const storedDocId = await loadStoredUserDocId(uid);
  const localUsername =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(`taskmaster_username_${uid}`)
      : null;

  const candidateIds = Array.from(
    new Set(
      [
        storedDocId,
        localUsername ? buildUserDocId(localUsername, uid) : null,
      ].filter((id): id is string => Boolean(id))
    )
  );

  for (const candidateId of candidateIds) {
    try {
      const ref = doc(db, 'users', candidateId);
      const snap = isOfflineNow ? await getDocFromCache(ref) : await getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        if (typeof data.username === 'string' && data.username) {
          setUserDocId(uid, snap.id);
          return data.username;
        }
      }
    } catch {
      // Try query fallback
    }
  }

  if (!isOfflineNow) {
    try {
      const q = query(collection(db, 'users'), where('uid', '==', uid), limit(10));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const docs = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
        const canonical = docs.find(
          (d) =>
            typeof d.data.username === 'string' &&
            d.id === buildUserDocId(d.data.username, uid)
        );
        const picked = canonical || docs[0];
        if (typeof picked.data.username === 'string' && picked.data.username) {
          setUserDocId(uid, buildUserDocId(picked.data.username, uid));
          return picked.data.username;
        }
      }
    } catch {
      // Ignore query errors
    }
  }

  return localUsername || null;
}

export async function ensureUserProfile(
  fbUser: FirebaseUser,
  preferredUsername?: string | null
): Promise<{ profile: CloudUserProfile; isNewUser: boolean }> {
  const uid = fbUser.uid;
  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
  const isGoogle = fbUser.providerData.some((p) => p.providerId === 'google.com');
  const pendingLocalUsername =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(`taskmaster_username_${uid}`)
      : null;

  const storedDocId = await loadStoredUserDocId(uid);
  const offlineSnap = await loadOfflineSnapshot(uid);

  const explicitUsernameSource =
    preferredUsername ||
    offlineSnap?.profile?.username ||
    pendingLocalUsername ||
    null;

  const candidate = normalizeUsernameCandidate(
    explicitUsernameSource || fbUser.displayName,
    fbUser.email,
    uid
  );

  const directCandidateIds = Array.from(
    new Set(
      [
        storedDocId,
        offlineSnap?.userDocId,
        explicitUsernameSource
          ? buildUserDocId(normalizeUsernameCandidate(explicitUsernameSource, fbUser.email, uid), uid)
          : null,
        buildUserDocId(candidate, uid),
        `${candidate}_${uid}`,
        uid,
      ].filter((id): id is string => Boolean(id))
    )
  );

  const foundDocsById = new Map<string, Record<string, any>>();

  // 1. Direct lookup on cached/stored/candidate doc IDs
  for (const candidateDocId of directCandidateIds) {
    try {
      const ref = doc(db, 'users', candidateDocId);
      const candidateSnap = isOfflineNow ? await getDocFromCache(ref) : await getDoc(ref);
      if (candidateSnap.exists()) {
        foundDocsById.set(candidateSnap.id, candidateSnap.data());
        // If we already found a canonical {username}{uid} doc, stop direct probing
        const foundData = candidateSnap.data();
        if (
          typeof foundData.username === 'string' &&
          candidateSnap.id === buildUserDocId(foundData.username, uid)
        ) {
          break;
        }
      }
    } catch {
      // Try next candidate ID or query fallback below
    }
  }

  // 2. Authoritative uid query when online (essential for new devices, post-logout restoration, and legacy migration)
  if (!isOfflineNow) {
    try {
      const q = query(collection(db, 'users'), where('uid', '==', uid), limit(10));
      const qSnap = await getDocs(q);
      for (const d of qSnap.docs) {
        foundDocsById.set(d.id, d.data());
      }
    } catch {
      // Proceed with direct lookup results if list query is transiently unavailable
    }
  }

  if (foundDocsById.size > 0) {
    const allFound = Array.from(foundDocsById.entries()).map(([id, data]) => ({ id, data }));
    const canonicalDoc = allFound.find(
      (entry) =>
        typeof entry.data.username === 'string' &&
        entry.id === buildUserDocId(entry.data.username, uid)
    );
    const legacyDocs = allFound.filter((entry) => entry.id !== canonicalDoc?.id);

    const primaryDoc = canonicalDoc || legacyDocs[0];
    const resolvedUsername = normalizeUsernameCandidate(
      (typeof primaryDoc.data.username === 'string' && primaryDoc.data.username) ||
        explicitUsernameSource ||
        fbUser.displayName,
      primaryDoc.data.email || fbUser.email,
      uid
    );
    const canonicalDocId = buildUserDocId(resolvedUsername, uid);

    // Safely migrate any legacy users/{uid} or users/{username}_{uid} doc into users/{username}{uid}
    if (!isOfflineNow && legacyDocs.length > 0) {
      try {
        const migrated = await migrateLegacyUserDocumentIfNeeded({
          uid,
          legacyDocs,
          existingCanonicalDoc: canonicalDoc || null,
          targetUsername: resolvedUsername,
          fbUser,
        });
        setUserDocId(uid, migrated.userDocId);
        void updateUserLoginTimestampInFirestore(uid);
        return {
          profile: mapDocToUserProfile(uid, {
            ...migrated.data,
            lastLoginAt: new Date().toISOString(),
          }),
          isNewUser: false,
        };
      } catch {
        // Fallback to existing found doc if offline or transient error during migration
      }
    }

    const activeDoc = canonicalDoc || primaryDoc;
    const activeDocId = canonicalDoc ? canonicalDocId : activeDoc.id;
    setUserDocId(uid, activeDocId);
    void updateUserLoginTimestampInFirestore(uid);

    return {
      profile: mapDocToUserProfile(uid, {
        ...activeDoc.data,
        lastLoginAt: new Date().toISOString(),
      }),
      isNewUser: false,
    };
  }

  // 3. Offline fallback from UID-scoped offline snapshot
  if (isOfflineNow) {
    const resolvedDocId = storedDocId || offlineSnap?.userDocId || buildUserDocId(candidate, uid);
    setUserDocId(uid, resolvedDocId);
    if (offlineSnap?.profile) {
      return {
        profile: offlineSnap.profile as CloudUserProfile,
        isNewUser: false,
      };
    }
    const nowIso = new Date().toISOString();
    return {
      profile: {
        uid,
        username: candidate,
        displayName: formatPersonName(fbUser.displayName || candidate).slice(0, 80) || candidate,
        email: (fbUser.email || `${uid}@taskmaster.local`).slice(0, 160),
        authProvider: isGoogle ? 'google' : 'password',
        isProfileCreated: false,
        onboardingCompleted: false,
        accountCreatedAt: nowIso,
        lastLoginAt: nowIso,
        updatedAt: nowIso,
      },
      isNewUser: false,
    };
  }

  // 4. Create user document strictly under users/{username}{uid} (never duplicate at users/{uid})
  const userDocId = buildUserDocId(candidate, uid);
  setUserDocId(uid, userDocId);
  await saveStoredUserDocId(uid, userDocId);
  const userRef = doc(db, 'users', userDocId);
  const path = `users/${userDocId}`;

  const displayName =
    formatPersonName(fbUser.displayName || candidate).slice(0, 80) || candidate;

  const profilePayload: Record<string, any> = {
    uid,
    username: candidate,
    displayName,
    email: (fbUser.email || `${uid}@taskmaster.local`).slice(0, 160),
    authProvider: isGoogle ? 'google' : 'password',
    isProfileCreated: false,
    onboardingCompleted: false,
    accountCreatedAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (fbUser.photoURL && fbUser.photoURL.length <= 260000) {
    profilePayload.profilePhotoUrl = fbUser.photoURL;
  }

  try {
    await setDoc(userRef, profilePayload);
  } catch (error) {
    if (offlineSnap?.profile) {
      return {
        profile: offlineSnap.profile as CloudUserProfile,
        isNewUser: false,
      };
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  const created = await fetchUserProfile(uid);
  return {
    profile: created || mapDocToUserProfile(uid, profilePayload),
    isNewUser: true,
  };
}

export async function updateUserProfileInFirestore(
  uid: string,
  updates: Partial<{
    displayName: string;
    firstName: string;
    lastName: string;
    email: string;
    dob: string;
    dateOfBirth: string;
    gender: string;
    height: string;
    heightUnit: 'cm' | 'ft';
    weight: string;
    weightUnit: 'kg' | 'lbs';
    avatarUrl: string;
    profilePhotoUrl: string;
    isProfileCreated: boolean;
    onboardingCompleted: boolean;
  }>,
  options?: { skipOfflineQueue?: boolean }
): Promise<void> {
  if (!uid) return;
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}`;
  const userRef = doc(db, 'users', userDocId);

  const payload: Record<string, any> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.displayName === 'string' && updates.displayName.trim()) {
    payload.displayName = formatPersonName(updates.displayName).slice(0, 80);
  }
  if (typeof updates.firstName === 'string') {
    payload.firstName = formatPersonName(updates.firstName).slice(0, 60);
  }
  if (typeof updates.lastName === 'string') {
    payload.lastName = formatPersonName(updates.lastName).slice(0, 60);
  }
  if (typeof updates.email === 'string' && updates.email.trim().length >= 3) {
    payload.email = updates.email.trim().slice(0, 160);
  }
  const dobVal = updates.dateOfBirth ?? updates.dob;
  if (typeof dobVal === 'string') {
    payload.dateOfBirth = dobVal.slice(0, 20);
  }
  if (typeof updates.gender === 'string') {
    payload.gender = updates.gender.slice(0, 30);
  }
  if (updates.height !== undefined) {
    payload.height = String(updates.height || '').slice(0, 20);
  }
  if (updates.heightUnit === 'cm' || updates.heightUnit === 'ft') {
    payload.heightUnit = updates.heightUnit;
  }
  if (updates.weight !== undefined) {
    payload.weight = String(updates.weight || '').slice(0, 20);
  }
  if (updates.weightUnit === 'kg' || updates.weightUnit === 'lbs') {
    payload.weightUnit = updates.weightUnit;
  }
  const rawPhoto = updates.profilePhotoUrl ?? updates.avatarUrl;
  if (typeof rawPhoto === 'string' && rawPhoto.length > 0) {
    const compressed = await compressAvatarDataUrl(rawPhoto, 220000);
    if (compressed) {
      payload.profilePhotoUrl = compressed;
    }
  }
  if (typeof updates.isProfileCreated === 'boolean') {
    payload.isProfileCreated = updates.isProfileCreated;
  }
  if (typeof updates.onboardingCompleted === 'boolean') {
    payload.onboardingCompleted = updates.onboardingCompleted;
  }

  await runTrackedWrite(
    `user-profile:${uid}`,
    'Update user profile',
    OperationType.UPDATE,
    path,
    () => updateDoc(userRef, payload),
    {
      throwOnError: false,
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'user_profile_update',
        payload: { updates },
      },
    }
  );
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: CloudUserProfile) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}`;
  return onSnapshot(
    doc(db, 'users', userDocId),
    (snap) => {
      if (snap.exists()) {
        onData(mapDocToUserProfile(uid, snap.data()));
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}
