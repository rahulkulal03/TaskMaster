import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../../firebase';
import { BreakSettings } from '../../types';
import { sanitizeBreakDates } from '../../utils/ranking';
import { APP_THEMES, BADGE_ANIMATION_STYLES, BadgeAnimationStyleId, LANGUAGES } from '../../constants';
import { getUserDocId, runTrackedWrite } from './common';

export interface CloudUserPreferences {
  selectedTheme: string;
  selectedLanguage: string;
  selectedBadgeAnimation: BadgeAnimationStyleId;
  alarmTone: string;
  customRingtoneName?: string | null;
  onboardingCompleted?: boolean;
}

const DEFAULT_PREFERENCES: CloudUserPreferences = {
  selectedTheme: 'dark',
  selectedLanguage: 'en',
  selectedBadgeAnimation: 'cinematic_particle_reveal',
  alarmTone: 'alarm_1',
  onboardingCompleted: false,
};

function sanitizePreferences(raw: Partial<CloudUserPreferences>): CloudUserPreferences {
  const theme =
    raw.selectedTheme && APP_THEMES.some((t) => t.id === raw.selectedTheme)
      ? raw.selectedTheme
      : 'dark';
  const language =
    raw.selectedLanguage && LANGUAGES.some((l) => l.code === raw.selectedLanguage)
      ? raw.selectedLanguage
      : 'en';
  const anim =
    raw.selectedBadgeAnimation &&
    BADGE_ANIMATION_STYLES.some((s) => s.id === raw.selectedBadgeAnimation)
      ? raw.selectedBadgeAnimation
      : 'cinematic_particle_reveal';
  const alarmTone =
    typeof raw.alarmTone === 'string' && raw.alarmTone.trim().length > 0
      ? raw.alarmTone.trim().slice(0, 64)
      : 'alarm_1';

  return {
    selectedTheme: theme,
    selectedLanguage: language,
    selectedBadgeAnimation: anim,
    alarmTone,
    customRingtoneName:
      typeof raw.customRingtoneName === 'string' && raw.customRingtoneName.length > 0
        ? raw.customRingtoneName.slice(0, 120)
        : null,
    onboardingCompleted: Boolean(raw.onboardingCompleted),
  };
}

export async function fetchBreakDaySettings(uid: string): Promise<BreakSettings | null> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/settings/breakDays`;
  try {
    const snap = await getDoc(doc(db, 'users', userDocId, 'settings', 'breakDays'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      sundayBreakEnabled: Boolean(data.sundayBreakEnabled),
      breakDates: Array.isArray(data.selectedBreakDates)
        ? sanitizeBreakDates(data.selectedBreakDates)
        : [],
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeBreakDaySettings(
  uid: string,
  onData: (settings: BreakSettings) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/settings/breakDays`;
  return onSnapshot(
    doc(db, 'users', userDocId, 'settings', 'breakDays'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      onData({
        sundayBreakEnabled: Boolean(data.sundayBreakEnabled),
        breakDates: Array.isArray(data.selectedBreakDates)
          ? sanitizeBreakDates(data.selectedBreakDates)
          : [],
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveBreakDaySettingsToFirestore(
  uid: string,
  settings: BreakSettings,
  options?: { skipOfflineQueue?: boolean }
): Promise<BreakSettings> {
  const clean: BreakSettings = {
    sundayBreakEnabled: Boolean(settings.sundayBreakEnabled),
    breakDates: sanitizeBreakDates(settings.breakDates || []),
  };
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/settings/breakDays`;
  const ref = doc(db, 'users', userDocId, 'settings', 'breakDays');

  await runTrackedWrite(
    `settings-break:${uid}`,
    'Save break-day settings',
    OperationType.WRITE,
    path,
    () =>
      setDoc(
        ref,
        {
          uid,
          sundayBreakEnabled: clean.sundayBreakEnabled,
          selectedBreakDates: clean.breakDates,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'settings_break_days',
        payload: { settings: clean },
      },
    }
  );
  return clean;
}

export async function fetchUserPreferences(uid: string): Promise<CloudUserPreferences | null> {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/settings/preferences`;
  try {
    const snap = await getDoc(doc(db, 'users', userDocId, 'settings', 'preferences'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return sanitizePreferences({
      selectedTheme: data.selectedTheme,
      selectedLanguage: data.selectedLanguage,
      selectedBadgeAnimation: data.selectedBadgeAnimation,
      alarmTone: data.alarmTone,
      customRingtoneName: data.customRingtoneName,
      onboardingCompleted: data.onboardingCompleted,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeUserPreferences(
  uid: string,
  onData: (prefs: CloudUserPreferences) => void
): Unsubscribe {
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/settings/preferences`;
  return onSnapshot(
    doc(db, 'users', userDocId, 'settings', 'preferences'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      onData(
        sanitizePreferences({
          selectedTheme: data.selectedTheme,
          selectedLanguage: data.selectedLanguage,
          selectedBadgeAnimation: data.selectedBadgeAnimation,
          alarmTone: data.alarmTone,
          customRingtoneName: data.customRingtoneName,
          onboardingCompleted: data.onboardingCompleted,
        })
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export async function saveUserPreferencesToFirestore(
  uid: string,
  prefs: Partial<CloudUserPreferences>,
  currentBase?: CloudUserPreferences,
  options?: { skipOfflineQueue?: boolean }
): Promise<CloudUserPreferences> {
  const merged = sanitizePreferences({
    ...(currentBase || DEFAULT_PREFERENCES),
    ...prefs,
  });
  const userDocId = getUserDocId(uid);
  const path = `users/${userDocId}/settings/preferences`;
  const ref = doc(db, 'users', userDocId, 'settings', 'preferences');

  await runTrackedWrite(
    `settings-prefs:${uid}`,
    'Save user preferences',
    OperationType.WRITE,
    path,
    () =>
      setDoc(
        ref,
        {
          uid,
          selectedTheme: merged.selectedTheme,
          selectedLanguage: merged.selectedLanguage,
          selectedBadgeAnimation: merged.selectedBadgeAnimation,
          alarmTone: merged.alarmTone,
          customRingtoneName: merged.customRingtoneName ?? null,
          onboardingCompleted: Boolean(merged.onboardingCompleted),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ),
    {
      skipOfflineQueue: options?.skipOfflineQueue,
      offlineSpec: {
        uid,
        kind: 'settings_preferences',
        payload: { prefs: merged },
      },
    }
  );
  return merged;
}
