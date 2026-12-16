import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Task,
  Completions,
  Reminder,
  Workout,
  WorkoutExercise,
  BreakSettings,
  BodyMeasurementEntry,
} from './types';
import { WorkoutTracker } from './components/WorkoutTracker';
import { HabitTable } from './components/HabitTable';
import { HabitChart } from './components/HabitChart';
import { Reminders } from './components/Reminders';
import { Profile } from './components/Profile';
import { CloudSyncBadge } from './components/CloudSyncBadge';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AppUpdateModal } from './components/AppUpdateModal';
import { FirstTimePermissionsModal } from './components/FirstTimePermissionsModal';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { registerSW } from 'virtual:pwa-register';
import {
  APP_PERMISSIONS_EVENT,
  configureNativeAlarmChannel,
  DevicePermissionsState,
  getDevicePermissions,
  saveDevicePermissions,
} from './utils/permissions';
import { t } from './translations';
import {
  addMonths,
  subMonths,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  format,
} from 'date-fns';
import {
  Dumbbell,
  Layers,
  ChevronLeft,
  ChevronRight,
  BellRing,
  Home,
  BarChart2,
  Bell,
  User,
  Shield,
  ArrowLeft,
  WifiOff,
  CheckCircle2,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import {
  ALARM_SOUNDS,
  APP_THEMES,
  BadgeAnimationStyleId,
} from './constants';
import {
  deleteCustomRingtone,
  playAlarmSound,
  playBadgeUnlockSound,
  saveCustomRingtone,
  stopAllAlarmSounds,
  unlockAudioContext,
} from './utils/audio';
import {
  calculateRankingState,
  isBreakDay,
  PersistedRankingStats,
  RANK_TIERS,
  RankTier,
  sanitizeBreakDates,
} from './utils/ranking';
import { BadgeUnlockCelebration } from './components/BadgeUnlockCelebration';
import { OnboardingWalkthrough } from './components/OnboardingWalkthrough';
import { AuthScreen, AuthUser } from './components/AuthScreen';
import { AdminDashboard } from './components/AdminDashboard';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth, setFirestoreNetworkEnabled } from './firebase';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { clearLocalUserSessionCache, requestPersistentStorage } from './utils/storage';
import {
  buildUserDocId,
  createDocId,
  formatTime12Hour,
  getUserDocId,
  isOfflineNow,
  refreshPendingSyncCount,
  resetSyncStateForLogout,
  setActiveSyncUid,
  setSyncStateDirect,
  setUserDocId,
} from './services/localSync';
import {
  getOfflineMutationQueue,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
} from './services/offlineStore';
import {
  APP_VERSION_EVENT,
  AdminUserAccountSummary,
  AppReleaseInfo,
  compareAppVersions,
  enqueueAndSyncCloudMutation,
  fetchCloudBodyMeasurements,
  fetchLatestAppRelease,
  flushPendingCloudMutations,
  getInstalledAppVersion,
  loadAndEnsureUserCloudData,
  loadTargetUserCloudBundleForAdmin,
  setInstalledAppVersion,
  subscribeAppRelease,
  subscribeUserCloudData,
  syncPublicLeaderboardEntry,
} from './services/firestoreSync';
import { isVerifiedAdminSession } from './utils/admin';
import { syncUnlockedAchievements, writeAchievementsCache } from './utils/localAchievements';
import {
  computeActivityAnalytics,
  logUserActivity,
  writeLocalActivity,
} from './utils/activityAnalytics';
import { writeGoalsCache } from './utils/localGoals';
import confetti from 'canvas-confetti';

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
  authProvider: 'password' | 'google' | 'both';
  isProfileCreated: boolean;
  onboardingCompleted: boolean;
  accountCreatedAt: string;
  lastLoginAt?: string;
  updatedAt?: string;
}

export interface CloudUserPreferences {
  selectedTheme: string;
  selectedLanguage: string;
  selectedBadgeAnimation: BadgeAnimationStyleId;
  alarmTone: string;
  customRingtoneName: string | null;
  customRingtoneData?: string | null;
  onboardingCompleted: boolean;
}

export interface CloudRankingStats extends PersistedRankingStats {
  currentStreak: number;
  rankPoints: number;
  currentRank: string;
  totalCompletedDays: number;
  lastCompletedDate: string;
}

const DEFAULT_BREAK_SETTINGS: BreakSettings = {
  sundayBreakEnabled: false,
  breakDates: [],
};

const DEFAULT_CLOUD_PREFS: CloudUserPreferences = {
  selectedTheme: 'dark',
  selectedLanguage: 'en',
  selectedBadgeAnimation: 'cinematic_particle_reveal',
  alarmTone: 'alarm_1',
  customRingtoneName: null,
  customRingtoneData: null,
  onboardingCompleted: false,
};

function normalizeUsernameCandidate(
  displayName?: string | null,
  email?: string | null,
  uid?: string
): string {
  const fromDisplay = (displayName || '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_]/g, '');
  if (fromDisplay.length >= 3) return fromDisplay.slice(0, 24);
  const fromEmail = (email || '')
    .split('@')[0]
    .replace(/[^a-zA-Z0-9_]/g, '');
  if (fromEmail.length >= 3) return fromEmail.slice(0, 24);
  const suffix = (uid || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'user';
  return `user_${suffix}`;
}

function mapProfileAndPrefsToUserData(
  profile: CloudUserProfile,
  prefs: CloudUserPreferences
) {
  return {
    uid: profile.uid,
    username: profile.username,
    displayName: profile.displayName,
    firstName: profile.firstName,
    lastName: profile.lastName,
    email: profile.email,
    dob: profile.dob,
    gender: profile.gender,
    height: profile.height,
    heightUnit: profile.heightUnit || 'cm',
    weight: profile.weight,
    weightUnit: profile.weightUnit || 'kg',
    avatarUrl: profile.avatarUrl,
    isProfileCreated: profile.isProfileCreated,
    onboardingCompleted: Boolean(profile.onboardingCompleted || prefs.onboardingCompleted),
    alarmSound: prefs.alarmTone || 'alarm_1',
    customRingtoneName: prefs.customRingtoneName ?? null,
    customRingtoneData: prefs.customRingtoneData ?? null,
    language: prefs.selectedLanguage || 'en',
    theme: prefs.selectedTheme || 'dark',
    badgeAnimation: prefs.selectedBadgeAnimation || 'cinematic_particle_reveal',
  };
}

function computeCompletionStats(completions: Completions) {
  const activeDates = new Set<string>();
  Object.values(completions).forEach((dateMap) => {
    if (!dateMap) return;
    Object.entries(dateMap).forEach(([dateStr, done]) => {
      if (done) activeDates.add(dateStr);
    });
  });
  const sortedDates = Array.from(activeDates).sort();
  return {
    totalCompletedDays: sortedDates.length,
    lastCompletedDate: sortedDates.length > 0 ? sortedDates[sortedDates.length - 1] : '',
  };
}

const playCelebrationSound = () => {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const audioCtx = new AudioContext();
    const playTone = (
      freq: number,
      type: OscillatorType,
      time: number,
      duration: number,
      vol: number
    ) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime + time);

      gain.gain.setValueAtTime(vol, audioCtx.currentTime + time);
      gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + time + duration);

      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start(audioCtx.currentTime + time);
      osc.stop(audioCtx.currentTime + time + duration);
    };

    playTone(523.25, 'sine', 0, 0.2, 0.3);
    playTone(659.25, 'sine', 0, 0.2, 0.3);
    playTone(783.99, 'sine', 0, 0.2, 0.3);

    playTone(523.25, 'sine', 0.2, 0.6, 0.3);
    playTone(659.25, 'sine', 0.2, 0.6, 0.3);
    playTone(783.99, 'sine', 0.2, 0.6, 0.3);
    playTone(1046.5, 'sine', 0.2, 0.6, 0.3);
  } catch (e) {
    console.warn('Audio playback failed', e instanceof Error ? e.message : e);
  }
};

function AppInner() {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [showCelebration, setShowCelebration] = useState(false);
  const [unlockedBadgeCelebration, setUnlockedBadgeCelebration] = useState<{
    tier: RankTier;
    streak: number;
    rankPoints?: number;
    animationStyle?: BadgeAnimationStyleId;
    unlockedDate?: string;
  } | null>(null);

  const [badgeAnimationStyle, setBadgeAnimationStyle] = useState<BadgeAnimationStyleId>(
    'cinematic_particle_reveal'
  );
  // Pre-login visual hint only; per-user preference loads from local snapshot
  const [theme, setTheme] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('habit_theme');
      return saved && APP_THEMES.some((th) => th.id === saved) ? saved : 'dark';
    } catch {
      return 'dark';
    }
  });
  const activeThemeObj = APP_THEMES.find((th) => th.id === theme) || APP_THEMES[0];
  const isDark = activeThemeObj.mode === 'dark';
  const setIsDark = (dark: boolean) => setTheme(dark ? 'dark' : 'sky');

  const [activeTab, setActiveTab] = useState<'home' | 'reminders' | 'workout' | 'profile'>('home');
  const [showTodayHighlight, setShowTodayHighlight] = useState(false);
  const [showOverview, setShowOverview] = useState(false);

  useEffect(() => {
    setShowTodayHighlight(false);
  }, [activeTab]);

  // All user-generated state is initialized empty and hydrated per account uid from local persistent storage
  const [tasks, setTasks] = useState<Task[]>([]);
  const [completions, setCompletions] = useState<Completions>({});
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [bodyMeasurements, setBodyMeasurements] = useState<BodyMeasurementEntry[]>([]);
  const [cloudRankingStats, setCloudRankingStats] = useState<CloudRankingStats | null>(null);
  const [breakSettings, setBreakSettings] = useState<BreakSettings>(DEFAULT_BREAK_SETTINGS);

  const [activeAlarms, setActiveAlarms] = useState<Reminder[]>([]);
  const activeAlarm = activeAlarms[0] || null;
  const [snoozeDuration, setSnoozeDuration] = useState<number>(10);
  const [alarmSoundId, setAlarmSoundId] = useState<string>('alarm_1');
  const [language, setLanguage] = useState<string>('en');

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [sessionLoading, setSessionLoading] = useState<boolean>(false);

  const [signedInAdminUser, setSignedInAdminUser] = useState<AuthUser | null>(null);
  const [adminMode, setAdminMode] = useState<'console' | 'personal' | 'impersonating'>('personal');
  const [accessedUser, setAccessedUser] = useState<AdminUserAccountSummary | null>(null);
  const [accessingUserUid, setAccessingUserUid] = useState<string | null>(null);
  const [adminAccessError, setAdminAccessError] = useState<string | null>(null);

  const [userData, setUserData] = useState<any>(null);
  const [showPermissionsSetup, setShowPermissionsSetup] = useState(false);
  const [permissionsModalInitialView, setPermissionsModalInitialView] = useState<
    'overview' | 'auto_update'
  >('overview');
  const [permissionsModalRevisitOpen, setPermissionsModalRevisitOpen] = useState(false);
  const [devicePermissions, setDevicePermissions] = useState<DevicePermissionsState>(() =>
    getDevicePermissions()
  );
  const [showProfileSetup, setShowProfileSetup] = useState(false);
  const [showWalkthrough, setShowWalkthrough] = useState(false);
  const [openAddTaskTrigger, setOpenAddTaskTrigger] = useState(0);

  const isOnline = useOnlineStatus();
  const [installedVersion, setInstalledVersion] = useState(() => getInstalledAppVersion());
  const [publishedRelease, setPublishedRelease] = useState<AppReleaseInfo | null>(null);
  const [previewRelease, setPreviewRelease] = useState<AppReleaseInfo | null>(null);
  const [dismissedReleaseVersion, setDismissedReleaseVersion] = useState<string | null>(() => {
    try {
      return typeof window !== 'undefined'
        ? window.sessionStorage.getItem('taskmaster_dismissed_release_version')
        : null;
    } catch {
      return null;
    }
  });
  const [swUpdateReady, setSwUpdateReady] = useState(false);
  const [updateSuccessToast, setUpdateSuccessToast] = useState<string | null>(null);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);

  const activeAudioRef = useRef<{ stop: () => void } | null>(null);
  const reminderTimeouts = useRef<{ [key: string]: ReturnType<typeof setTimeout> }>({});
  const habitEditTimersRef = useRef<{ [habitId: string]: ReturnType<typeof setTimeout> }>({});
  const authUserRef = useRef<AuthUser | null>(null);
  authUserRef.current = authUser;
  const signedInAdminUserRef = useRef<AuthUser | null>(null);
  signedInAdminUserRef.current = signedInAdminUser;
  const adminModeRef = useRef<'console' | 'personal' | 'impersonating'>('personal');
  adminModeRef.current = adminMode;

  const isSessionHydratedRef = useRef<boolean>(false);
  const activeSessionUidRef = useRef<string | null>(null);
  const inFlightHydrationRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const cloudUnsubscribeRef = useRef<(() => void) | null>(null);
  const workoutsRef = useRef<Workout[]>(workouts);
  workoutsRef.current = workouts;
  const bodyMeasurementsRef = useRef<BodyMeasurementEntry[]>(bodyMeasurements);
  bodyMeasurementsRef.current = bodyMeasurements;
  const tasksRef = useRef<Task[]>(tasks);
  tasksRef.current = tasks;
  const remindersRef = useRef<Reminder[]>(reminders);
  remindersRef.current = reminders;
  const handleDeleteReminderRef = useRef<(id: string) => void>(() => undefined);
  const scheduleAutoDeleteReminder = useCallback((id: string) => {
    if (reminderTimeouts.current[id]) {
      clearTimeout(reminderTimeouts.current[id]);
    }
    reminderTimeouts.current[id] = setTimeout(() => {
      delete reminderTimeouts.current[id];
      handleDeleteReminderRef.current(id);
    }, 3000);
  }, []);
  const cloudPrefsRef = useRef<CloudUserPreferences>(DEFAULT_CLOUD_PREFS);
  const preferredUsernameRef = useRef<string | null>(null);
  const cloudProfileRef = useRef<CloudUserProfile | null>(null);
  const walkthroughDismissedInSessionRef = useRef<boolean>(false);

  const clearPendingTimers = useCallback(() => {
    Object.values(reminderTimeouts.current).forEach((tId) => clearTimeout(tId));
    reminderTimeouts.current = {};
    Object.values(habitEditTimersRef.current).forEach((tId) => clearTimeout(tId));
    habitEditTimersRef.current = {};
  }, []);

  const stopAllAlarmAudio = useCallback(() => {
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.stop();
      } catch (err) {
        console.warn('Error stopping audio:', err);
      }
      activeAudioRef.current = null;
    }
    stopAllAlarmSounds();
  }, []);

  const resetAllSessionState = useCallback(() => {
    clearPendingTimers();
    stopAllAlarmAudio();
    if (cloudUnsubscribeRef.current) {
      cloudUnsubscribeRef.current();
      cloudUnsubscribeRef.current = null;
    }
    activeSessionUidRef.current = null;
    inFlightHydrationRef.current = null;
    isSessionHydratedRef.current = false;
    cloudProfileRef.current = null;
    cloudPrefsRef.current = DEFAULT_CLOUD_PREFS;
    preferredUsernameRef.current = null;
    walkthroughDismissedInSessionRef.current = false;

    setTasks([]);
    setCompletions({});
    setReminders([]);
    setWorkouts([]);
    setBodyMeasurements([]);
    setCloudRankingStats(null);
    setBreakSettings(DEFAULT_BREAK_SETTINGS);
    setUserData(null);
    setActiveAlarms([]);
    setShowPermissionsSetup(false);
    setPermissionsModalRevisitOpen(false);
    setShowProfileSetup(false);
    setShowWalkthrough(false);
    setShowOverview(false);
    setShowCelebration(false);
    setUnlockedBadgeCelebration(null);
    setSessionLoading(false);
    setAlarmSoundId('alarm_1');
    setLanguage('en');
    setBadgeAnimationStyle('cinematic_particle_reveal');
    resetSyncStateForLogout();
  }, [clearPendingTimers, stopAllAlarmAudio]);

  const attachCloudListeners = useCallback((uid: string) => {
    if (!uid || isOfflineNow() || activeSessionUidRef.current !== uid) {
      return;
    }
    if (cloudUnsubscribeRef.current) {
      cloudUnsubscribeRef.current();
      cloudUnsubscribeRef.current = null;
    }
    cloudUnsubscribeRef.current = subscribeUserCloudData(uid, {
      onProfile: (p) => {
        if (activeSessionUidRef.current !== uid) return;
        const mergedProfile: CloudUserProfile = {
          ...(cloudProfileRef.current || {
            uid,
            username: 'user',
            displayName: 'User',
            email: '',
            authProvider: 'password',
            isProfileCreated: false,
            onboardingCompleted: false,
            accountCreatedAt: new Date().toISOString(),
            lastLoginAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }),
          ...(p as Partial<CloudUserProfile>),
          uid,
        };
        cloudProfileRef.current = mergedProfile;
        setUserData(mapProfileAndPrefsToUserData(mergedProfile, cloudPrefsRef.current));
        setAuthUser((prev) =>
          prev
            ? {
                ...prev,
                username: mergedProfile.username,
                displayName: mergedProfile.displayName,
                avatarUrl: mergedProfile.avatarUrl,
              }
            : prev
        );
        if (adminModeRef.current === 'personal') {
          const needsSetup =
            !mergedProfile.isProfileCreated ||
            !mergedProfile.dob ||
            !mergedProfile.displayName ||
            !mergedProfile.gender;
          setShowProfileSetup(needsSetup);
          const doneOnboarding = Boolean(
            mergedProfile.onboardingCompleted || cloudPrefsRef.current.onboardingCompleted
          );
          if (!walkthroughDismissedInSessionRef.current) {
            setShowWalkthrough(!needsSetup && !doneOnboarding);
          }
        } else {
          setShowProfileSetup(false);
          setShowWalkthrough(false);
        }
      },
      onPreferences: (pr) => {
        if (activeSessionUidRef.current !== uid) return;
        const mergedPrefs: CloudUserPreferences = {
          ...cloudPrefsRef.current,
          ...(pr as Partial<CloudUserPreferences>),
        };
        cloudPrefsRef.current = mergedPrefs;
        setTheme(mergedPrefs.selectedTheme);
        setLanguage(mergedPrefs.selectedLanguage);
        setBadgeAnimationStyle(mergedPrefs.selectedBadgeAnimation);
        setAlarmSoundId(mergedPrefs.alarmTone);
        if (mergedPrefs.customRingtoneData && mergedPrefs.customRingtoneName) {
          void saveCustomRingtone(mergedPrefs.customRingtoneData, mergedPrefs.customRingtoneName);
        } else if (mergedPrefs.customRingtoneName === null) {
          void deleteCustomRingtone();
        }
        if (cloudProfileRef.current) {
          setUserData(mapProfileAndPrefsToUserData(cloudProfileRef.current, mergedPrefs));
        }
      },
      onBreakSettings: (bs) => {
        if (activeSessionUidRef.current === uid) setBreakSettings(bs);
      },
      onRankingStats: (rs) => {
        if (activeSessionUidRef.current === uid) {
          setCloudRankingStats(rs as CloudRankingStats);
        }
      },
      onTasks: (nextTasks) => {
        if (activeSessionUidRef.current === uid) {
          tasksRef.current = nextTasks;
          setTasks(nextTasks);
        }
      },
      onCompletions: (nextComp) => {
        if (activeSessionUidRef.current === uid) setCompletions(nextComp);
      },
      onReminders: (nextRem) => {
        if (activeSessionUidRef.current === uid) setReminders(nextRem);
      },
      onWorkouts: (nextWrk) => {
        if (activeSessionUidRef.current === uid) {
          workoutsRef.current = nextWrk;
          setWorkouts(nextWrk);
        }
      },
      onBodyMeasurements: (nextBm) => {
        if (activeSessionUidRef.current !== uid) return;
        void getOfflineMutationQueue(uid)
          .then((queue) => {
            if (activeSessionUidRef.current !== uid) return;
            const pending = queue
              .filter(
                (op) =>
                  op.kind === 'body_measurement_save' ||
                  op.kind === 'body_measurement_update_single'
              )
              .map((op) => (op.payload?.entry || op.payload) as BodyMeasurementEntry)
              .filter((e) => e && typeof e.date === 'string' && e.date);
            if (pending.length === 0) {
              setBodyMeasurements(nextBm);
              return;
            }
            const byDate = new Map<string, BodyMeasurementEntry>();
            nextBm.forEach((e) => byDate.set(e.date, e));
            pending.forEach((e) => byDate.set(e.date, e));
            setBodyMeasurements(
              Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date))
            );
          })
          .catch(() => {
            if (activeSessionUidRef.current === uid) setBodyMeasurements(nextBm);
          });
      },
    });
  }, []);

  const hydrateAuthenticatedSession = useCallback(
    async (user: AuthUser, token: string, explicitPreferredUsername?: string | null) => {
      const uid = user.id;
      if (activeSessionUidRef.current === uid && isSessionHydratedRef.current) {
        return;
      }

      if (inFlightHydrationRef.current && inFlightHydrationRef.current.uid === uid) {
        return inFlightHydrationRef.current.promise;
      }

      activeSessionUidRef.current = uid;
      isSessionHydratedRef.current = false;
      setSessionLoading(true);
      setActiveSyncUid(uid);

      const runHydration = (async () => {
        try {
          await setFirestoreNetworkEnabled(!isOfflineNow());
          const localSnapshot = await loadOfflineSnapshot(uid);

          // Abort if user logged out or switched account mid-load
          if (activeSessionUidRef.current !== uid) {
            return;
          }

          const storedUsername =
            typeof window !== 'undefined'
              ? window.localStorage.getItem(`taskmaster_username_${uid}`)
              : null;
          const fallbackUsername =
            localSnapshot?.profile?.username ||
            explicitPreferredUsername ||
            preferredUsernameRef.current ||
            user.username ||
            storedUsername ||
            normalizeUsernameCandidate(user.displayName, user.email, uid);

          const nowIso = new Date().toISOString();
          const localProfile = localSnapshot?.profile as Partial<CloudUserProfile> | undefined;
          const fallbackProfile: CloudUserProfile = {
            uid,
            username: fallbackUsername,
            displayName:
              localProfile?.displayName || user.displayName || fallbackUsername || 'User',
            firstName: localProfile?.firstName,
            lastName: localProfile?.lastName,
            email: localProfile?.email || user.email || '',
            dob: localProfile?.dob,
            gender: localProfile?.gender,
            height: localProfile?.height,
            heightUnit: localProfile?.heightUnit || 'cm',
            weight: localProfile?.weight,
            weightUnit: localProfile?.weightUnit || 'kg',
            avatarUrl: localProfile?.avatarUrl || user.avatarUrl,
            authProvider: localProfile?.authProvider || user.authProvider || 'password',
            isProfileCreated: Boolean(localProfile?.isProfileCreated),
            onboardingCompleted: Boolean(localProfile?.onboardingCompleted),
            accountCreatedAt: localProfile?.accountCreatedAt || user.createdAt || nowIso,
            lastLoginAt: nowIso,
            updatedAt: nowIso,
          };

          const localPrefs = (localSnapshot?.preferences || {}) as Partial<CloudUserPreferences>;
          const fallbackPrefs: CloudUserPreferences = {
            selectedTheme: localPrefs.selectedTheme || DEFAULT_CLOUD_PREFS.selectedTheme,
            selectedLanguage: localPrefs.selectedLanguage || DEFAULT_CLOUD_PREFS.selectedLanguage,
            selectedBadgeAnimation:
              localPrefs.selectedBadgeAnimation || DEFAULT_CLOUD_PREFS.selectedBadgeAnimation,
            alarmTone: localPrefs.alarmTone || DEFAULT_CLOUD_PREFS.alarmTone,
            customRingtoneName:
              localPrefs.customRingtoneName !== undefined ? localPrefs.customRingtoneName : null,
            customRingtoneData:
              localPrefs.customRingtoneData !== undefined ? localPrefs.customRingtoneData : null,
            onboardingCompleted: Boolean(
              localPrefs.onboardingCompleted || fallbackProfile.onboardingCompleted
            ),
          };

          const cloudBundle = await loadAndEnsureUserCloudData({
            uid,
            fallbackProfile,
            fallbackPreferences: fallbackPrefs,
            localSnapshot,
          });

          // Abort if user logged out or switched account mid-load
          if (activeSessionUidRef.current !== uid) {
            return;
          }

          const remoteProfile = cloudBundle?.profile as Partial<CloudUserProfile> | null | undefined;
          const resolvedProfile: CloudUserProfile = {
            ...fallbackProfile,
            ...(remoteProfile || {}),
            uid,
            username: remoteProfile?.username || fallbackProfile.username,
            displayName: remoteProfile?.displayName || fallbackProfile.displayName,
            email: remoteProfile?.email || fallbackProfile.email,
            isProfileCreated: Boolean(
              remoteProfile ? remoteProfile.isProfileCreated : fallbackProfile.isProfileCreated
            ),
            onboardingCompleted: Boolean(
              remoteProfile ? remoteProfile.onboardingCompleted : fallbackProfile.onboardingCompleted
            ),
            lastLoginAt: nowIso,
            updatedAt: nowIso,
          };

          const remotePrefs = cloudBundle?.preferences as
            | Partial<CloudUserPreferences>
            | null
            | undefined;
          const resolvedPrefs: CloudUserPreferences = {
            selectedTheme: remotePrefs?.selectedTheme || fallbackPrefs.selectedTheme,
            selectedLanguage: remotePrefs?.selectedLanguage || fallbackPrefs.selectedLanguage,
            selectedBadgeAnimation:
              remotePrefs?.selectedBadgeAnimation || fallbackPrefs.selectedBadgeAnimation,
            alarmTone: remotePrefs?.alarmTone || fallbackPrefs.alarmTone,
            customRingtoneName:
              remotePrefs?.customRingtoneName !== undefined
                ? remotePrefs.customRingtoneName
                : fallbackPrefs.customRingtoneName,
            customRingtoneData:
              remotePrefs?.customRingtoneData !== undefined
                ? remotePrefs.customRingtoneData
                : fallbackPrefs.customRingtoneData,
            onboardingCompleted: Boolean(
              (remotePrefs ? remotePrefs.onboardingCompleted : fallbackPrefs.onboardingCompleted) ||
                resolvedProfile.onboardingCompleted
            ),
          };

          const hydratedTasks: Task[] = cloudBundle
            ? cloudBundle.tasks
            : Array.isArray(localSnapshot?.tasks)
            ? localSnapshot.tasks
            : [];
          const hydratedCompletions: Completions = cloudBundle
            ? cloudBundle.completions
            : localSnapshot?.completions && typeof localSnapshot.completions === 'object'
            ? localSnapshot.completions
            : {};
          const hydratedReminders: Reminder[] = cloudBundle
            ? cloudBundle.reminders
            : Array.isArray(localSnapshot?.reminders)
            ? localSnapshot.reminders
            : [];
          const hydratedWorkouts: Workout[] = cloudBundle
            ? cloudBundle.workouts
            : Array.isArray(localSnapshot?.workouts)
            ? localSnapshot.workouts
            : [];
          let hydratedMeasurements: BodyMeasurementEntry[] = cloudBundle
            ? cloudBundle.bodyMeasurements
            : Array.isArray(localSnapshot?.bodyMeasurements)
            ? localSnapshot.bodyMeasurements
            : [];

          // Migrate any real legacy localStorage measurements into Firestore and clean up legacy key
          const migratedLegacyEntries: BodyMeasurementEntry[] = [];
          if (typeof window !== 'undefined') {
            try {
              const legacyRaw = window.localStorage.getItem('taskmaster_body_measurements');
              if (legacyRaw) {
                const parsed = JSON.parse(legacyRaw);
                if (Array.isArray(parsed)) {
                  const existingDates = new Set(hydratedMeasurements.map((e) => e.date));
                  for (const item of parsed) {
                    if (
                      !item ||
                      typeof item !== 'object' ||
                      item.id === 'meas_demo_current' ||
                      item.id === 'meas_demo_prev' ||
                      typeof item.date !== 'string' ||
                      !item.date ||
                      !item.measurements ||
                      typeof item.measurements !== 'object' ||
                      Object.keys(item.measurements).length === 0
                    ) {
                      continue;
                    }
                    if (!existingDates.has(item.date)) {
                      const normalized: BodyMeasurementEntry = {
                        id: item.date,
                        date: item.date,
                        unit: item.unit === 'cm' ? 'cm' : 'in',
                        measurements: item.measurements,
                        previousMeasurements: item.previousMeasurements,
                        notes: item.notes,
                        createdAt: item.createdAt || new Date().toISOString(),
                      };
                      migratedLegacyEntries.push(normalized);
                      existingDates.add(item.date);
                    }
                  }
                }
                window.localStorage.removeItem('taskmaster_body_measurements');
              }
            } catch {
              // Ignore legacy storage parse/removal errors
            }
          }

          if (migratedLegacyEntries.length > 0) {
            hydratedMeasurements = [...migratedLegacyEntries, ...hydratedMeasurements].sort((a, b) =>
              b.date.localeCompare(a.date)
            );
            for (const legacyEntry of migratedLegacyEntries) {
              void enqueueAndSyncCloudMutation(
                uid,
                `measurement_${legacyEntry.date}`,
                `Migrate body measurements (${legacyEntry.date})`,
                'body_measurement_save',
                { entry: legacyEntry }
              );
            }
          }

          // Preserve any offline-queued body measurements not yet flushed
          try {
            const pendingQueue = await getOfflineMutationQueue(uid);
            const pendingMeasurements = pendingQueue
              .filter(
                (op) =>
                  op.kind === 'body_measurement_save' ||
                  op.kind === 'body_measurement_update_single'
              )
              .map((op) => (op.payload?.entry || op.payload) as BodyMeasurementEntry)
              .filter((e) => e && typeof e.date === 'string' && e.date);
            if (pendingMeasurements.length > 0) {
              const byDate = new Map<string, BodyMeasurementEntry>();
              hydratedMeasurements.forEach((e) => byDate.set(e.date, e));
              pendingMeasurements.forEach((e) => byDate.set(e.date, e));
              hydratedMeasurements = Array.from(byDate.values()).sort((a, b) =>
                b.date.localeCompare(a.date)
              );
            }
          } catch {
            // Ignore queue read issues
          }

          const hydratedBreakSettings: BreakSettings = cloudBundle?.breakSettings
            ? cloudBundle.breakSettings
            : localSnapshot?.breakSettings
            ? {
                sundayBreakEnabled: Boolean(localSnapshot.breakSettings.sundayBreakEnabled),
                breakDates: sanitizeBreakDates(localSnapshot.breakSettings.breakDates || []),
              }
            : DEFAULT_BREAK_SETTINGS;
          const hydratedRankingStats: CloudRankingStats | null = cloudBundle?.rankingStats
            ? (cloudBundle.rankingStats as CloudRankingStats)
            : ((localSnapshot?.rankingStats as CloudRankingStats | null) ?? null);

          if (cloudBundle) {
            writeGoalsCache(uid, cloudBundle.goals);
            writeAchievementsCache(uid, cloudBundle.achievements);
            writeLocalActivity(uid, cloudBundle.activities);
          }

          if (typeof window !== 'undefined') {
            try {
              window.localStorage.setItem('taskmaster_last_uid', uid);
              if (resolvedProfile.username) {
                window.localStorage.setItem(
                  `taskmaster_username_${uid}`,
                  resolvedProfile.username
                );
              }
            } catch {
              // Ignore storage errors
            }
          }

          const userDocId = buildUserDocId(resolvedProfile.username, uid);
          setUserDocId(uid, userDocId);

          cloudProfileRef.current = resolvedProfile;
          cloudPrefsRef.current = resolvedPrefs;

          setAuthUser({
            id: uid,
            username: resolvedProfile.username,
            email: resolvedProfile.email || user.email || '',
            displayName: resolvedProfile.displayName,
            avatarUrl: resolvedProfile.avatarUrl,
            authProvider: resolvedProfile.authProvider,
            createdAt: resolvedProfile.accountCreatedAt,
          });
          setAuthToken(token);

          setTasks(hydratedTasks);
          setCompletions(hydratedCompletions);
          setReminders(hydratedReminders);
          setWorkouts(hydratedWorkouts);
          setBodyMeasurements(hydratedMeasurements);
          setBreakSettings(hydratedBreakSettings);
          setCloudRankingStats(hydratedRankingStats);

          setTheme(resolvedPrefs.selectedTheme);
          setLanguage(resolvedPrefs.selectedLanguage);
          setBadgeAnimationStyle(resolvedPrefs.selectedBadgeAnimation);
          setAlarmSoundId(resolvedPrefs.alarmTone);

          if (resolvedPrefs.customRingtoneData && resolvedPrefs.customRingtoneName) {
            void saveCustomRingtone(
              resolvedPrefs.customRingtoneData,
              resolvedPrefs.customRingtoneName
            );
          } else if (resolvedPrefs.customRingtoneName === null) {
            void deleteCustomRingtone();
          }

          setUserData(mapProfileAndPrefsToUserData(resolvedProfile, resolvedPrefs));

          if (adminModeRef.current === 'personal') {
            const perms = getDevicePermissions(uid);
            setDevicePermissions(perms);
            setPermissionsModalInitialView('overview');
            setShowPermissionsSetup(!perms.promptCompleted);

            const needsProfileSetup =
              !resolvedProfile.isProfileCreated ||
              !resolvedProfile.dob ||
              !resolvedProfile.displayName ||
              !resolvedProfile.gender;
            setShowProfileSetup(needsProfileSetup);

            const onboardingDone = Boolean(
              resolvedProfile.onboardingCompleted || resolvedPrefs.onboardingCompleted
            );
            if (!walkthroughDismissedInSessionRef.current) {
              setShowWalkthrough(!needsProfileSetup && !onboardingDone);
            }
          } else {
            setShowPermissionsSetup(false);
            setShowProfileSetup(false);
            setShowWalkthrough(false);
          }

          if (window.location.pathname === '/login') {
            window.history.replaceState(null, '', '/');
          }

          isSessionHydratedRef.current = true;

          // Backfill Body Weight & Height from profile into Body Measurements if not yet logged
          const hasWeightMetric = hydratedMeasurements.some(
            (e) => e.measurements && e.measurements.bodyWeight !== undefined
          );
          const hasHeightMetric = hydratedMeasurements.some(
            (e) => e.measurements && e.measurements.height !== undefined
          );
          const needsWeightSync =
            !hasWeightMetric && Boolean(resolvedProfile.weight && parseFloat(resolvedProfile.weight) > 0);
          const needsHeightSync =
            !hasHeightMetric && Boolean(resolvedProfile.height && parseFloat(resolvedProfile.height) > 0);
          if (needsWeightSync || needsHeightSync) {
            void syncProfileMetricsToBodyMeasurements(
              needsWeightSync ? resolvedProfile.weight : undefined,
              resolvedProfile.weightUnit || 'kg',
              needsHeightSync ? resolvedProfile.height : undefined,
              resolvedProfile.heightUnit || 'cm',
              hydratedMeasurements
            );
          }

          await saveOfflineSnapshot(uid, {
            userDocId,
            profile: resolvedProfile,
            tasks: hydratedTasks,
            completions: hydratedCompletions,
            reminders: hydratedReminders,
            workouts: hydratedWorkouts,
            bodyMeasurements: hydratedMeasurements,
            breakSettings: hydratedBreakSettings,
            preferences: resolvedPrefs,
            rankingStats: hydratedRankingStats,
            achievements: [],
          });

          if (!isOfflineNow() && cloudBundle !== null) {
            attachCloudListeners(uid);
          } else if (cloudUnsubscribeRef.current) {
            cloudUnsubscribeRef.current();
            cloudUnsubscribeRef.current = null;
          }

          const pendingCount = await refreshPendingSyncCount(uid);
          setSyncStateDirect({
            state:
              isOfflineNow() || cloudBundle === null
                ? 'offline'
                : pendingCount > 0
                ? 'syncing'
                : 'synced',
            pendingCount,
            ...(cloudBundle ? { lastSyncedAt: new Date().toISOString() } : {}),
            lastError: null,
          });
        } catch (err: unknown) {
          console.error('Failed to hydrate session:', err);
        } finally {
          if (inFlightHydrationRef.current?.uid === uid) {
            inFlightHydrationRef.current = null;
          }
          setSessionLoading(false);
          setAuthChecking(false);
        }
      })();

      inFlightHydrationRef.current = { uid, promise: runHydration };
      return runHydration;
    },
    [attachCloudListeners]
  );

  // Firebase Authentication listener (Auth + Firestore cloud persistence)
  useEffect(() => {
    let isMounted = true;

    const toAuthUser = (fbUser: FirebaseUser): AuthUser => {
      const storedUsername =
        typeof window !== 'undefined'
          ? window.localStorage.getItem(`taskmaster_username_${fbUser.uid}`)
          : null;
      const pendingSignupUsername =
        typeof window !== 'undefined'
          ? window.sessionStorage.getItem('taskmaster_pending_signup_username')
          : null;
      const fallbackUsername = normalizeUsernameCandidate(
        fbUser.displayName,
        fbUser.email,
        fbUser.uid
      );
      const username =
        storedUsername ||
        pendingSignupUsername ||
        preferredUsernameRef.current ||
        fallbackUsername;
      const hasGoogle = fbUser.providerData.some((p) => p.providerId === 'google.com');
      const hasPassword = fbUser.providerData.some((p) => p.providerId === 'password');
      const authProvider: AuthUser['authProvider'] =
        hasGoogle && hasPassword ? 'both' : hasGoogle ? 'google' : 'password';

      return {
        id: fbUser.uid,
        username,
        email: fbUser.email || '',
        displayName: fbUser.displayName || username,
        avatarUrl: fbUser.photoURL || undefined,
        authProvider,
        createdAt: fbUser.metadata.creationTime
          ? new Date(fbUser.metadata.creationTime).toISOString()
          : new Date().toISOString(),
      };
    };

    const unsubscribeAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (!isMounted) return;

      const hasGoogle = Boolean(
        fbUser?.providerData.some((p) => p.providerId === 'google.com')
      );
      if (!fbUser || (!fbUser.emailVerified && !hasGoogle)) {
        setSignedInAdminUser(null);
        signedInAdminUserRef.current = null;
        setAccessedUser(null);
        adminModeRef.current = 'personal';
        setAdminMode('personal');
        setAuthUser(null);
        setAuthToken(null);
        resetAllSessionState();
        if (window.location.pathname !== '/login') {
          window.history.replaceState(null, '', '/login');
        }
        setAuthChecking(false);
        return;
      }

      const isAdmin = isVerifiedAdminSession(fbUser);
      let token = `firebase_${fbUser.uid}`;
      try {
        token = await fbUser.getIdToken(!isOfflineNow() && isAdmin);
      } catch {
        try {
          token = await fbUser.getIdToken(false);
        } catch {
          // Offline fallback token
        }
      }
      if (!isMounted) return;

      const mapped = toAuthUser(fbUser);
      if (isAdmin) {
        const sameAdminAlreadyActive = signedInAdminUserRef.current?.id === mapped.id;
        setSignedInAdminUser(mapped);
        signedInAdminUserRef.current = mapped;
        if (sameAdminAlreadyActive) {
          setAuthToken(token);
          setAuthChecking(false);
          return;
        }
        adminModeRef.current = 'console';
        setAdminMode('console');
        setAccessedUser(null);
      } else {
        setSignedInAdminUser(null);
        signedInAdminUserRef.current = null;
        setAccessedUser(null);
        adminModeRef.current = 'personal';
        setAdminMode('personal');
      }
      await hydrateAuthenticatedSession(mapped, token, mapped.username);
    });

    return () => {
      isMounted = false;
      unsubscribeAuth();
      if (cloudUnsubscribeRef.current) {
        cloudUnsubscribeRef.current();
        cloudUnsubscribeRef.current = null;
      }
      clearPendingTimers();
    };
  }, [clearPendingTimers, hydrateAuthenticatedSession, resetAllSessionState]);

  // Online / offline / visibility / unload auto-sync listeners
  useEffect(() => {
    const syncOnReconnect = () => {
      if (isOfflineNow()) return;
      const uid = activeSessionUidRef.current;
      void (async () => {
        await setFirestoreNetworkEnabled(true);
        if (activeSessionUidRef.current !== uid) return;
        if (uid) {
          await flushPendingCloudMutations(uid);
          if (
            activeSessionUidRef.current === uid &&
            isSessionHydratedRef.current &&
            !cloudUnsubscribeRef.current &&
            !isOfflineNow()
          ) {
            attachCloudListeners(uid);
          }
        } else {
          setSyncStateDirect({
            state: 'synced',
            pendingCount: 0,
            lastSyncedAt: new Date().toISOString(),
            lastError: null,
          });
        }
        void fetchLatestAppRelease().catch(() => undefined);
      })();
    };

    const handleOffline = () => {
      const uid = activeSessionUidRef.current;
      if (cloudUnsubscribeRef.current) {
        cloudUnsubscribeRef.current();
        cloudUnsubscribeRef.current = null;
      }
      void setFirestoreNetworkEnabled(false);
      setSyncStateDirect({ state: 'offline', lastError: null });
      if (uid) {
        void refreshPendingSyncCount(uid);
      }
    };

    const handlePageHide = () => {
      if (cloudUnsubscribeRef.current) {
        cloudUnsubscribeRef.current();
        cloudUnsubscribeRef.current = null;
      }
    };

    const handlePageShow = () => {
      syncOnReconnect();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncOnReconnect();
      }
    };

    const intervalId = window.setInterval(() => {
      if (!isOfflineNow() && activeSessionUidRef.current) {
        void getOfflineMutationQueue(activeSessionUidRef.current)
          .then((q) => {
            if (q.length > 0 && activeSessionUidRef.current) {
              void flushPendingCloudMutations(activeSessionUidRef.current);
            }
          })
          .catch(() => undefined);
      }
    }, 15000);

    window.addEventListener('online', syncOnReconnect);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('online', syncOnReconnect);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [attachCloudListeners]);

  // Verify Firebase Auth session on navigation or tab changes
  useEffect(() => {
    const verifyPrivateSession = () => {
      const current = auth.currentUser;
      const hasGoogle = Boolean(
        current?.providerData.some((p) => p.providerId === 'google.com')
      );
      if (!authChecking && (!current || (!current.emailVerified && !hasGoogle))) {
        setAuthUser(null);
        setAuthToken(null);
        resetAllSessionState();
        if (window.location.pathname !== '/login') {
          window.history.replaceState(null, '', '/login');
        }
      }
    };

    verifyPrivateSession();
    window.addEventListener('popstate', verifyPrivateSession);
    return () => {
      window.removeEventListener('popstate', verifyPrivateSession);
    };
  }, [activeTab, authChecking, resetAllSessionState]);

  // Apply selected theme CSS attributes & lightweight pre-login CSS theme hint
  useEffect(() => {
    try {
      localStorage.setItem('habit_theme', theme);
    } catch {
      // ignore storage errors
    }
    document.documentElement.setAttribute('data-theme', theme);
    document.body.style.backgroundColor = activeThemeObj.bg;
  }, [theme, activeThemeObj.bg]);

  const buildCurrentSnapshotPayload = useCallback(() => {
    const uid = authUser?.id;
    if (!uid) return null;
    const baseProfile = cloudProfileRef.current || {
      uid,
      username: authUser.username,
      displayName: userData?.displayName || authUser.displayName || authUser.username,
      firstName: userData?.firstName,
      lastName: userData?.lastName,
      email: authUser.email,
      dob: userData?.dob,
      gender: userData?.gender,
      height: userData?.height,
      heightUnit: userData?.heightUnit || 'cm',
      weight: userData?.weight,
      weightUnit: userData?.weightUnit || 'kg',
      avatarUrl: userData?.avatarUrl || authUser.avatarUrl,
      authProvider: authUser.authProvider,
      isProfileCreated: Boolean(userData?.isProfileCreated),
      onboardingCompleted: Boolean(userData?.onboardingCompleted),
      accountCreatedAt: authUser.createdAt || new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const nextProfile: CloudUserProfile = {
      ...baseProfile,
      displayName: userData?.displayName ?? baseProfile.displayName,
      firstName: userData?.firstName ?? baseProfile.firstName,
      lastName: userData?.lastName ?? baseProfile.lastName,
      dob: userData?.dob ?? baseProfile.dob,
      gender: userData?.gender ?? baseProfile.gender,
      height: userData?.height ?? baseProfile.height,
      heightUnit: userData?.heightUnit ?? baseProfile.heightUnit,
      weight: userData?.weight ?? baseProfile.weight,
      weightUnit: userData?.weightUnit ?? baseProfile.weightUnit,
      avatarUrl: userData?.avatarUrl ?? baseProfile.avatarUrl,
      isProfileCreated: userData?.isProfileCreated ?? baseProfile.isProfileCreated,
      onboardingCompleted: userData?.onboardingCompleted ?? baseProfile.onboardingCompleted,
      updatedAt: new Date().toISOString(),
    };

    cloudProfileRef.current = nextProfile;

    return {
      userDocId: getUserDocId(uid),
      profile: nextProfile,
      tasks,
      completions,
      reminders,
      workouts,
      bodyMeasurements,
      breakSettings,
      preferences: {
        selectedTheme: theme,
        selectedLanguage: language,
        selectedBadgeAnimation: badgeAnimationStyle,
        alarmTone: alarmSoundId,
        customRingtoneName: userData?.customRingtoneName ?? null,
        customRingtoneData: userData?.customRingtoneData ?? cloudPrefsRef.current.customRingtoneData ?? null,
        onboardingCompleted: Boolean(
          userData?.onboardingCompleted ?? cloudPrefsRef.current.onboardingCompleted
        ),
      },
      rankingStats: cloudRankingStats,
      achievements: [],
    };
  }, [
    authUser,
    userData,
    tasks,
    completions,
    reminders,
    workouts,
    bodyMeasurements,
    breakSettings,
    cloudRankingStats,
    theme,
    language,
    badgeAnimationStyle,
    alarmSoundId,
  ]);

  // Continuously persist authenticated user state to UID-scoped IndexedDB/localStorage snapshot
  useEffect(() => {
    const uid = authUser?.id;
    if (
      !uid ||
      !isSessionHydratedRef.current ||
      activeSessionUidRef.current !== uid ||
      adminModeRef.current === 'impersonating'
    ) {
      return;
    }

    const flushSnapshot = () => {
      const payload = buildCurrentSnapshotPayload();
      if (!payload) return;
      void saveOfflineSnapshot(uid, payload);
    };

    const timer = setTimeout(flushSnapshot, 120);

    const handlePageExit = () => {
      flushSnapshot();
    };
    window.addEventListener('pagehide', handlePageExit);
    window.addEventListener('beforeunload', handlePageExit);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('pagehide', handlePageExit);
      window.removeEventListener('beforeunload', handlePageExit);
    };
  }, [authUser, buildCurrentSnapshotPayload]);

  const lastPublishedLeaderboardSigRef = useRef<string>('');

  const rankingSummary = useMemo(
    () =>
      calculateRankingState(
        tasks,
        completions,
        cloudRankingStats ?? { longestStreak: 0, unlockedBadges: {} },
        breakSettings
      ),
    [tasks, completions, cloudRankingStats, breakSettings]
  );

  // Keep Firestore rankingStats (rank, streak, badges) & milestone achievements synchronized on every relevant state or day change
  useEffect(() => {
    const uid = authUser?.id;
    if (!uid || sessionLoading || !isSessionHydratedRef.current || activeSessionUidRef.current !== uid) {
      return;
    }

    const { totalCompletedDays, lastCompletedDate } = computeCompletionStats(completions);
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const mergedBadges = {
      ...(cloudRankingStats?.unlockedBadges || {}),
      ...rankingSummary.unlockedBadges,
    };
    const mergedLongest = Math.max(
      cloudRankingStats?.longestStreak || 0,
      rankingSummary.longestStreak
    );
    const eliteDate =
      cloudRankingStats?.eliteAchievedDate ||
      (rankingSummary.eliteAchieved ? todayStr : undefined);

    const desiredStats: CloudRankingStats = {
      currentStreak: rankingSummary.currentStreak,
      longestStreak: mergedLongest,
      rankPoints: rankingSummary.rankPoints,
      currentRank: rankingSummary.currentRank?.id || '',
      totalCompletedDays,
      lastCompletedDate,
      unlockedBadges: mergedBadges,
      ...(eliteDate ? { eliteAchievedDate: eliteDate } : {}),
    };

    const currentBadges = cloudRankingStats?.unlockedBadges || {};
    const badgesMatch =
      Object.keys(mergedBadges).length === Object.keys(currentBadges).length &&
      Object.keys(mergedBadges).every((k) => currentBadges[k] === mergedBadges[k]);

    const statsChanged =
      !cloudRankingStats ||
      cloudRankingStats.currentStreak !== desiredStats.currentStreak ||
      cloudRankingStats.longestStreak !== desiredStats.longestStreak ||
      cloudRankingStats.rankPoints !== desiredStats.rankPoints ||
      (cloudRankingStats.currentRank || '') !== desiredStats.currentRank ||
      cloudRankingStats.totalCompletedDays !== desiredStats.totalCompletedDays ||
      (cloudRankingStats.lastCompletedDate || '') !== desiredStats.lastCompletedDate ||
      (cloudRankingStats.eliteAchievedDate || '') !== (desiredStats.eliteAchievedDate || '') ||
      !badgesMatch;

    if (statsChanged) {
      setCloudRankingStats(desiredStats);
      void enqueueAndSyncCloudMutation(
        uid,
        `ranking_stats_${uid}`,
        'Sync rank & streak progress',
        'ranking_stats',
        desiredStats
      );
    }

    const publicUsername = (authUser?.username || userData?.username || 'user').replace(/^@+/, '');
    const lbSig = `${uid}|${publicUsername}|${desiredStats.currentRank}|${desiredStats.rankPoints}|${desiredStats.currentStreak}|${desiredStats.longestStreak}|${Object.keys(desiredStats.unlockedBadges).length}`;
    if (lastPublishedLeaderboardSigRef.current !== lbSig) {
      lastPublishedLeaderboardSigRef.current = lbSig;
      void syncPublicLeaderboardEntry(uid, {
        username: publicUsername,
        currentRank: desiredStats.currentRank,
        rankPoints: desiredStats.rankPoints,
        currentStreak: desiredStats.currentStreak,
        longestStreak: desiredStats.longestStreak,
        unlockedBadgeCount: Object.keys(desiredStats.unlockedBadges).length,
      });
    }

    const completedRemindersCount = reminders.filter((r) => Boolean(r.completed)).length;
    const metrics = computeActivityAnalytics({
      tasks,
      completions,
      workouts,
      reminders,
      completedRemindersCount,
      breakSettings,
      rankingStats: desiredStats,
    });
    void syncUnlockedAchievements({
      uid,
      metrics,
      animationType: badgeAnimationStyle,
    });
  }, [
    authUser?.id,
    authUser?.username,
    userData?.username,
    sessionLoading,
    tasks,
    completions,
    workouts,
    reminders,
    breakSettings,
    badgeAnimationStyle,
    rankingSummary,
    cloudRankingStats,
  ]);

  // Update break-day settings locally + Firestore cloud sync + activity log
  const handleUpdateBreakSettings = (next: BreakSettings) => {
    const clean: BreakSettings = {
      sundayBreakEnabled: Boolean(next.sundayBreakEnabled),
      breakDates: sanitizeBreakDates(next.breakDates || []),
    };
    setBreakSettings(clean);
    const uid = authUserRef.current?.id;
    if (!uid) return;

    void enqueueAndSyncCloudMutation(
      uid,
      `settings_break_days_${uid}`,
      'Update break-day settings',
      'settings_break_days',
      clean
    );

    void logUserActivity({
      uid,
      activityType: 'settings_changed',
      description: 'Updated break-day settings',
      metadata: {
        sundayBreakEnabled: clean.sundayBreakEnabled,
        monthlyBreakCount: clean.breakDates.length,
      },
    });
  };

  // Habit CRUD (local + Firestore cloud persistence) + activity log
  const handleAddTask = (title: string = 'New Task', isStarred: boolean = false) => {
    const uid = authUserRef.current?.id;
    const newId = createDocId('hab');
    const cleanTitle = title.trim() || 'New Task';

    const newTask: Task = {
      id: newId,
      uid: uid || '',
      title: cleanTitle,
      isStarred,
      createdAt: new Date().toISOString(),
    };

    setTasks((prev) =>
      [...prev, newTask].sort((a, b) => Number(Boolean(b.isStarred)) - Number(Boolean(a.isStarred)))
    );

    if (uid) {
      void enqueueAndSyncCloudMutation(
        uid,
        `habit_${newId}`,
        `Create habit "${cleanTitle}"`,
        'habit_create',
        { task: newTask }
      );
      void logUserActivity({
        uid,
        activityType: 'habit_created',
        description: `Created habit "${cleanTitle}"`,
        metadata: { starred: isStarred },
      });
    }
    return newId;
  };

  const handleUpdateTask = (id: string, title: string) => {
    setTasks((prev) => {
      const next = prev.map((t) => (t.id === id ? { ...t, title } : t));
      tasksRef.current = next;
      return next;
    });
    const uid = authUserRef.current?.id;
    if (!uid) return;

    if (habitEditTimersRef.current[id]) {
      clearTimeout(habitEditTimersRef.current[id]);
    }
    habitEditTimersRef.current[id] = setTimeout(() => {
      delete habitEditTimersRef.current[id];
      const cleanTitle = title.trim() || 'Task';
      const currentTask = tasksRef.current.find((t) => t.id === id) || {
        id,
        uid,
        title: cleanTitle,
        isStarred: false,
      };
      void enqueueAndSyncCloudMutation(
        uid,
        `habit_${id}`,
        `Update habit "${cleanTitle}"`,
        'habit_update_title',
        { habitId: id, task: { ...currentTask, title: cleanTitle } }
      );
      void logUserActivity({
        uid,
        activityType: 'habit_edited',
        description: `Updated habit "${cleanTitle}"`,
      });
    }, 450);
  };

  // Remove habit while preserving historical completion stats
  const handleDeleteTask = (id: string) => {
    const removedTask = tasksRef.current.find((t) => t.id === id) || tasks.find((t) => t.id === id);
    setTasks((prev) => prev.filter((t) => t.id !== id));

    const uid = authUserRef.current?.id;
    if (!uid) return;
    if (habitEditTimersRef.current[id]) {
      clearTimeout(habitEditTimersRef.current[id]);
      delete habitEditTimersRef.current[id];
    }

    void enqueueAndSyncCloudMutation(
      uid,
      `habit_archive_${id}`,
      `Archive habit "${removedTask?.title || id}"`,
      'habit_archive',
      { habitId: id, task: removedTask, title: removedTask?.title || 'Habit' }
    );

    void logUserActivity({
      uid,
      activityType: 'habit_archived',
      description: `Archived habit "${removedTask?.title || id}"`,
    });
  };

  const parseReminderTimestamp = useCallback((dateStr?: string, timeStr?: string): number => {
    if (!dateStr) return NaN;
    const dateParts = dateStr.trim().split('-').map(Number);
    if (dateParts.length !== 3 || dateParts.some((n) => !Number.isFinite(n))) {
      return NaN;
    }
    const [year, month, day] = dateParts;
    const timeParts = (timeStr || '00:00').trim().split(':').map(Number);
    const hour = Number.isFinite(timeParts[0]) ? timeParts[0] : 0;
    const minute = Number.isFinite(timeParts[1]) ? timeParts[1] : 0;
    return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
  }, []);

  const showWebReminderNotification = useCallback(async (reminder: Reminder) => {
    if (Capacitor.isNativePlatform()) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const bodyText = reminder.text || reminder.taskName || 'Time for your scheduled task!';
    const baseOptions: NotificationOptions = {
      body: bodyText,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: reminder.id,
      requireInteraction: true,
    };

    try {
      if ('serviceWorker' in navigator) {
        const reg = await Promise.race<ServiceWorkerRegistration | null>([
          navigator.serviceWorker.getRegistration().then((r) => r || null),
          new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 350)),
        ]);
        const activeReg =
          reg ||
          (await Promise.race<ServiceWorkerRegistration | null>([
            navigator.serviceWorker.ready,
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 400)),
          ]));

        if (activeReg && typeof activeReg.showNotification === 'function') {
          await activeReg.showNotification('TaskMaster Reminder', {
            ...baseOptions,
            vibrate: [300, 150, 300],
            renotify: true,
          } as NotificationOptions);
          return;
        }
      }
    } catch (swErr) {
      console.warn('ServiceWorker notification fallback to Notification API:', swErr);
    }

    try {
      const n = new Notification('TaskMaster Reminder', baseOptions);
      n.onclick = () => {
        try {
          window.focus();
          n.close();
        } catch {
          // Ignore focus errors
        }
      };
    } catch (err) {
      console.warn('Web Notification API failed:', err);
    }
  }, []);

  useEffect(() => {
    const unlockAudio = () => {
      void unlockAudioContext();
      document.removeEventListener('click', unlockAudio);
      document.removeEventListener('touchstart', unlockAudio);
      document.removeEventListener('keydown', unlockAudio);
    };

    document.addEventListener('click', unlockAudio);
    document.addEventListener('touchstart', unlockAudio);
    document.addEventListener('keydown', unlockAudio);

    return () => {
      document.removeEventListener('click', unlockAudio);
      document.removeEventListener('touchstart', unlockAudio);
      document.removeEventListener('keydown', unlockAudio);
    };
  }, []);

  const cancelNotification = useCallback(async (id: string) => {
    if (!Capacitor.isNativePlatform()) {
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && typeof reg.getNotifications === 'function') {
            const existing = await reg.getNotifications({ tag: id });
            existing.forEach((n) => n.close());
          }
        }
      } catch {
        // Ignore web notification cleanup errors
      }
      return;
    }
    try {
      const numericId = Math.abs(
        id.split('').reduce((a, b) => {
          a = (a << 5) - a + b.charCodeAt(0);
          return a & a;
        }, 0)
      );
      await LocalNotifications.cancel({ notifications: [{ id: numericId }] });
    } catch (e) {
      console.warn('Failed to cancel local notification:', e);
    }
  }, []);

  const scheduleNotification = useCallback(
    async (reminder: Reminder) => {
      if (!reminder.date || !reminder.time) return;

      const reminderTime = parseReminderTimestamp(reminder.date, reminder.time);
      if (!Number.isFinite(reminderTime) || reminderTime <= Date.now()) return;

      if (Capacitor.isNativePlatform()) {
        try {
          const permStatus = await LocalNotifications.checkPermissions();
          if (permStatus.display !== 'granted') {
            return;
          }

          const numericId = Math.abs(
            reminder.id.split('').reduce((a: number, b: string) => {
              a = (a << 5) - a + b.charCodeAt(0);
              return a & a;
            }, 0)
          );

          await LocalNotifications.schedule({
            notifications: [
              {
                title: 'TaskMaster Reminder',
                body: reminder.text || reminder.taskName || 'Time for your task!',
                id: numericId,
                schedule: { at: new Date(reminderTime), allowWhileIdle: true },
                sound: 'beep.wav',
                channelId: 'alarm_channel',
                actionTypeId: 'ALARM_ACTIONS',
                extra: null,
              },
            ],
          });
        } catch (e) {
          console.warn('Capacitor LocalNotifications failed:', e);
        }
      } else {
        try {
          if (!('Notification' in window)) return;
          if (Notification.permission !== 'granted') return;

          if ('serviceWorker' in navigator) {
            const registration = await Promise.race<ServiceWorkerRegistration | null>([
              navigator.serviceWorker.ready,
              new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 500)),
            ]);
            if (
              registration &&
              'showTrigger' in Notification.prototype &&
              'TimestampTrigger' in window
            ) {
              const soundUrl =
                ALARM_SOUNDS.find((s) => s.id === alarmSoundId)?.url || ALARM_SOUNDS[0].url;
              const TimestampTriggerCtor = (
                window as Window & { TimestampTrigger?: new (timestamp: number) => unknown }
              ).TimestampTrigger;
              const notificationOptions: NotificationOptions & {
                sound?: string;
                showTrigger?: unknown;
              } = {
                body: reminder.text || reminder.taskName || 'Time for your scheduled task!',
                icon: '/pwa-192x192.png',
                badge: '/pwa-192x192.png',
                tag: reminder.id,
                requireInteraction: true,
                sound: soundUrl,
                ...(TimestampTriggerCtor
                  ? { showTrigger: new TimestampTriggerCtor(reminderTime) }
                  : {}),
              };
              await registration.showNotification('TaskMaster Reminder', notificationOptions);
            }
          }
        } catch (err) {
          console.error('Failed to schedule text notification', err);
        }
      }
    },
    [alarmSoundId, parseReminderTimestamp]
  );

  // Dismiss alarm and persist completion/notified state locally & to Firestore
  const dismissAlarm = (completeTask: boolean = false) => {
    stopAllAlarmAudio();

    const targets = activeAlarms.length > 0 ? activeAlarms : activeAlarm ? [activeAlarm] : [];
    const targetIds = targets.map((a) => a.id);
    const uid = authUserRef.current?.id;

    targetIds.forEach((id) => void cancelNotification(id));

    if (completeTask) {
      setReminders((prev) =>
        prev.map((r) => (targetIds.includes(r.id) ? { ...r, completed: true, notified: true } : r))
      );
      if (uid) {
        targets.forEach((target) => {
          void enqueueAndSyncCloudMutation(
            uid,
            `reminder_${target.id}`,
            `Complete reminder "${target.text || target.taskName || 'Reminder'}"`,
            'reminder_toggle',
            { reminder: { ...target, completed: true, notified: true } }
          );
          void logUserActivity({
            uid,
            activityType: 'reminder_completed',
            description: `Completed reminder "${target.text || target.taskName || 'Reminder'}"`,
          });
        });
      }
      targetIds.forEach((id) => scheduleAutoDeleteReminder(id));
    } else {
      setReminders((prev) =>
        prev.map((r) => (targetIds.includes(r.id) ? { ...r, notified: true } : r))
      );
      if (uid) {
        targets.forEach((target) => {
          void enqueueAndSyncCloudMutation(
            uid,
            `reminder_${target.id}`,
            `Dismiss reminder "${target.text || target.taskName || 'Reminder'}"`,
            'reminder_toggle',
            { reminder: { ...target, notified: true } }
          );
        });
      }
    }

    setActiveAlarms([]);
  };

  useEffect(() => {
    void requestPersistentStorage();
    try {
      const updateSW = registerSW({
        immediate: true,
        onNeedRefresh() {
          setSwUpdateReady(true);
        },
        onOfflineReady() {
          // Offline cache ready
        },
      });
      updateSWRef.current = updateSW;
    } catch (err) {
      console.error('SW registration failed', err);
    }

    let listenerHandle: any = null;
    (async () => {
      try {
        await configureNativeAlarmChannel();

        listenerHandle = await LocalNotifications.addListener(
          'localNotificationActionPerformed',
          (notificationAction: any) => {
            const numericId = notificationAction.notification.id;
            const actionId = notificationAction.actionId;
            const uid = authUserRef.current?.id;

            const reminder = remindersRef.current.find((r) => {
              const id = Math.abs(
                r.id.split('').reduce((a: number, b: string) => {
                  a = (a << 5) - a + b.charCodeAt(0);
                  return a & a;
                }, 0)
              );
              return id === numericId;
            });

            if (!reminder || reminder.completed) return;

            if (actionId === 'dismiss') {
              const updated = { ...reminder, completed: true, notified: true };
              setReminders((prev) => prev.map((r) => (r.id === reminder.id ? updated : r)));
              if (uid) {
                void enqueueAndSyncCloudMutation(
                  uid,
                  `reminder_${reminder.id}`,
                  `Complete reminder "${reminder.text || reminder.taskName || 'Reminder'}"`,
                  'reminder_toggle',
                  { reminder: updated }
                );
                void logUserActivity({
                  uid,
                  activityType: 'reminder_completed',
                  description: `Completed reminder "${reminder.text || reminder.taskName || 'Reminder'}"`,
                });
              }
              scheduleAutoDeleteReminder(reminder.id);
            } else if (actionId === 'snooze') {
              const now = new Date();
              const snoozeTime = new Date(now.getTime() + 10 * 60000);
              const newDate = format(snoozeTime, 'yyyy-MM-dd');
              const newTime = format(snoozeTime, 'HH:mm');
              const updatedReminder = {
                ...reminder,
                date: newDate,
                time: newTime,
                notified: false,
              };

              setReminders((prev) => prev.map((r) => (r.id === reminder.id ? updatedReminder : r)));
              if (uid) {
                void enqueueAndSyncCloudMutation(
                  uid,
                  `reminder_${reminder.id}`,
                  `Snooze reminder "${reminder.text || reminder.taskName || 'Reminder'}"`,
                  'reminder_update',
                  { reminder: updatedReminder }
                );
              }
              setTimeout(() => {
                void scheduleNotification(updatedReminder);
              }, 100);
            } else {
              setActiveAlarms((alarms) =>
                alarms.some((a) => a.id === reminder.id) ? alarms : [...alarms, reminder]
              );
            }
          }
        );
      } catch (e) {
        console.warn('Capacitor LocalNotifications listener failed:', e);
      }
    })();

    return () => {
      if (listenerHandle && typeof listenerHandle.remove === 'function') {
        listenerHandle.remove();
      }
    };
  }, [scheduleNotification]);

  const checkDueReminders = useCallback(() => {
    const now = Date.now();
    const dueReminders = remindersRef.current.filter((reminder) => {
      if (reminder.completed || reminder.notified || !reminder.date || !reminder.time) {
        return false;
      }
      const reminderTime = parseReminderTimestamp(reminder.date, reminder.time);
      return Number.isFinite(reminderTime) && now - reminderTime >= 0;
    });

    if (dueReminders.length === 0) return;

    const dueIds = new Set(dueReminders.map((r) => r.id));
    remindersRef.current = remindersRef.current.map((reminder) =>
      dueIds.has(reminder.id) ? { ...reminder, notified: true } : reminder
    );
    setReminders((prev) =>
      prev.map((reminder) =>
        dueIds.has(reminder.id) ? { ...reminder, notified: true } : reminder
      )
    );

    if (!activeAudioRef.current) {
      try {
        activeAudioRef.current = playAlarmSound(alarmSoundId, true);
      } catch (e) {
        console.warn('Failed to start alarm sound:', e);
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate([300, 150, 300, 150, 300]);
      } catch {
        // Ignore vibrate failures
      }
    }

    setActiveAlarms((alarms) => {
      const next = [...alarms];
      dueReminders.forEach((reminder) => {
        if (!next.some((a) => a.id === reminder.id)) {
          next.push(reminder);
        }
      });
      return next;
    });

    dueReminders.forEach((reminder) => {
      void showWebReminderNotification(reminder);
    });
  }, [alarmSoundId, parseReminderTimestamp, showWebReminderNotification]);

  // Exact-time timeout scheduler for upcoming reminders (next 24h)
  useEffect(() => {
    const timers: number[] = [];
    const now = Date.now();
    const horizonMs = 24 * 60 * 60 * 1000;
    let hasImmediateDue = false;

    reminders.forEach((reminder) => {
      if (reminder.completed || reminder.notified || !reminder.date || !reminder.time) {
        return;
      }
      const targetMs = parseReminderTimestamp(reminder.date, reminder.time);
      if (!Number.isFinite(targetMs)) return;
      const delay = targetMs - now;
      if (delay <= 0) {
        hasImmediateDue = true;
      } else if (delay <= horizonMs) {
        timers.push(
          window.setTimeout(() => {
            checkDueReminders();
          }, delay + 50)
        );
      }
    });

    if (hasImmediateDue) {
      checkDueReminders();
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [reminders, parseReminderTimestamp, checkDueReminders]);

  // Background Web Worker + fallback interval + visibility/focus trigger
  useEffect(() => {
    let worker: Worker | null = null;
    try {
      worker = new Worker('/worker.js');
      worker.onerror = () => undefined;
      worker.onmessage = () => {
        checkDueReminders();
      };
      worker.postMessage({ command: 'start' });
    } catch {
      worker = null;
    }

    checkDueReminders();
    const fallbackInterval = window.setInterval(() => {
      checkDueReminders();
    }, 3000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        checkDueReminders();
      }
    };
    window.addEventListener('focus', checkDueReminders);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      if (worker) {
        worker.postMessage({ command: 'stop' });
        worker.terminate();
      }
      window.clearInterval(fallbackInterval);
      window.removeEventListener('focus', checkDueReminders);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [checkDueReminders]);

  const handleToggle = (taskId: string, dateStr: string) => {
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    if (dateStr !== todayStr || isBreakDay(dateStr, breakSettings)) return;

    const uid = authUserRef.current?.id;
    const isCompleted = !completions[taskId]?.[dateStr];
    const targetTask = tasks.find((t) => t.id === taskId);

    const newCompletions: Completions = {
      ...completions,
      [taskId]: {
        ...(completions[taskId] || {}),
        [dateStr]: isCompleted,
      },
    };

    setCompletions(newCompletions);

    const prevRanking = calculateRankingState(
      tasks,
      completions,
      cloudRankingStats ?? { longestStreak: 0, unlockedBadges: {} },
      breakSettings
    );
    const nextRanking = calculateRankingState(
      tasks,
      newCompletions,
      cloudRankingStats ?? { longestStreak: 0, unlockedBadges: {} },
      breakSettings
    );

    const newlyUnlocked = RANK_TIERS.filter(
      (tier) =>
        Boolean(nextRanking.unlockedBadges[tier.id]) &&
        !prevRanking.unlockedBadges[tier.id]
    );
    const prevRankIdx = prevRanking.currentRank
      ? RANK_TIERS.findIndex((t) => t.id === prevRanking.currentRank!.id)
      : -1;
    const nextRankIdx = nextRanking.currentRank
      ? RANK_TIERS.findIndex((t) => t.id === nextRanking.currentRank!.id)
      : -1;
    const rankIncreased =
      isCompleted && nextRankIdx > prevRankIdx && nextRanking.currentRank !== null;

    const { totalCompletedDays, lastCompletedDate } = computeCompletionStats(newCompletions);
    const mergedBadges = {
      ...(cloudRankingStats?.unlockedBadges || {}),
      ...nextRanking.unlockedBadges,
    };
    const mergedLongest = Math.max(
      cloudRankingStats?.longestStreak || 0,
      nextRanking.longestStreak
    );
    const eliteDate =
      cloudRankingStats?.eliteAchievedDate ||
      (nextRanking.eliteAchieved ? todayStr : undefined);

    const nextRankingStats: CloudRankingStats = {
      currentStreak: nextRanking.currentStreak,
      longestStreak: mergedLongest,
      rankPoints: nextRanking.rankPoints,
      currentRank: nextRanking.currentRank?.id || '',
      totalCompletedDays,
      lastCompletedDate,
      unlockedBadges: mergedBadges,
      eliteAchievedDate: eliteDate,
    };

    setCloudRankingStats(nextRankingStats);

    if (uid) {
      void enqueueAndSyncCloudMutation(
        uid,
        `completion_${taskId}`,
        `Sync habit completion`,
        'habit_completion',
        { habitId: taskId, dates: newCompletions[taskId] || {} }
      );
      void enqueueAndSyncCloudMutation(
        uid,
        `ranking_stats_${uid}`,
        `Update streak & rank progress`,
        'ranking_stats',
        nextRankingStats
      );
      void logUserActivity({
        uid,
        activityType: isCompleted ? 'habit_completed' : 'habit_unchecked',
        description: `${isCompleted ? 'Completed' : 'Unchecked'} habit "${targetTask?.title || taskId}" on ${dateStr}`,
        metadata: { completionDate: dateStr, completed: isCompleted },
      });

      if (newlyUnlocked.length > 0) {
        newlyUnlocked.forEach((tier) => {
          void logUserActivity({
            uid,
            activityType: 'badge_unlocked',
            description: `Unlocked ${tier.name} badge`,
            metadata: { rankId: tier.id, points: nextRanking.rankPoints },
          });
        });
      }
      if (rankIncreased && nextRanking.currentRank) {
        void logUserActivity({
          uid,
          activityType: 'rank_unlocked',
          description: `Reached ${nextRanking.currentRank.name} rank`,
          metadata: {
            rankPoints: nextRanking.rankPoints,
            currentStreak: nextRanking.currentStreak,
          },
        });
      }
    }

    if (newlyUnlocked.length > 0 || rankIncreased) {
      const achievedTier =
        newlyUnlocked.length > 0
          ? newlyUnlocked[newlyUnlocked.length - 1]
          : nextRanking.currentRank!;
      setShowCelebration(false);
      setUnlockedBadgeCelebration({
        tier: achievedTier,
        streak: nextRanking.currentStreak,
        rankPoints: nextRanking.rankPoints,
      });
      if (badgeAnimationStyle !== 'cinematic_particle_reveal') {
        playBadgeUnlockSound();
      }
      return;
    }

    if (isCompleted && dateStr === todayStr && tasks.length > 0) {
      const allCompleted = tasks.every((t) => newCompletions[t.id]?.[todayStr]);
      if (allCompleted) {
        setShowCelebration(true);
        playCelebrationSound();

        const duration = 3000;
        const end = Date.now() + duration;

        const frame = () => {
          confetti({
            particleCount: 5,
            angle: 60,
            spread: 55,
            origin: { x: 0 },
            colors: ['#4F8AFB', '#FFD700', '#FF6B6B', '#4CAF50'],
          });
          confetti({
            particleCount: 5,
            angle: 120,
            spread: 55,
            origin: { x: 1 },
            colors: ['#4F8AFB', '#FFD700', '#FF6B6B', '#4CAF50'],
          });

          if (Date.now() < end) {
            requestAnimationFrame(frame);
          }
        };
        frame();

        setTimeout(() => {
          setShowCelebration(false);
          confetti.reset();
        }, 3000);
      }
    }
  };

  const [todayTrigger, setTodayTrigger] = useState(0);
  const [timelineBounds, setTimelineBounds] = useState<{ start: Date; end: Date }>(() => {
    const now = new Date();
    return {
      start: startOfMonth(subMonths(now, 3)),
      end: endOfMonth(addMonths(now, 3)),
    };
  });
  const [monthJumpTarget, setMonthJumpTarget] = useState<{ month: Date; seq: number } | null>(
    null
  );

  const handlePrevMonth = () => {
    setShowTodayHighlight(false);
    const target = startOfMonth(subMonths(currentMonth, 1));
    setCurrentMonth(target);
    setTimelineBounds((bounds) =>
      target < addMonths(bounds.start, 1)
        ? { ...bounds, start: startOfMonth(subMonths(target, 2)) }
        : bounds
    );
    setMonthJumpTarget({ month: target, seq: Date.now() + Math.random() });
  };

  const handleNextMonth = () => {
    setShowTodayHighlight(false);
    const target = startOfMonth(addMonths(currentMonth, 1));
    setCurrentMonth(target);
    setTimelineBounds((bounds) =>
      target > subMonths(bounds.end, 1)
        ? { ...bounds, end: endOfMonth(addMonths(target, 2)) }
        : bounds
    );
    setMonthJumpTarget({ month: target, seq: Date.now() + Math.random() });
  };

  const handleToday = () => {
    const now = new Date();
    setCurrentMonth(now);
    setShowTodayHighlight(true);
    setTimelineBounds((bounds) => {
      let nextStart = bounds.start;
      let nextEnd = bounds.end;
      if (now < addMonths(bounds.start, 1)) nextStart = startOfMonth(subMonths(now, 3));
      if (now > subMonths(bounds.end, 1)) nextEnd = endOfMonth(addMonths(now, 3));
      return nextStart !== bounds.start || nextEnd !== bounds.end
        ? { start: nextStart, end: nextEnd }
        : bounds;
    });
    setTodayTrigger((prev) => prev + 1);
  };

  const handleExtendTimeline = useCallback((direction: 'prev' | 'next') => {
    setTimelineBounds((bounds) => {
      if (direction === 'prev') {
        return { ...bounds, start: startOfMonth(subMonths(bounds.start, 3)) };
      }
      return { ...bounds, end: endOfMonth(addMonths(bounds.end, 3)) };
    });
  }, []);

  const handleVisibleMonthChange = useCallback((visibleDate: Date) => {
    setCurrentMonth((prev) => {
      if (
        prev.getFullYear() === visibleDate.getFullYear() &&
        prev.getMonth() === visibleDate.getMonth()
      ) {
        return prev;
      }
      return startOfMonth(visibleDate);
    });
  }, []);

  // Reminder CRUD (local + Firestore persistence) + activity log
  const handleAddReminder = (text: string, date: string, time: string) => {
    const uid = authUserRef.current?.id;
    const id = createDocId('rem');
    const newReminder: Reminder = {
      id,
      uid: uid || '',
      text,
      date,
      time,
      completed: false,
      notified: false,
    };
    setReminders((prev) => [...prev, newReminder]);
    void scheduleNotification(newReminder);

    if (uid) {
      void enqueueAndSyncCloudMutation(
        uid,
        `reminder_${id}`,
        `Create reminder "${text}"`,
        'reminder_create',
        { reminder: newReminder }
      );
      void logUserActivity({
        uid,
        activityType: 'reminder_created',
        description: `Created reminder "${text}"`,
        metadata: { date, time },
      });
    }
  };

  const handleToggleReminder = (id: string) => {
    if (activeAlarm?.id === id || activeAlarms.some((a) => a.id === id)) {
      stopAllAlarmAudio();
      setActiveAlarms((prev) => prev.filter((a) => a.id !== id));
    }

    if (reminderTimeouts.current[id]) {
      clearTimeout(reminderTimeouts.current[id]);
      delete reminderTimeouts.current[id];
    }

    const target = remindersRef.current.find((r) => r.id === id);
    if (!target) return;
    const isNowCompleted = !target.completed;
    const updatedReminder: Reminder = { ...target, completed: isNowCompleted };
    const uid = authUserRef.current?.id;

    if (isNowCompleted) {
      void cancelNotification(id);
      scheduleAutoDeleteReminder(id);
    } else {
      void scheduleNotification({ ...target, completed: false });
    }

    setReminders((prev) => prev.map((r) => (r.id === id ? updatedReminder : r)));

    if (uid) {
      void enqueueAndSyncCloudMutation(
        uid,
        `reminder_${id}`,
        `Toggle reminder "${target.text || target.taskName || 'Reminder'}"`,
        'reminder_toggle',
        { reminder: updatedReminder }
      );
      if (isNowCompleted) {
        void logUserActivity({
          uid,
          activityType: 'reminder_completed',
          description: `Completed reminder "${target.text || target.taskName || 'Reminder'}"`,
        });
      }
    }
  };

  const handleDeleteReminder = (id: string) => {
    const target = remindersRef.current.find((r) => r.id === id);
    if (reminderTimeouts.current[id]) {
      clearTimeout(reminderTimeouts.current[id]);
      delete reminderTimeouts.current[id];
    }
    void cancelNotification(id);
    setReminders((prev) => prev.filter((r) => r.id !== id));

    const uid = authUserRef.current?.id;
    if (uid) {
      void enqueueAndSyncCloudMutation(
        uid,
        `reminder_delete_${id}`,
        `Delete reminder "${target?.text || target?.taskName || id}"`,
        'reminder_delete',
        { reminderId: id }
      );
      void logUserActivity({
        uid,
        activityType: 'reminder_deleted',
        description: `Deleted reminder "${target?.text || target?.taskName || id}"`,
      });
    }
  };
  handleDeleteReminderRef.current = handleDeleteReminder;

  const handleUpdateReminder = (id: string, text: string, date: string, time: string) => {
    const existing = reminders.find((r) => r.id === id);
    const updatedReminder: Reminder | null = existing
      ? { ...existing, text, date, time, notified: false }
      : null;

    setReminders((prev) =>
      prev.map((r) => {
        if (r.id === id) {
          const next = updatedReminder || { ...r, text, date, time, notified: false };
          void scheduleNotification(next);
          return next;
        }
        return r;
      })
    );

    const uid = authUserRef.current?.id;
    if (uid) {
      if (updatedReminder) {
        void enqueueAndSyncCloudMutation(
          uid,
          `reminder_${id}`,
          `Update reminder "${text}"`,
          'reminder_update',
          { reminder: updatedReminder }
        );
      }
      void logUserActivity({
        uid,
        activityType: 'reminder_edited',
        description: `Updated reminder "${text}"`,
        metadata: { date, time },
      });
    }
  };

  const snoozeAlarm = () => {
    stopAllAlarmAudio();
    const uid = authUserRef.current?.id;

    if (activeAlarm) {
      const id = activeAlarm.id;
      void cancelNotification(id);
      const now = new Date();
      const snoozeTime = new Date(now.getTime() + snoozeDuration * 60000);
      const newDate = format(snoozeTime, 'yyyy-MM-dd');
      const newTime = format(snoozeTime, 'HH:mm');

      const updatedReminder = { ...activeAlarm, date: newDate, time: newTime, notified: false };
      const extraAlarms = activeAlarms.filter((a) => a.id !== id);

      setReminders((prev) =>
        prev.map((r) => {
          if (r.id === id) return updatedReminder;
          if (extraAlarms.some((a) => a.id === r.id)) return { ...r, notified: true };
          return r;
        })
      );

      if (uid) {
        void enqueueAndSyncCloudMutation(
          uid,
          `reminder_${id}`,
          `Snooze reminder "${updatedReminder.text || 'Reminder'}"`,
          'reminder_snooze',
          { reminder: updatedReminder }
        );
        extraAlarms.forEach((extra) => {
          void enqueueAndSyncCloudMutation(
            uid,
            `reminder_${extra.id}`,
            `Acknowledge reminder "${extra.text || 'Reminder'}"`,
            'reminder_toggle',
            { reminder: { ...extra, notified: true } }
          );
        });
      }

      void scheduleNotification(updatedReminder);
    }
    setActiveAlarms([]);
  };

  // Wrapper for WorkoutTracker updates so every workout change syncs cleanly to Firestore + offline queue
  const handleSetWorkouts: React.Dispatch<React.SetStateAction<Workout[]>> = useCallback(
    (action) => {
      const prev = workoutsRef.current;
      const next = typeof action === 'function' ? action(prev) : action;
      workoutsRef.current = next;
      setWorkouts(next);

      const uid = authUserRef.current?.id;
      if (!uid) return;

      const prevById = new Map(prev.map((w) => [w.id, w]));
      const nextById = new Map(next.map((w) => [w.id, w]));

      for (const w of next) {
        const old = prevById.get(w.id);
        if (!old || JSON.stringify(old) !== JSON.stringify(w)) {
          void enqueueAndSyncCloudMutation(
            uid,
            `workout_${w.id}`,
            `Sync workout (${w.date})`,
            old ? 'workout_update' : 'workout_create',
            { workout: w }
          );
        }
      }

      for (const old of prev) {
        if (!nextById.has(old.id)) {
          void enqueueAndSyncCloudMutation(
            uid,
            `workout_delete_${old.id}`,
            `Delete workout (${old.date})`,
            'workout_delete',
            { workoutId: old.id }
          );
        }
      }
    },
    []
  );

  // Workout & Body Measurement activity callbacks
  const handleLogExercise = async (
    date: string,
    exercise: WorkoutExercise,
    _exerciseSourceId: string,
    isUpdate: boolean
  ) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;
    if (!isUpdate) {
      await logUserActivity({
        uid,
        activityType: 'workout_logged',
        description: `Logged exercise "${exercise.name}"`,
        metadata: {
          date,
          sets: exercise.sets,
          reps: exercise.reps,
          weight: exercise.weight || 0,
        },
      });
    }
  };

  const handleToggleExercise = async (
    date: string,
    _workoutId: string,
    completed: boolean,
    exerciseName: string
  ) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;
    if (completed) {
      await logUserActivity({
        uid,
        activityType: 'workout_completed',
        description: `Completed exercise "${exerciseName}"`,
        metadata: { date },
      });
    }
  };

  const handleDeleteExercise = async (
    date: string,
    _workoutId: string,
    exerciseName: string
  ) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;
    await logUserActivity({
      uid,
      activityType: 'workout_deleted',
      description: `Removed exercise "${exerciseName}"`,
      metadata: { date },
    });
  };

  const handleClearDayWorkout = async (date: string, workoutIds: string[]) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;
    await logUserActivity({
      uid,
      activityType: 'workout_deleted',
      description: `Cleared workout log for ${date}`,
      metadata: { count: workoutIds.length },
    });
  };

  const handleSaveExercisePR = async (
    exerciseName: string,
    weight: number,
    reps: number
  ) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;
    await logUserActivity({
      uid,
      activityType: 'workout_pr_updated',
      description: `New PR for "${exerciseName}": ${weight} kg × ${reps} reps`,
      metadata: { weight, reps },
    });
  };

  const handleRefreshBodyMeasurements = useCallback(async () => {
    const uid = authUserRef.current?.id;
    if (!uid || isOfflineNow()) return;
    try {
      const fetched = await fetchCloudBodyMeasurements(uid);
      if (!fetched || activeSessionUidRef.current !== uid) return;
      const queue = await getOfflineMutationQueue(uid);
      const pending = queue
        .filter(
          (op) =>
            op.kind === 'body_measurement_save' ||
            op.kind === 'body_measurement_update_single'
        )
        .map((op) => (op.payload?.entry || op.payload) as BodyMeasurementEntry)
        .filter((e) => e && typeof e.date === 'string' && e.date);
      const byDate = new Map<string, BodyMeasurementEntry>();
      fetched.forEach((e) => byDate.set(e.date, e));
      pending.forEach((e) => byDate.set(e.date, e));
      if (activeSessionUidRef.current === uid) {
        setBodyMeasurements(
          Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date))
        );
      }
    } catch {
      // Ignore transient refresh errors; real-time listener remains active
    }
  }, []);

  const handleSaveBodyMeasurement = async (entry: BodyMeasurementEntry) => {
    const normalizedEntry: BodyMeasurementEntry = {
      ...entry,
      id: entry.date || entry.id,
    };

    const nextList = [
      normalizedEntry,
      ...bodyMeasurements.filter((e) => e.date !== normalizedEntry.date),
    ].sort((a, b) => b.date.localeCompare(a.date));

    setBodyMeasurements((prev) => {
      const remaining = prev.filter((e) => e.date !== normalizedEntry.date);
      return [normalizedEntry, ...remaining].sort((a, b) => b.date.localeCompare(a.date));
    });

    const uid = authUserRef.current?.id;
    if (!uid) {
      throw new Error('Please sign in to save measurements to Firebase.');
    }

    const snapshotPayload = buildCurrentSnapshotPayload();
    if (snapshotPayload) {
      void saveOfflineSnapshot(uid, {
        ...snapshotPayload,
        bodyMeasurements: nextList,
      });
    }

    await enqueueAndSyncCloudMutation(
      uid,
      `measurement_${normalizedEntry.date}`,
      `Save body measurements (${normalizedEntry.date})`,
      'body_measurement_save',
      { entry: normalizedEntry },
      { rethrowErrors: true }
    );

    void logUserActivity({
      uid,
      activityType: 'measurement_added',
      description: `Saved body measurements for ${normalizedEntry.date}`,
      metadata: {
        date: normalizedEntry.date,
        unit: normalizedEntry.unit,
        partsCount: Object.keys(normalizedEntry.measurements || {}).length,
      },
    }).catch(() => undefined);
  };

  const syncProfileMetricsToBodyMeasurements = async (
    weightVal?: string,
    weightUnitVal: 'kg' | 'lbs' = 'kg',
    heightVal?: string,
    heightUnitVal: 'cm' | 'ft' = 'cm',
    baseList?: BodyMeasurementEntry[]
  ) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;
    const parsedWeight = parseFloat(String(weightVal ?? '').trim());
    const parsedHeight = parseFloat(String(heightVal ?? '').trim());
    const canonicalWeight =
      !isNaN(parsedWeight) && parsedWeight > 0
        ? Math.round((weightUnitVal === 'lbs' ? parsedWeight / 2.20462 : parsedWeight) * 10000) /
          10000
        : undefined;
    const canonicalHeight =
      !isNaN(parsedHeight) && parsedHeight > 0
        ? Math.round((heightUnitVal === 'ft' ? parsedHeight * 30.48 : parsedHeight) * 10000) /
          10000
        : undefined;

    if (canonicalWeight === undefined && canonicalHeight === undefined) return;

    const list = baseList ?? bodyMeasurementsRef.current;
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const existingEntry = list.find((e) => e.date === todayStr);
    const nextMeasurements: Record<string, number> = {
      ...(existingEntry?.measurements || {}),
    };
    const nextPrevious: Record<string, number> = {
      ...(existingEntry?.previousMeasurements || {}),
    };

    const findPriorValue = (metricKey: 'bodyWeight' | 'height') => {
      const prior = list
        .filter(
          (e) =>
            e.date !== todayStr &&
            e.measurements &&
            e.measurements[metricKey] !== undefined
        )
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      return prior?.measurements?.[metricKey];
    };

    let changed = false;
    if (canonicalWeight !== undefined) {
      const prevToday = existingEntry?.measurements?.bodyWeight;
      if (prevToday === undefined || Math.abs(prevToday - canonicalWeight) > 0.0001) {
        if (prevToday !== undefined) {
          nextPrevious.bodyWeight = prevToday;
        } else if (nextPrevious.bodyWeight === undefined) {
          const priorVal = findPriorValue('bodyWeight');
          if (priorVal !== undefined) nextPrevious.bodyWeight = priorVal;
        }
        nextMeasurements.bodyWeight = canonicalWeight;
        changed = true;
      }
    }
    if (canonicalHeight !== undefined) {
      const prevToday = existingEntry?.measurements?.height;
      if (prevToday === undefined || Math.abs(prevToday - canonicalHeight) > 0.0001) {
        if (prevToday !== undefined) {
          nextPrevious.height = prevToday;
        } else if (nextPrevious.height === undefined) {
          const priorVal = findPriorValue('height');
          if (priorVal !== undefined) nextPrevious.height = priorVal;
        }
        nextMeasurements.height = canonicalHeight;
        changed = true;
      }
    }

    if (!changed) return;

    const entry: BodyMeasurementEntry = {
      id: existingEntry ? existingEntry.id : todayStr,
      date: todayStr,
      unit: existingEntry?.unit || 'in',
      measurements: nextMeasurements,
      ...(Object.keys(nextPrevious).length > 0 ? { previousMeasurements: nextPrevious } : {}),
      createdAt: existingEntry ? existingEntry.createdAt : new Date().toISOString(),
    };

    try {
      await handleSaveBodyMeasurement(entry);
    } catch {
      // Ignore transient errors; state and offline queue retain latest metrics
    }
  };

  // Profile & Preference updates (local + Firestore persistence) + activity log
  const handleProfileUpdate = (updates: any, options?: { skipMeasurementSync?: boolean }) => {
    setUserData((prev: any) => ({ ...(prev || {}), ...updates }));

    const nextTheme = updates.theme;
    const nextLanguage = updates.language;
    const nextAlarmSound = updates.alarmSound;
    const nextBadgeAnim = updates.badgeAnimation;
    const hasCustomRingtoneField = Object.prototype.hasOwnProperty.call(
      updates,
      'customRingtoneName'
    );
    const hasCustomRingtoneDataField = Object.prototype.hasOwnProperty.call(
      updates,
      'customRingtoneData'
    );

    if (nextTheme !== undefined) setTheme(nextTheme);
    if (nextLanguage !== undefined) setLanguage(nextLanguage);
    if (nextAlarmSound !== undefined) setAlarmSoundId(nextAlarmSound);
    if (nextBadgeAnim !== undefined) setBadgeAnimationStyle(nextBadgeAnim);

    const uid = authUserRef.current?.id;
    if (!uid) return;

    const hasPrefChange =
      nextTheme !== undefined ||
      nextLanguage !== undefined ||
      nextAlarmSound !== undefined ||
      nextBadgeAnim !== undefined ||
      hasCustomRingtoneField ||
      hasCustomRingtoneDataField;

    if (hasPrefChange) {
      const prefPayload: Partial<CloudUserPreferences> = {};
      if (nextTheme !== undefined) prefPayload.selectedTheme = nextTheme;
      if (nextLanguage !== undefined) prefPayload.selectedLanguage = nextLanguage;
      if (nextAlarmSound !== undefined) prefPayload.alarmTone = nextAlarmSound;
      if (nextBadgeAnim !== undefined) prefPayload.selectedBadgeAnimation = nextBadgeAnim;
      if (hasCustomRingtoneField) {
        prefPayload.customRingtoneName = updates.customRingtoneName;
      }
      if (hasCustomRingtoneDataField) {
        prefPayload.customRingtoneData = updates.customRingtoneData;
      }

      cloudPrefsRef.current = {
        ...cloudPrefsRef.current,
        ...prefPayload,
      };

      void enqueueAndSyncCloudMutation(
        uid,
        `settings_preferences_${uid}`,
        'Update app preferences',
        'settings_preferences',
        cloudPrefsRef.current
      );

      void logUserActivity({
        uid,
        activityType: 'settings_changed',
        description: 'Updated app preferences',
        metadata: {
          ...(nextTheme !== undefined ? { theme: nextTheme } : {}),
          ...(nextLanguage !== undefined ? { language: nextLanguage } : {}),
          ...(nextAlarmSound !== undefined ? { alarmTone: nextAlarmSound } : {}),
          ...(nextBadgeAnim !== undefined ? { badgeAnimation: nextBadgeAnim } : {}),
        },
      });
    }

    const profileUpdates: Partial<CloudUserProfile> = {};
    if (updates.displayName !== undefined) profileUpdates.displayName = updates.displayName;
    if (updates.firstName !== undefined) profileUpdates.firstName = updates.firstName;
    if (updates.lastName !== undefined) profileUpdates.lastName = updates.lastName;
    if (updates.dob !== undefined) profileUpdates.dob = updates.dob;
    if (updates.gender !== undefined) profileUpdates.gender = updates.gender;
    if (updates.height !== undefined) profileUpdates.height = updates.height;
    if (updates.heightUnit !== undefined) profileUpdates.heightUnit = updates.heightUnit;
    if (updates.weight !== undefined) profileUpdates.weight = updates.weight;
    if (updates.weightUnit !== undefined) profileUpdates.weightUnit = updates.weightUnit;
    if (updates.avatarUrl !== undefined) profileUpdates.avatarUrl = updates.avatarUrl;
    if (updates.isProfileCreated !== undefined) {
      profileUpdates.isProfileCreated = updates.isProfileCreated;
    }
    if (updates.onboardingCompleted !== undefined) {
      profileUpdates.onboardingCompleted = updates.onboardingCompleted;
    }

    if (Object.keys(profileUpdates).length > 0) {
      if (updates.avatarUrl !== undefined || updates.displayName !== undefined) {
        setAuthUser((prev) =>
          prev
            ? {
                ...prev,
                ...(updates.displayName !== undefined ? { displayName: updates.displayName } : {}),
                ...(updates.avatarUrl !== undefined ? { avatarUrl: updates.avatarUrl } : {}),
              }
            : prev
        );
      }

      const baseProfile: CloudUserProfile = cloudProfileRef.current || {
        uid,
        username: authUserRef.current?.username || userData?.username || 'user',
        displayName: userData?.displayName || authUserRef.current?.displayName || 'User',
        email: authUserRef.current?.email || userData?.email || '',
        authProvider: authUserRef.current?.authProvider || 'password',
        isProfileCreated: Boolean(userData?.isProfileCreated),
        onboardingCompleted: Boolean(userData?.onboardingCompleted),
        accountCreatedAt: authUserRef.current?.createdAt || new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      cloudProfileRef.current = {
        ...baseProfile,
        ...profileUpdates,
        updatedAt: new Date().toISOString(),
      };

      void enqueueAndSyncCloudMutation(
        uid,
        `user_profile_update_${uid}`,
        'Update user profile',
        'user_profile_update',
        { fullProfile: cloudProfileRef.current }
      );
      void logUserActivity({
        uid,
        activityType: 'profile_updated',
        description: 'Updated user profile details',
      });

      if (
        !options?.skipMeasurementSync &&
        (updates.weight !== undefined || updates.height !== undefined)
      ) {
        void syncProfileMetricsToBodyMeasurements(
          'weight' in updates ? updates.weight : userData?.weight,
          updates.weightUnit ?? userData?.weightUnit ?? 'kg',
          'height' in updates ? updates.height : userData?.height,
          updates.heightUnit ?? userData?.heightUnit ?? 'cm'
        );
      }
    }
  };

  const handleSelectBadgeAnimation = (styleId: BadgeAnimationStyleId) => {
    setBadgeAnimationStyle(styleId);
    const uid = authUserRef.current?.id;
    if (!uid) return;
    cloudPrefsRef.current = {
      ...cloudPrefsRef.current,
      selectedBadgeAnimation: styleId,
    };
    void enqueueAndSyncCloudMutation(
      uid,
      `settings_preferences_${uid}`,
      'Update badge animation',
      'settings_preferences',
      cloudPrefsRef.current
    );
    void logUserActivity({
      uid,
      activityType: 'settings_changed',
      description: 'Changed badge reveal animation',
      metadata: { badgeAnimation: styleId },
    });
  };

  const flushPendingWorkspaceChanges = async (targetUid?: string | null) => {
    if (!targetUid) return;
    const pendingHabitIds = Object.keys(habitEditTimersRef.current);
    if (pendingHabitIds.length > 0) {
      for (const id of pendingHabitIds) {
        clearTimeout(habitEditTimersRef.current[id]);
        delete habitEditTimersRef.current[id];
        const task = tasksRef.current.find((t) => t.id === id);
        if (task) {
          const cleanTitle = (task.title || '').trim() || 'Task';
          await enqueueAndSyncCloudMutation(
            targetUid,
            `habit_${id}`,
            `Update habit "${cleanTitle}"`,
            'habit_update_title',
            { habitId: id, task: { ...task, title: cleanTitle } }
          ).catch(() => undefined);
        }
      }
    }
    if (adminModeRef.current !== 'impersonating') {
      const payload = buildCurrentSnapshotPayload();
      if (payload) {
        await saveOfflineSnapshot(targetUid, payload);
      }
    }
    if (!isOfflineNow()) {
      try {
        await flushPendingCloudMutations(targetUid);
      } catch {
        // Best-effort flush before context switch or sign out
      }
    }
  };

  const handleAuthenticated = (user: AuthUser, token: string) => {
    preferredUsernameRef.current = user.username || null;
    const isAdmin = isVerifiedAdminSession(auth.currentUser);
    if (isAdmin) {
      setSignedInAdminUser(user);
      signedInAdminUserRef.current = user;
      adminModeRef.current = 'console';
      setAdminMode('console');
      setAccessedUser(null);
      setAdminAccessError(null);
    } else {
      setSignedInAdminUser(null);
      signedInAdminUserRef.current = null;
      adminModeRef.current = 'personal';
      setAdminMode('personal');
      setAccessedUser(null);
    }
    setAuthUser(user);
    setAuthToken(token);
    setActiveTab('home');
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
    void hydrateAuthenticatedSession(user, token, user.username);
  };

  const handleAccessUserAccount = async (target: AdminUserAccountSummary) => {
    if (!isVerifiedAdminSession(auth.currentUser)) {
      setAdminAccessError('Verified administrator session is required.');
      return;
    }
    setAdminAccessError(null);
    setAccessingUserUid(target.uid);
    try {
      await flushPendingWorkspaceChanges(authUserRef.current?.id);
      const bundle = await loadTargetUserCloudBundleForAdmin(target.uid);
      if (!bundle) {
        setAdminAccessError(
          `Could not open @${target.username}'s account. Check your connection and ensure the updated Firestore rules are published.`
        );
        return;
      }

      resetAllSessionState();
      lastPublishedLeaderboardSigRef.current = '';

      const targetAuthUser: AuthUser = {
        id: target.uid,
        username: target.username,
        email: target.email,
        displayName: target.displayName,
        avatarUrl: target.avatarUrl,
        authProvider: target.authProvider,
        createdAt: target.accountCreatedAt || target.createdAt || new Date().toISOString(),
      };

      const remoteProfile = (bundle.profile || {}) as Partial<CloudUserProfile>;
      const resolvedProfile: CloudUserProfile = {
        uid: target.uid,
        username: remoteProfile.username || target.username || 'user',
        displayName: remoteProfile.displayName || target.displayName || target.username || 'User',
        firstName: remoteProfile.firstName,
        lastName: remoteProfile.lastName,
        email: remoteProfile.email || target.email || '',
        dob: remoteProfile.dob,
        gender: remoteProfile.gender,
        height: remoteProfile.height,
        heightUnit: remoteProfile.heightUnit || 'cm',
        weight: remoteProfile.weight,
        weightUnit: remoteProfile.weightUnit || 'kg',
        avatarUrl: remoteProfile.avatarUrl || target.avatarUrl,
        authProvider: remoteProfile.authProvider || target.authProvider || 'password',
        isProfileCreated: Boolean(remoteProfile.isProfileCreated),
        onboardingCompleted: Boolean(remoteProfile.onboardingCompleted),
        accountCreatedAt: remoteProfile.accountCreatedAt || targetAuthUser.createdAt,
        lastLoginAt: remoteProfile.lastLoginAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const remotePrefs = (bundle.preferences || {}) as Partial<CloudUserPreferences>;
      const resolvedPrefs: CloudUserPreferences = {
        selectedTheme: remotePrefs.selectedTheme || DEFAULT_CLOUD_PREFS.selectedTheme,
        selectedLanguage: remotePrefs.selectedLanguage || DEFAULT_CLOUD_PREFS.selectedLanguage,
        selectedBadgeAnimation:
          remotePrefs.selectedBadgeAnimation || DEFAULT_CLOUD_PREFS.selectedBadgeAnimation,
        alarmTone: remotePrefs.alarmTone || DEFAULT_CLOUD_PREFS.alarmTone,
        customRingtoneName:
          remotePrefs.customRingtoneName !== undefined ? remotePrefs.customRingtoneName : null,
        customRingtoneData:
          remotePrefs.customRingtoneData !== undefined ? remotePrefs.customRingtoneData : null,
        onboardingCompleted: Boolean(
          remotePrefs.onboardingCompleted || resolvedProfile.onboardingCompleted
        ),
      };

      const hydratedBreakSettings: BreakSettings = bundle.breakSettings || DEFAULT_BREAK_SETTINGS;
      const hydratedRankingStats = (bundle.rankingStats as CloudRankingStats | null) || null;

      writeGoalsCache(target.uid, bundle.goals);
      writeAchievementsCache(target.uid, bundle.achievements);
      writeLocalActivity(target.uid, bundle.activities);

      activeSessionUidRef.current = target.uid;
      isSessionHydratedRef.current = true;
      setActiveSyncUid(target.uid);
      cloudProfileRef.current = resolvedProfile;
      cloudPrefsRef.current = resolvedPrefs;

      adminModeRef.current = 'impersonating';
      setAdminMode('impersonating');
      setAccessedUser(target);
      setAuthUser(targetAuthUser);
      setActiveTab('home');

      tasksRef.current = bundle.tasks;
      setTasks(bundle.tasks);
      setCompletions(bundle.completions);
      setReminders(bundle.reminders);
      workoutsRef.current = bundle.workouts;
      setWorkouts(bundle.workouts);
      bodyMeasurementsRef.current = bundle.bodyMeasurements;
      setBodyMeasurements(bundle.bodyMeasurements);
      setBreakSettings(hydratedBreakSettings);
      setCloudRankingStats(hydratedRankingStats);
      setTheme(resolvedPrefs.selectedTheme);
      setLanguage(resolvedPrefs.selectedLanguage);
      setBadgeAnimationStyle(resolvedPrefs.selectedBadgeAnimation);
      setAlarmSoundId(resolvedPrefs.alarmTone);
      setUserData(mapProfileAndPrefsToUserData(resolvedProfile, resolvedPrefs));
      setShowPermissionsSetup(false);
      setShowProfileSetup(false);
      setShowWalkthrough(false);

      if (!isOfflineNow()) {
        attachCloudListeners(target.uid);
      }

      setSyncStateDirect({
        state: 'synced',
        pendingCount: 0,
        lastSyncedAt: new Date().toISOString(),
        lastError: null,
      });
    } finally {
      setAccessingUserUid(null);
    }
  };

  const handleReturnToAdminConsole = async () => {
    const currentTargetUid = authUserRef.current?.id;
    await flushPendingWorkspaceChanges(currentTargetUid);
    resetAllSessionState();
    lastPublishedLeaderboardSigRef.current = '';
    setAccessedUser(null);
    setAdminAccessError(null);
    adminModeRef.current = 'console';
    setAdminMode('console');
    setActiveTab('home');

    const adminAccount = signedInAdminUserRef.current;
    if (adminAccount && authToken) {
      setAuthUser(adminAccount);
      void hydrateAuthenticatedSession(adminAccount, authToken, adminAccount.username);
    }
  };

  const handleSwitchToPersonalWorkspace = () => {
    const adminAccount = signedInAdminUserRef.current;
    if (!adminAccount) return;
    setAccessedUser(null);
    setAdminAccessError(null);
    adminModeRef.current = 'personal';
    setAdminMode('personal');
    setActiveTab('home');
    if (activeSessionUidRef.current !== adminAccount.id && authToken) {
      void hydrateAuthenticatedSession(adminAccount, authToken, adminAccount.username);
    } else if (cloudProfileRef.current) {
      const p = cloudProfileRef.current;
      const needsProfileSetup =
        !p.isProfileCreated || !p.dob || !p.displayName || !p.gender;
      setShowProfileSetup(needsProfileSetup);
      const onboardingDone = Boolean(p.onboardingCompleted || cloudPrefsRef.current.onboardingCompleted);
      if (!walkthroughDismissedInSessionRef.current) {
        setShowWalkthrough(!needsProfileSetup && !onboardingDone);
      }
    }
  };

  const handleLogout = async () => {
    const exitingUid = authUserRef.current?.id;
    const wasImpersonating = adminModeRef.current === 'impersonating';
    const adminUidToClear = signedInAdminUserRef.current?.id;
    await flushPendingWorkspaceChanges(exitingUid);
    try {
      window.localStorage.removeItem('taskmaster_last_uid');
    } catch {
      // Ignore storage errors
    }
    resetAllSessionState();
    setSignedInAdminUser(null);
    signedInAdminUserRef.current = null;
    setAccessedUser(null);
    adminModeRef.current = 'personal';
    setAdminMode('personal');
    setAdminAccessError(null);
    setAuthToken(null);
    setAuthUser(null);
    if (!wasImpersonating) {
      await clearLocalUserSessionCache(exitingUid);
    } else if (adminUidToClear) {
      await clearLocalUserSessionCache(adminUidToClear);
    }
    try {
      await signOut(auth);
    } catch {
      // Best effort sign out
    }
    if (window.location.pathname !== '/login') {
      window.history.replaceState(null, '', '/login');
    }
  };

  const dates = useMemo(() => {
    return eachDayOfInterval({ start: timelineBounds.start, end: timelineBounds.end });
  }, [timelineBounds]);

  useEffect(() => {
    const onVersionUpdate = () => setInstalledVersion(getInstalledAppVersion());
    const onPermsUpdate = () => setDevicePermissions(getDevicePermissions(authUser?.id));
    window.addEventListener(APP_VERSION_EVENT, onVersionUpdate);
    window.addEventListener(APP_PERMISSIONS_EVENT, onPermsUpdate);
    return () => {
      window.removeEventListener(APP_VERSION_EVENT, onVersionUpdate);
      window.removeEventListener(APP_PERMISSIONS_EVENT, onPermsUpdate);
    };
  }, [authUser?.id]);

  useEffect(() => {
    if (!authUser) {
      setPublishedRelease(null);
      return;
    }
    const unsub = subscribeAppRelease((nextRelease) => {
      setPublishedRelease(nextRelease);
    });
    return () => unsub();
  }, [authUser, isOnline]);

  useEffect(() => {
    if (swUpdateReady && devicePermissions.autoUpdateAllowed && updateSWRef.current) {
      void updateSWRef.current(true).catch(() => undefined);
    }
  }, [swUpdateReady, devicePermissions.autoUpdateAllowed]);

  const handleApplyAutomaticUpdate = useCallback(
    async (release: AppReleaseInfo) => {
      const uid = activeSessionUidRef.current;
      if (uid && !isOfflineNow()) {
        await flushPendingCloudMutations(uid).catch(() => undefined);
      }

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          await Promise.race([
            navigator.serviceWorker
              .getRegistrations()
              .then((regs) => Promise.all(regs.map((r) => r.update().catch(() => undefined)))),
            new Promise((resolve) => window.setTimeout(resolve, 1200)),
          ]);
        } catch {
          // Ignore SW update check errors offline or in dev
        }
      }

      const appliedVersion = setInstalledAppVersion(release.version);
      setInstalledVersion(appliedVersion);
      if (uid) {
        saveDevicePermissions(uid, { autoUpdateAllowed: true });
      }
      setPreviewRelease(null);
      setDismissedReleaseVersion(null);
      try {
        window.sessionStorage.removeItem('taskmaster_dismissed_release_version');
      } catch {
        // Ignore sessionStorage issues
      }

      if (updateSWRef.current && swUpdateReady) {
        try {
          await updateSWRef.current(true);
        } catch {
          // Proceed cleanly with live state update
        }
      }

      setUpdateSuccessToast(
        `TaskMaster updated automatically to v${appliedVersion}. Your login and data are preserved.`
      );
      window.setTimeout(() => {
        setUpdateSuccessToast((cur) =>
          cur && cur.includes(`v${appliedVersion}`) ? null : cur
        );
      }, 6000);
    },
    [swUpdateReady]
  );

  const handleDismissUpdateLater = useCallback((version: string) => {
    setPreviewRelease(null);
    setDismissedReleaseVersion(version);
    try {
      window.sessionStorage.setItem('taskmaster_dismissed_release_version', version);
    } catch {
      // Ignore sessionStorage errors
    }
  }, []);

  const activeUpdatePopupRelease: AppReleaseInfo | null = useMemo(() => {
    if (previewRelease) return previewRelease;
    if (
      !authUser ||
      adminMode === 'console' ||
      showPermissionsSetup ||
      showProfileSetup ||
      !publishedRelease
    ) {
      return null;
    }
    if (compareAppVersions(publishedRelease.version, installedVersion) <= 0) {
      return null;
    }
    if (dismissedReleaseVersion === publishedRelease.version) {
      return null;
    }
    return publishedRelease;
  }, [
    previewRelease,
    authUser,
    adminMode,
    showPermissionsSetup,
    showProfileSetup,
    publishedRelease,
    installedVersion,
    dismissedReleaseVersion,
  ]);

  // Show loading screen during Firebase Auth check or local snapshot hydration
  if (authChecking || sessionLoading) {
    return (
      <div
        className={`min-h-[100dvh] w-full flex items-center justify-center transition-colors duration-300 ${
          isDark ? 'bg-[#0B1120] text-slate-300' : 'bg-neutral-50 text-slate-700'
        }`}
      >
        <div className="flex flex-col items-center gap-3 text-center px-6">
          <Layers className={`w-8 h-8 animate-pulse ${isDark ? 'text-blue-500' : 'text-blue-600'}`} />
          <span className="text-sm font-semibold tracking-wide">
            {sessionLoading ? 'Loading your TaskMaster session...' : 'Checking authentication...'}
          </span>
          <span className="text-xs opacity-65">
            {sessionLoading
              ? 'Restoring habits, streaks, workouts, measurements, and settings'
              : 'Connecting to Firebase Authentication'}
          </span>
        </div>
      </div>
    );
  }

  if (!authUser || !authToken) {
    return (
      <AuthScreen
        isDark={isDark}
        language={language}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (signedInAdminUser && adminMode === 'console') {
    return (
      <>
        {!isOnline && (
          <div className="w-full bg-amber-500/15 border-b border-amber-500/30 text-amber-200 px-4 py-1.5 text-xs font-medium flex items-center justify-center gap-2 shrink-0">
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Offline Mode — Changes are stored locally and sync automatically when online.</span>
          </div>
        )}
        {adminAccessError && (
          <div className="fixed bottom-4 right-4 z-[60] max-w-md rounded-xl border border-rose-500/40 bg-rose-950/95 text-rose-100 px-4 py-3 text-xs shadow-2xl flex items-center justify-between gap-3">
            <span>{adminAccessError}</span>
            <button
              type="button"
              onClick={() => setAdminAccessError(null)}
              className="text-rose-300 hover:text-white font-semibold shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        <AdminDashboard
          adminEmail={signedInAdminUser.email}
          adminUid={signedInAdminUser.id}
          isDark={isDark}
          accessingUid={accessingUserUid}
          onAccessUserAccount={(target) => {
            void handleAccessUserAccount(target);
          }}
          onSwitchToPersonal={handleSwitchToPersonalWorkspace}
          onLogout={() => {
            void handleLogout();
          }}
          onPreviewAppUpdate={(release) => setPreviewRelease(release)}
        />
        <AppUpdateModal
          release={activeUpdatePopupRelease}
          isOpen={Boolean(activeUpdatePopupRelease)}
          isDark={isDark}
          onApplyAutomaticUpdate={handleApplyAutomaticUpdate}
          onDismissLater={handleDismissUpdateLater}
        />
      </>
    );
  }

  return (
    <div
      className={`app-root-canvas h-[100dvh] overflow-hidden font-sans transition-colors duration-300 flex flex-col ${
        isDark ? 'bg-[#0B1120] text-neutral-200' : 'bg-neutral-50 text-neutral-800'
      }`}
    >
      {/* Admin Viewing User Account Banner */}
      {signedInAdminUser && adminMode === 'impersonating' && accessedUser && (
        <div
          className={`w-full px-3.5 sm:px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0 ${
            isDark
              ? 'bg-blue-950/80 border-blue-500/35 text-blue-100'
              : 'bg-blue-600 border-blue-700 text-white'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <Shield className="w-4 h-4 shrink-0" />
            <span className="font-semibold truncate">
              Admin Access: {accessedUser.displayName} (@{accessedUser.username}) ·{' '}
              {accessedUser.email}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleReturnToAdminConsole();
            }}
            className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
              isDark
                ? 'bg-blue-600 hover:bg-blue-500 text-white'
                : 'bg-white text-blue-700 hover:bg-blue-50'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Admin Console</span>
          </button>
        </div>
      )}

      {/* Badge Achievement Celebration Animation */}
      <BadgeUnlockCelebration
        tier={unlockedBadgeCelebration?.tier || null}
        currentStreak={unlockedBadgeCelebration?.streak ?? rankingSummary.currentStreak}
        rankPoints={unlockedBadgeCelebration?.rankPoints}
        isDark={isDark}
        animationStyle={unlockedBadgeCelebration?.animationStyle || badgeAnimationStyle}
        unlockedDate={unlockedBadgeCelebration?.unlockedDate}
        onClose={() => setUnlockedBadgeCelebration(null)}
      />

      {/* Celebration Popup */}
      {showCelebration && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-md animate-in fade-in duration-300">
          <div
            className={`p-8 rounded-2xl shadow-2xl transform animate-in zoom-in-95 duration-500 flex flex-col items-center gap-4 ${
              isDark ? 'bg-[#1A233A] text-white' : 'bg-white text-neutral-900'
            }`}
          >
            <div className="w-20 h-20 bg-yellow-400/20 rounded-full flex items-center justify-center text-4xl">
              🎉
            </div>
            <h2 className="text-3xl font-bold text-center">
              {t(language, 'home.congratulations') || 'Congratulations! 🥳'}
            </h2>
            <p
              className={`text-center max-w-[260px] ${
                isDark ? 'text-neutral-400' : 'text-neutral-500'
              }`}
            >
              {t(language, 'home.all_tasks_completed') ||
                "You've completed all your daily tasks! Time to celebrate your amazing consistency. 🎊"}
            </p>
          </div>
        </div>
      )}

      {/* Top Bar */}
      <div
        className={`app-topbar w-full px-3.5 sm:px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 pl-[max(0.875rem,env(safe-area-inset-left))] pr-[max(0.875rem,env(safe-area-inset-right))] flex justify-between items-center gap-2 shrink-0 transition-colors duration-300 ${
          isDark ? 'bg-[#0B1120]' : 'bg-white'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Layers className={`w-5 h-5 shrink-0 ${isDark ? 'text-blue-500' : 'text-blue-600'}`} />
          <span className="font-bold tracking-wide truncate">TaskMaster</span>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {signedInAdminUser && adminMode === 'personal' && (
            <button
              type="button"
              onClick={() => {
                void handleReturnToAdminConsole();
              }}
              className={`px-2.5 py-1 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                isDark
                  ? 'bg-[#131D33] border-blue-500/35 text-blue-300 hover:bg-[#1A2846]'
                  : 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Admin Console</span>
            </button>
          )}
          <PWAInstallButton isDark={isDark} />
          <CloudSyncBadge isDark={isDark} />
        </div>
      </div>

      {!isOnline && (
        <div
          className={`w-full px-3.5 py-1.5 border-b text-[11px] font-semibold flex items-center justify-center gap-2 shrink-0 ${
            isDark
              ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline Mode — All data stays saved locally and auto-syncs to Firebase when online.</span>
        </div>
      )}

      {updateSuccessToast && (
        <div
          className={`w-full px-3.5 py-1.5 border-b text-[11px] font-semibold flex items-center justify-center gap-2 shrink-0 ${
            isDark
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{updateSuccessToast}</span>
        </div>
      )}

      <div className="w-full flex-1 flex flex-col min-h-0 bg-transparent shadow-none">
        {/* Header (Month Navigation) */}
        {activeTab === 'home' && (
          <div className="flex items-center justify-between gap-2 pt-1.5 pb-2.5 px-3 sm:px-4 shrink-0">
            <div
              className={`flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-3 py-1 rounded-full min-w-0 shrink ${
                isDark ? 'bg-[#131D33] border border-blue-900/40 text-white' : 'bg-neutral-200'
              }`}
            >
              <button
                onClick={handlePrevMonth}
                aria-label="Previous Month"
                className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer ${
                  isDark ? 'hover:bg-blue-900/40' : 'hover:bg-neutral-300'
                }`}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={handleToday}
                className="text-[11px] sm:text-xs font-bold px-1.5 sm:px-3 min-w-[84px] sm:min-w-[136px] max-w-[140px] sm:max-w-none truncate text-center uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer"
              >
                {currentMonth.toLocaleDateString(language, { month: 'long', year: 'numeric' })}
              </button>
              <button
                onClick={handleNextMonth}
                aria-label="Next Month"
                className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer ${
                  isDark ? 'hover:bg-blue-900/40' : 'hover:bg-neutral-300'
                }`}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                onClick={handleToday}
                className={`min-h-[38px] px-3 sm:px-4 rounded-full text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-colors shrink-0 cursor-pointer ${
                  isDark
                    ? 'bg-[#131D33] hover:bg-[#1A2846] text-blue-200 border border-blue-900/40'
                    : 'bg-neutral-200 hover:bg-neutral-300 text-neutral-900'
                }`}
              >
                {t(language, 'nav.today')}
              </button>
              <button
                data-tour="analytics-btn"
                onClick={() => setShowOverview(true)}
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full transition-all shrink-0 flex items-center justify-center cursor-pointer shadow-sm hover:scale-105 active:scale-95 ${
                  isDark
                    ? 'bg-[#131D33] hover:bg-[#1A2846] text-blue-400 border border-blue-900/40 hover:text-white'
                    : 'bg-neutral-200 hover:bg-neutral-300 text-blue-600 hover:text-blue-700'
                }`}
                title={t(language, 'Analytics & Consistency')}
                aria-label={t(language, 'Analytics & Consistency')}
              >
                <BarChart2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 overflow-hidden flex flex-col min-h-0 relative">
          {activeTab === 'home' && (
            <HabitTable
              tasks={tasks}
              completions={completions}
              dates={dates}
              onToggle={handleToggle}
              onAdd={handleAddTask}
              onUpdate={handleUpdateTask}
              onDelete={handleDeleteTask}
              isDark={isDark}
              language={language}
              onToggleOverview={() => setShowOverview(!showOverview)}
              todayTrigger={todayTrigger}
              openAddTrigger={openAddTaskTrigger}
              onOpenGuide={() => setShowWalkthrough(true)}
              monthJumpTarget={monthJumpTarget}
              onVisibleMonthChange={handleVisibleMonthChange}
              onNeedMoreDates={handleExtendTimeline}
              breakSettings={breakSettings}
            />
          )}
          {activeTab === 'reminders' && (
            <Reminders
              reminders={reminders}
              onAdd={handleAddReminder}
              onToggle={handleToggleReminder}
              onDelete={handleDeleteReminder}
              onUpdate={handleUpdateReminder}
              isDark={isDark}
              language={language}
              uid={authUser?.id}
              alarmSoundId={alarmSoundId}
            />
          )}
          {activeTab === 'workout' && (
            <WorkoutTracker
              workouts={workouts}
              setWorkouts={handleSetWorkouts}
              isDark={isDark}
              language={language}
              currentMonth={currentMonth}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onToday={handleToday}
              bodyMeasurements={bodyMeasurements}
              onSaveBodyMeasurement={handleSaveBodyMeasurement}
              onRefreshBodyMeasurements={handleRefreshBodyMeasurements}
              profileWeight={userData?.weight}
              profileWeightUnit={userData?.weightUnit || 'kg'}
              profileHeight={userData?.height}
              profileHeightUnit={userData?.heightUnit || 'cm'}
              onSyncProfileMetrics={(updates) => handleProfileUpdate(updates, { skipMeasurementSync: true })}
              onLogExercise={handleLogExercise}
              onToggleExercise={handleToggleExercise}
              onDeleteExercise={handleDeleteExercise}
              onClearDayWorkout={handleClearDayWorkout}
              onSaveExercisePR={handleSaveExercisePR}
            />
          )}
          {activeTab === 'profile' && (
            <Profile
              isDark={isDark}
              theme={theme}
              onSelectTheme={setTheme}
              userData={userData}
              language={language}
              setIsDark={setIsDark}
              tasks={tasks}
              completions={completions}
              rankingStats={cloudRankingStats}
              breakSettings={breakSettings}
              onUpdateBreakSettings={handleUpdateBreakSettings}
              badgeAnimationStyle={badgeAnimationStyle}
              onSelectBadgeAnimation={handleSelectBadgeAnimation}
              onPreviewBadgeAnimation={(styleId, tier, unlockedDate) => {
                if (styleId !== 'cinematic_particle_reveal') {
                  playBadgeUnlockSound();
                }
                const targetTier = tier || rankingSummary.currentRank || RANK_TIERS[0];
                setUnlockedBadgeCelebration({
                  tier: targetTier,
                  streak: unlockedDate
                    ? targetTier.badgeUnlockDay
                    : rankingSummary.currentStreak || targetTier.badgeUnlockDay,
                  rankPoints: unlockedDate
                    ? targetTier.badgeUnlockDay
                    : rankingSummary.rankPoints || targetTier.badgeUnlockDay,
                  animationStyle: styleId,
                  unlockedDate,
                });
              }}
              onUpdateProfile={handleProfileUpdate}
              onReplayGuide={() => setShowWalkthrough(true)}
              authUser={authUser}
              onLogout={handleLogout}
              isAdminAccount={Boolean(signedInAdminUser)}
              onOpenAdminConsole={() => {
                void handleReturnToAdminConsole();
              }}
              onPreviewAppUpdate={(release) => setPreviewRelease(release)}
              onOpenPermissions={(subView) => {
                setPermissionsModalInitialView(subView || 'overview');
                setPermissionsModalRevisitOpen(true);
              }}
            />
          )}
        </div>

        {/* Bottom Navigation */}
        <div
          className={`app-bottomnav shrink-0 grid grid-cols-4 items-center pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] border-t mt-auto transition-colors duration-300 ${
            isDark ? 'border-blue-900/30 bg-[#0B1120]' : 'border-neutral-200 bg-neutral-50'
          }`}
        >
          <button
            onClick={() => {
              setActiveTab('home');
              handleToday();
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 min-h-[48px] min-w-0 transition-colors cursor-pointer ${
              activeTab === 'home'
                ? isDark
                  ? 'text-white'
                  : 'text-neutral-900'
                : isDark
                ? 'text-white/70 hover:text-white'
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <Home className="w-5 h-5 shrink-0" />
            <span className="text-[10px] font-medium truncate max-w-full">{t(language, 'nav.home')}</span>
          </button>
          <button
            onClick={() => setActiveTab('reminders')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 min-h-[48px] min-w-0 transition-colors cursor-pointer ${
              activeTab === 'reminders'
                ? isDark
                  ? 'text-white'
                  : 'text-neutral-900'
                : isDark
                ? 'text-white/70 hover:text-white'
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <Bell className="w-5 h-5 shrink-0" />
            <span className="text-[10px] font-medium truncate max-w-full">{t(language, 'nav.reminders')}</span>
          </button>
          <button
            onClick={() => setActiveTab('workout')}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 min-h-[48px] min-w-0 transition-colors cursor-pointer ${
              activeTab === 'workout'
                ? isDark
                  ? 'text-white'
                  : 'text-neutral-900'
                : isDark
                ? 'text-white/70 hover:text-white'
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <Dumbbell className="w-5 h-5 shrink-0" />
            <span className="text-[10px] font-medium truncate max-w-full">{t(language, 'nav.workout') || 'Workout'}</span>
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            title={
              rankingSummary.currentRank
                ? `${rankingSummary.currentRank.emoji} ${rankingSummary.currentRank.name} (${rankingSummary.currentStreak}d)`
                : t(language, 'nav.profile')
            }
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 min-h-[48px] min-w-0 transition-colors cursor-pointer ${
              activeTab === 'profile'
                ? isDark
                  ? 'text-white'
                  : 'text-neutral-900'
                : isDark
                ? 'text-white/70 hover:text-white'
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <div className="relative">
              <User className="w-5 h-5 shrink-0" />
              {rankingSummary.currentRank && (
                <span
                  className={`absolute -top-1.5 -right-2 min-w-[16px] h-[16px] px-0.5 rounded-full flex items-center justify-center text-[9px] leading-none border shadow-sm ${
                    isDark ? 'bg-[#131D33] border-blue-500/40' : 'bg-white border-blue-200'
                  }`}
                >
                  {rankingSummary.currentRank.emoji}
                </span>
              )}
            </div>
            <span className="text-[10px] font-medium truncate max-w-full px-1">
              {rankingSummary.currentRank ? rankingSummary.currentRank.name : t(language, 'nav.profile')}
            </span>
          </button>
        </div>
      </div>

      {/* Overview Modal */}
      {showOverview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setShowOverview(false)} />
          <div className="relative w-full max-w-4xl max-h-[90dvh] overflow-y-auto animate-in zoom-in-95 duration-200 z-10 custom-scrollbar rounded-[24px]">
            <HabitChart
              completions={completions}
              currentMonth={currentMonth}
              tasks={tasks}
              isDark={isDark}
              language={language}
              showTodayHighlight={showTodayHighlight}
              breakSettings={breakSettings}
              onClose={() => setShowOverview(false)}
            />
          </div>
        </div>
      )}

      {/* Alarm Modal */}
      {activeAlarm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
          <div
            className={`w-full max-w-sm max-h-[90dvh] overflow-y-auto my-auto rounded-2xl shadow-2xl animate-in zoom-in-95 duration-200 ${
              isDark ? 'bg-[#131D33] border border-[#1E2B48]' : 'bg-white border border-slate-200'
            }`}
          >
            <div className="p-6 text-center">
              <div
                className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4 animate-pulse ${
                  isDark ? 'bg-blue-500/20' : 'bg-blue-50'
                }`}
              >
                <BellRing className={`w-8 h-8 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
              </div>
              <h2
                className={`text-2xl font-bold mb-2 ${isDark ? 'text-white' : 'text-neutral-900'}`}
              >
                {formatTime12Hour(activeAlarm.time)}
              </h2>
              <p className={`text-lg mb-6 ${isDark ? 'text-neutral-300' : 'text-neutral-600'}`}>
                {activeAlarm.text || activeAlarm.taskName || 'Time for your scheduled task!'}
              </p>

              <div className="space-y-3">
                <button
                  onClick={() => dismissAlarm(true)}
                  className="w-full py-3 px-4 rounded-xl font-medium transition-colors bg-blue-600 text-white hover:bg-blue-500"
                >
                  {t(language, 'alarm.mark_completed') || 'Mark as Completed'}
                </button>

                <div className="flex gap-2">
                  <select
                    value={snoozeDuration}
                    onChange={(e) => setSnoozeDuration(Number(e.target.value))}
                    className={`flex-1 py-3 px-4 rounded-xl font-medium outline-none transition-colors ${
                      isDark
                        ? 'bg-[#0B1120] text-white border-blue-900/40 focus:border-blue-500'
                        : 'bg-neutral-100 text-neutral-900 border-neutral-200 focus:border-blue-500'
                    } border`}
                  >
                    <option value={5}>5 {t(language, 'alarm.min') || 'min'}</option>
                    <option value={10}>10 {t(language, 'alarm.min') || 'min'}</option>
                    <option value={15}>15 {t(language, 'alarm.min') || 'min'}</option>
                    <option value={30}>30 {t(language, 'alarm.min') || 'min'}</option>
                  </select>
                  <button
                    onClick={snoozeAlarm}
                    className={`flex-[2] py-3 px-4 rounded-xl font-medium transition-colors ${
                      isDark
                        ? 'bg-[#0B1120] hover:bg-[#1A2846] text-white border border-blue-900/40'
                        : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-900'
                    }`}
                  >
                    {t(language, 'alarm.snooze') || 'Snooze'}
                  </button>
                </div>

                <button
                  onClick={() => dismissAlarm(false)}
                  className={`w-full py-3 px-4 rounded-xl font-medium transition-colors ${
                    isDark
                      ? 'bg-transparent hover:bg-white/5 text-neutral-400'
                      : 'bg-transparent hover:bg-neutral-100 text-neutral-500'
                  }`}
                >
                  {t(language, 'alarm.dismiss') || 'Dismiss'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* First-Time Login Permissions Modal (One-by-one: Auto-Update -> Notifications -> Reminder Alarm) */}
      <FirstTimePermissionsModal
        isOpen={
          (showPermissionsSetup && adminMode === 'personal') || permissionsModalRevisitOpen
        }
        isDark={isDark}
        uid={authUser?.id}
        alarmSoundId={alarmSoundId}
        initialSubView={permissionsModalInitialView}
        isFirstTimeFlow={showPermissionsSetup && !permissionsModalRevisitOpen}
        onComplete={(nextPerms) => {
          setDevicePermissions(nextPerms);
          setShowPermissionsSetup(false);
          setPermissionsModalRevisitOpen(false);
          setPermissionsModalInitialView('overview');
        }}
        onClose={() => {
          setPermissionsModalRevisitOpen(false);
          setPermissionsModalInitialView('overview');
        }}
      />

      {/* Profile Setup Modal */}
      {showProfileSetup && !showPermissionsSetup && adminMode === 'personal' && (
        <ProfileSetupModal
          userData={userData}
          language={language}
          isDark={isDark}
          onComplete={(updates) => {
            const payload = { ...updates, isProfileCreated: true };
            setUserData((prev: any) => ({ ...(prev || {}), ...payload }));
            setShowProfileSetup(false);
            if (!userData?.onboardingCompleted && !cloudPrefsRef.current.onboardingCompleted) {
              setShowWalkthrough(true);
            }
            const uid = authUserRef.current?.id;
            if (uid) {
              setAuthUser((prev) =>
                prev
                  ? {
                      ...prev,
                      ...(updates.displayName !== undefined ? { displayName: updates.displayName } : {}),
                      ...(updates.avatarUrl !== undefined ? { avatarUrl: updates.avatarUrl } : {}),
                    }
                  : prev
              );
              const baseProfile: CloudUserProfile = cloudProfileRef.current || {
                uid,
                username: authUserRef.current?.username || userData?.username || 'user',
                displayName:
                  updates.displayName || authUserRef.current?.displayName || 'User',
                email: authUserRef.current?.email || userData?.email || '',
                authProvider: authUserRef.current?.authProvider || 'password',
                isProfileCreated: true,
                onboardingCompleted: Boolean(userData?.onboardingCompleted),
                accountCreatedAt: authUserRef.current?.createdAt || new Date().toISOString(),
                lastLoginAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };
              cloudProfileRef.current = {
                ...baseProfile,
                ...payload,
                updatedAt: new Date().toISOString(),
              };
              void enqueueAndSyncCloudMutation(
                uid,
                `user_profile_update_${uid}`,
                'Complete profile setup',
                'user_profile_update',
                { fullProfile: cloudProfileRef.current }
              );
              void logUserActivity({
                uid,
                activityType: 'profile_updated',
                description: 'Completed initial profile setup',
              });
              if (updates.weight || updates.height) {
                void syncProfileMetricsToBodyMeasurements(
                  updates.weight,
                  updates.weightUnit || 'kg',
                  updates.height,
                  updates.heightUnit || 'cm'
                );
              }
            }
          }}
        />
      )}

      {/* First-Time Interactive App Walkthrough */}
      <OnboardingWalkthrough
        isOpen={
          showWalkthrough &&
          !showProfileSetup &&
          !showPermissionsSetup &&
          adminMode === 'personal'
        }
        isDark={isDark}
        language={language}
        hasTasks={tasks.length > 0}
        onChangeTab={setActiveTab}
        onComplete={(openAddTask) => {
          walkthroughDismissedInSessionRef.current = true;
          setShowWalkthrough(false);
          setActiveTab('home');
          setUserData((prev: any) => (prev ? { ...prev, onboardingCompleted: true } : prev));
          const uid = authUserRef.current?.id;
          if (uid) {
            cloudPrefsRef.current = {
              ...cloudPrefsRef.current,
              onboardingCompleted: true,
            };
            void enqueueAndSyncCloudMutation(
              uid,
              `settings_preferences_${uid}`,
              'Complete onboarding preferences',
              'settings_preferences',
              cloudPrefsRef.current
            );
            if (cloudProfileRef.current) {
              cloudProfileRef.current = { ...cloudProfileRef.current, onboardingCompleted: true };
              void enqueueAndSyncCloudMutation(
                uid,
                `user_profile_update_${uid}`,
                'Complete onboarding profile',
                'user_profile_update',
                { fullProfile: cloudProfileRef.current }
              );
            }
            void logUserActivity({
              uid,
              activityType: 'settings_changed',
              description: 'Completed app walkthrough',
            });
          }
          if (openAddTask) {
            setTimeout(() => {
              setOpenAddTaskTrigger((c) => c + 1);
            }, 120);
          }
        }}
      />

      <AppUpdateModal
        release={activeUpdatePopupRelease}
        isOpen={Boolean(activeUpdatePopupRelease)}
        isDark={isDark}
        onApplyAutomaticUpdate={handleApplyAutomaticUpdate}
        onDismissLater={handleDismissUpdateLater}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
