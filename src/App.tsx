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
import { registerSW } from 'virtual:pwa-register';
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
  RefreshCw,
  LogOut,
  AlertTriangle,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import {
  ALARM_SOUNDS,
  APP_THEMES,
  BADGE_ANIMATION_STYLES,
  BadgeAnimationStyleId,
} from './constants';
import { playAlarmSound, stopAllAlarmSounds, playBadgeUnlockSound } from './utils/audio';
import {
  calculateRankingState,
  isBreakDay,
  RANK_TIERS,
  RankTier,
  sanitizeBreakDates,
} from './utils/ranking';
import { BadgeUnlockCelebration } from './components/BadgeUnlockCelebration';
import { OnboardingWalkthrough } from './components/OnboardingWalkthrough';
import { AuthScreen, AuthUser } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { auth, parseFirestoreError, ParsedFirestoreError } from './firebase';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { clearLocalUserSessionCache, requestPersistentStorage } from './utils/storage';
import {
  createDocId,
  getUserDocId,
  refreshPendingSyncCount,
  resetSyncStateForLogout,
  retryPendingFirestoreWrites,
} from './services/firestore/common';
import { saveOfflineSnapshot } from './services/offlineStore';
import { loadAllUserCloudData, subscribeToUserCloudData } from './services/firestoreSync';
import { CloudUserProfile, updateUserProfileInFirestore } from './services/firestore/userService';
import {
  archiveHabitInFirestore,
  createHabitInFirestore,
  updateHabitTitleInFirestore,
} from './services/firestore/habitService';
import { setHabitCompletionInFirestore } from './services/firestore/habitCompletionService';
import {
  CloudRankingStats,
  saveRankingStatsToFirestore,
} from './services/firestore/rankingService';
import { saveRankAchievementInFirestore } from './services/firestore/achievementService';
import {
  createReminderInFirestore,
  deleteReminderInFirestore,
  snoozeReminderInFirestore,
  toggleReminderCompletionInFirestore,
  updateReminderDetailsInFirestore,
} from './services/firestore/reminderService';
import {
  clearWorkoutDateInFirestore,
  createWorkoutEntryInFirestore,
  deleteWorkoutEntryInFirestore,
  toggleWorkoutEntryCompletedInFirestore,
  updateWorkoutEntryParamsInFirestore,
} from './services/firestore/workoutService';
import { saveBodyMeasurementEntryInFirestore } from './services/firestore/bodyMeasurementService';
import {
  CloudUserPreferences,
  saveBreakDaySettingsToFirestore,
  saveUserPreferencesToFirestore,
} from './services/firestore/settingsService';
import { logUserActivity } from './services/firestore/activityLogService';
import confetti from 'canvas-confetti';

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
  onboardingCompleted: false,
};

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
  // Pre-login visual hint only; authoritative preference loads from Firestore users/{uid}/settings/preferences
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
  const setIsDark = (dark: boolean) => setTheme(dark ? 'dark' : 'light');

  const [activeTab, setActiveTab] = useState<'home' | 'reminders' | 'workout' | 'profile'>('home');
  const [showTodayHighlight, setShowTodayHighlight] = useState(false);
  const [showOverview, setShowOverview] = useState(false);

  useEffect(() => {
    setShowTodayHighlight(false);
  }, [activeTab]);

  // All user-generated state is initialized empty and hydrated strictly from Firebase Firestore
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
  const [cloudLoading, setCloudLoading] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<ParsedFirestoreError | null>(null);

  const [userData, setUserData] = useState<any>(null);
  const [showProfileSetup, setShowProfileSetup] = useState(false);
  const [showWalkthrough, setShowWalkthrough] = useState(false);
  const [openAddTaskTrigger, setOpenAddTaskTrigger] = useState(0);

  const activeAudioRef = useRef<{ stop: () => void } | null>(null);
  const reminderTimeouts = useRef<{ [key: string]: ReturnType<typeof setTimeout> }>({});
  const habitEditTimersRef = useRef<{ [habitId: string]: ReturnType<typeof setTimeout> }>({});
  const authUserRef = useRef<AuthUser | null>(null);
  authUserRef.current = authUser;

  const isCloudHydratedRef = useRef<boolean>(false);
  const activeCloudUidRef = useRef<string | null>(null);
  const inFlightHydrationRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);
  const unsubscribeCloudRef = useRef<(() => void) | null>(null);
  const cloudPrefsRef = useRef<CloudUserPreferences>(DEFAULT_CLOUD_PREFS);
  const preferredUsernameRef = useRef<string | null>(null);
  const cloudProfileRef = useRef<CloudUserProfile | null>(null);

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

  const resetAllCloudState = useCallback(() => {
    if (unsubscribeCloudRef.current) {
      unsubscribeCloudRef.current();
      unsubscribeCloudRef.current = null;
    }
    clearPendingTimers();
    stopAllAlarmAudio();
    activeCloudUidRef.current = null;
    inFlightHydrationRef.current = null;
    isCloudHydratedRef.current = false;
    cloudProfileRef.current = null;
    cloudPrefsRef.current = DEFAULT_CLOUD_PREFS;
    preferredUsernameRef.current = null;

    setTasks([]);
    setCompletions({});
    setReminders([]);
    setWorkouts([]);
    setBodyMeasurements([]);
    setCloudRankingStats(null);
    setBreakSettings(DEFAULT_BREAK_SETTINGS);
    setUserData(null);
    setActiveAlarms([]);
    setShowProfileSetup(false);
    setShowWalkthrough(false);
    setShowOverview(false);
    setShowCelebration(false);
    setUnlockedBadgeCelebration(null);
    setCloudError(null);
    setCloudLoading(false);
    setAlarmSoundId('alarm_1');
    setLanguage('en');
    setBadgeAnimationStyle('cinematic_particle_reveal');
    resetSyncStateForLogout();
  }, [clearPendingTimers, stopAllAlarmAudio]);

  const hydrateUserCloudSession = useCallback(
    async (fbUser: FirebaseUser, explicitPreferredUsername?: string | null) => {
      const uid = fbUser.uid;
      if (activeCloudUidRef.current === uid && isCloudHydratedRef.current) {
        return;
      }

      if (inFlightHydrationRef.current && inFlightHydrationRef.current.uid === uid) {
        return inFlightHydrationRef.current.promise;
      }

      if (unsubscribeCloudRef.current) {
        unsubscribeCloudRef.current();
        unsubscribeCloudRef.current = null;
      }

      activeCloudUidRef.current = uid;
      isCloudHydratedRef.current = false;
      setCloudLoading(true);
      setCloudError(null);

      const runHydration = (async () => {
        try {
          let token = '';
          try {
            const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine !== false;
            token = await fbUser.getIdToken(false);
            if (!token && isOnlineNow) {
              token = await fbUser.getIdToken(true);
            }
          } catch {
            token = `offline_${uid}`;
          }
          if (!token) token = `offline_${uid}`;

          const cloudData = await loadAllUserCloudData(
            fbUser,
            explicitPreferredUsername || preferredUsernameRef.current
          );

        // Abort if user logged out or switched account mid-load
        if (auth.currentUser?.uid !== uid || activeCloudUidRef.current !== uid) {
          return;
        }

        cloudProfileRef.current = cloudData.profile;
        cloudPrefsRef.current = cloudData.preferences;

        setAuthUser({
          id: uid,
          username: cloudData.profile.username,
          email: cloudData.profile.email || fbUser.email || '',
          displayName: cloudData.profile.displayName,
          avatarUrl: cloudData.profile.avatarUrl,
          authProvider: cloudData.profile.authProvider,
          createdAt: cloudData.profile.accountCreatedAt,
        });
        setAuthToken(token);

        setTasks(cloudData.tasks);
        setCompletions(cloudData.completions);
        setReminders(cloudData.reminders);
        setWorkouts(cloudData.workouts);
        setBodyMeasurements(cloudData.bodyMeasurements);
        setBreakSettings(cloudData.breakSettings);
        setCloudRankingStats(cloudData.rankingStats);

        setTheme(cloudData.preferences.selectedTheme);
        setLanguage(cloudData.preferences.selectedLanguage);
        setBadgeAnimationStyle(cloudData.preferences.selectedBadgeAnimation);
        setAlarmSoundId(cloudData.preferences.alarmTone);

        setUserData(mapProfileAndPrefsToUserData(cloudData.profile, cloudData.preferences));

        const needsProfileSetup =
          !cloudData.profile.isProfileCreated ||
          !cloudData.profile.dob ||
          !cloudData.profile.displayName ||
          !cloudData.profile.gender;
        setShowProfileSetup(needsProfileSetup);

        const onboardingDone = Boolean(
          cloudData.profile.onboardingCompleted || cloudData.preferences.onboardingCompleted
        );
        setShowWalkthrough(!needsProfileSetup && !onboardingDone);

        if (window.location.pathname === '/login') {
          window.history.replaceState(null, '', '/');
        }

        // Attach real-time Firestore listeners for multi-device synchronization
        unsubscribeCloudRef.current = subscribeToUserCloudData(uid, {
          onProfile: (profile) => {
            cloudProfileRef.current = profile;
            setUserData(mapProfileAndPrefsToUserData(profile, cloudPrefsRef.current));
            setAuthUser((prev) =>
              prev
                ? {
                    ...prev,
                    username: profile.username,
                    email: profile.email || prev.email,
                    displayName: profile.displayName,
                    avatarUrl: profile.avatarUrl,
                  }
                : prev
            );
          },
          onTasks: (cloudTasks) => setTasks(cloudTasks),
          onCompletions: (cloudCompletions) => setCompletions(cloudCompletions),
          onReminders: (cloudReminders) => setReminders(cloudReminders),
          onWorkouts: (cloudWorkouts) => setWorkouts(cloudWorkouts),
          onBodyMeasurements: (cloudMeasurements) => setBodyMeasurements(cloudMeasurements),
          onBreakSettings: (cloudBreak) => setBreakSettings(cloudBreak),
          onPreferences: (prefs) => {
            cloudPrefsRef.current = prefs;
            setTheme(prefs.selectedTheme);
            setLanguage(prefs.selectedLanguage);
            setBadgeAnimationStyle(prefs.selectedBadgeAnimation);
            setAlarmSoundId(prefs.alarmTone);
            if (cloudProfileRef.current) {
              setUserData(mapProfileAndPrefsToUserData(cloudProfileRef.current, prefs));
            }
          },
          onRankingStats: (stats) => {
            setCloudRankingStats(stats);
          },
          onAchievements: (achievements) => {
            if (achievements.length === 0) return;
            setCloudRankingStats((prev) => {
              const merged = { ...(prev?.unlockedBadges || {}) };
              let changed = false;
              for (const ach of achievements) {
                if (ach.unlocked && ach.achievementId.startsWith('rank_')) {
                  const rankId = ach.achievementId.replace(/^rank_/, '');
                  if (!merged[rankId]) {
                    merged[rankId] = ach.unlockedDate;
                    changed = true;
                  }
                }
              }
              if (!changed) return prev;
              return {
                currentStreak: prev?.currentStreak ?? 0,
                longestStreak: prev?.longestStreak ?? 0,
                rankPoints: prev?.rankPoints ?? 0,
                currentRank: prev?.currentRank ?? '',
                totalCompletedDays: prev?.totalCompletedDays ?? 0,
                lastCompletedDate: prev?.lastCompletedDate ?? '',
                unlockedBadges: merged,
                eliteAchievedDate: prev?.eliteAchievedDate,
              };
            });
          },
        });

          isCloudHydratedRef.current = true;
          await refreshPendingSyncCount(uid);
        } catch (error) {
          const parsed = parseFirestoreError(error);
          setCloudError(parsed);
          isCloudHydratedRef.current = false;
          activeCloudUidRef.current = null;
        } finally {
          if (inFlightHydrationRef.current?.uid === uid) {
            inFlightHydrationRef.current = null;
          }
          setCloudLoading(false);
          setAuthChecking(false);
        }
      })();

      inFlightHydrationRef.current = { uid, promise: runHydration };
      return runHydration;
    },
    []
  );

  // Firebase Authentication listener
  useEffect(() => {
    let isMounted = true;

    const handleFirebaseAuthState = async (fbUser: FirebaseUser | null) => {
      if (!isMounted) return;

      if (!fbUser || !fbUser.emailVerified) {
        setAuthUser(null);
        setAuthToken(null);
        resetAllCloudState();
        if (window.location.pathname !== '/login') {
          window.history.replaceState(null, '', '/login');
        }
        setAuthChecking(false);
        return;
      }

      await hydrateUserCloudSession(fbUser);
    };

    const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
      void handleFirebaseAuthState(fbUser);
    });

    return () => {
      isMounted = false;
      unsubscribeAuth();
      if (unsubscribeCloudRef.current) {
        unsubscribeCloudRef.current();
        unsubscribeCloudRef.current = null;
      }
      clearPendingTimers();
    };
  }, [clearPendingTimers, hydrateUserCloudSession, resetAllCloudState]);

  // Verify private session on navigation or tab changes
  useEffect(() => {
    const verifyPrivateSession = () => {
      const current = auth.currentUser;
      if (!authChecking && (!current || !current.emailVerified)) {
        setAuthUser(null);
        setAuthToken(null);
        resetAllCloudState();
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
  }, [activeTab, authChecking, resetAllCloudState]);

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

  // Continuously mirror hydrated user state to UID-scoped offline IndexedDB/localStorage snapshot
  useEffect(() => {
    const uid = authUser?.id;
    if (!uid || !isCloudHydratedRef.current || activeCloudUidRef.current !== uid) return;

    const timer = setTimeout(() => {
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

      void saveOfflineSnapshot(uid, {
        userDocId: getUserDocId(uid),
        profile: {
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
          onboardingCompleted:
            userData?.onboardingCompleted ?? baseProfile.onboardingCompleted,
        },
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
          onboardingCompleted: Boolean(
            userData?.onboardingCompleted ?? cloudPrefsRef.current.onboardingCompleted
          ),
        },
        rankingStats: cloudRankingStats,
        achievements: [],
      });
    }, 180);

    return () => clearTimeout(timer);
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

  // Auto-sync queued offline changes and refresh multi-device state whenever connection returns
  useEffect(() => {
    const handleReconnect = async () => {
      const current = auth.currentUser;
      const uid = current?.uid || authUserRef.current?.id;
      if (!uid) return;

      if (cloudError?.isOffline && current) {
        await hydrateUserCloudSession(current);
        return;
      }

      await retryPendingFirestoreWrites(uid);
      if (current && current.emailVerified && !isCloudHydratedRef.current) {
        await hydrateUserCloudSession(current);
      }
    };

    window.addEventListener('online', handleReconnect);
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        const uid = authUserRef.current?.id;
        if (uid) void retryPendingFirestoreWrites(uid);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.removeEventListener('online', handleReconnect);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [cloudError, hydrateUserCloudSession]);

  const rankingSummary = useMemo(
    () =>
      calculateRankingState(
        tasks,
        completions,
        cloudRankingStats ?? undefined,
        breakSettings
      ),
    [tasks, completions, cloudRankingStats, breakSettings]
  );

  // Sync break-day settings directly to Firestore
  const handleUpdateBreakSettings = (next: BreakSettings) => {
    const clean: BreakSettings = {
      sundayBreakEnabled: Boolean(next.sundayBreakEnabled),
      breakDates: sanitizeBreakDates(next.breakDates || []),
    };
    setBreakSettings(clean);
    const uid = authUserRef.current?.id;
    if (!uid) return;

    void saveBreakDaySettingsToFirestore(uid, clean);
    void logUserActivity(uid, 'settings_changed', 'Updated break-day settings', 'breakDays', {
      sundayBreakEnabled: clean.sundayBreakEnabled,
      monthlyBreakCount: clean.breakDates.length,
    });
  };

  // Habit CRUD -> Firestore + activityLogs
  const handleAddTask = (title: string = 'New Task', isStarred: boolean = false) => {
    const uid = authUserRef.current?.id;
    const newId = createDocId('hab');
    const cleanTitle = title.trim() || 'New Task';
    const order = tasks.length;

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
      void createHabitInFirestore(uid, {
        habitId: newId,
        title: cleanTitle,
        starred: isStarred,
        order,
      });
      void logUserActivity(uid, 'habit_created', `Created habit "${cleanTitle}"`, newId, {
        starred: isStarred,
      });
    }
    return newId;
  };

  const handleUpdateTask = (id: string, title: string) => {
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, title } : t)));
    const uid = authUserRef.current?.id;
    if (!uid) return;

    if (habitEditTimersRef.current[id]) {
      clearTimeout(habitEditTimersRef.current[id]);
    }
    habitEditTimersRef.current[id] = setTimeout(() => {
      delete habitEditTimersRef.current[id];
      const cleanTitle = title.trim() || 'Task';
      void updateHabitTitleInFirestore(uid, id, cleanTitle);
      void logUserActivity(uid, 'habit_edited', `Updated habit "${cleanTitle}"`, id);
    }, 450);
  };

  // Soft-archive habit in Firestore and NEVER delete historical completion records
  const handleDeleteTask = (id: string) => {
    const removedTask = tasks.find((t) => t.id === id);
    setTasks((prev) => prev.filter((t) => t.id !== id));

    const uid = authUserRef.current?.id;
    if (!uid) return;
    if (habitEditTimersRef.current[id]) {
      clearTimeout(habitEditTimersRef.current[id]);
      delete habitEditTimersRef.current[id];
    }

    void archiveHabitInFirestore(uid, id);
    void logUserActivity(
      uid,
      'habit_archived',
      `Archived habit "${removedTask?.title || id}"`,
      id
    );
  };

  useEffect(() => {
    const unlockAudio = () => {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContext) {
        const ctx = new AudioContext();
        ctx.resume();
      }
      document.removeEventListener('click', unlockAudio);
      document.removeEventListener('touchstart', unlockAudio);
    };

    document.addEventListener('click', unlockAudio);
    document.addEventListener('touchstart', unlockAudio);

    return () => {
      document.removeEventListener('click', unlockAudio);
      document.removeEventListener('touchstart', unlockAudio);
    };
  }, []);

  const cancelNotification = useCallback(async (id: string) => {
    if (!Capacitor.isNativePlatform()) return;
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

      const reminderTime = new Date(`${reminder.date}T${reminder.time}`).getTime();
      if (reminderTime <= Date.now()) return;

      if (Capacitor.isNativePlatform()) {
        try {
          const permStatus = await LocalNotifications.checkPermissions();
          if (permStatus.display !== 'granted') {
            const requestStatus = await LocalNotifications.requestPermissions();
            if (requestStatus.display !== 'granted') return;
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
            const registration = await navigator.serviceWorker.ready;
            if ('showTrigger' in Notification.prototype && 'TimestampTrigger' in window) {
              const soundUrl =
                ALARM_SOUNDS.find((s) => s.id === alarmSoundId)?.url || ALARM_SOUNDS[0].url;
              await registration.showNotification('TaskMaster Reminder', {
                body: reminder.text,
                icon: '/vite.svg',
                tag: reminder.id,
                requireInteraction: true,
                // @ts-ignore
                sound: soundUrl,
                // @ts-ignore
                showTrigger: new window.TimestampTrigger(reminderTime),
              });
            }
          }
        } catch (err) {
          console.error('Failed to schedule text notification', err);
        }
      }
    },
    [alarmSoundId]
  );

  // Dismiss alarm and persist completion/notified state to Firestore (preserves reminder history)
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
          void toggleReminderCompletionInFirestore(uid, target.id, true, true);
          void logUserActivity(
            uid,
            'reminder_completed',
            `Completed reminder "${target.text || target.taskName || 'Reminder'}"`,
            target.id
          );
        });
      }
    } else {
      setReminders((prev) =>
        prev.map((r) => (targetIds.includes(r.id) ? { ...r, notified: true } : r))
      );
      if (uid) {
        targets.forEach((target) => {
          void toggleReminderCompletionInFirestore(
            uid,
            target.id,
            Boolean(target.completed),
            true
          );
        });
      }
    }

    setActiveAlarms([]);
  };

  useEffect(() => {
    try {
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch((e) =>
          console.warn('Notification permission request failed:', e)
        );
      }
    } catch (e) {
      console.warn('Notification API blocked:', e);
    }

    void requestPersistentStorage();
    try {
      registerSW({ immediate: true });
    } catch (err) {
      console.error('SW registration failed', err);
    }

    let listenerHandle: any = null;
    (async () => {
      try {
        const permStatus = await LocalNotifications.checkPermissions();
        if (permStatus.display !== 'granted') {
          await LocalNotifications.requestPermissions();
        }

        await LocalNotifications.createChannel({
          id: 'alarm_channel',
          name: 'Alarms',
          description: 'High priority alarms',
          importance: 5,
          visibility: 1,
          vibration: true,
        });

        await LocalNotifications.registerActionTypes({
          types: [
            {
              id: 'ALARM_ACTIONS',
              actions: [
                { id: 'dismiss', title: 'Dismiss', destructive: true },
                { id: 'snooze', title: 'Snooze (10m)' },
              ],
            },
          ],
        });

        listenerHandle = await LocalNotifications.addListener(
          'localNotificationActionPerformed',
          (notificationAction: any) => {
            const numericId = notificationAction.notification.id;
            const actionId = notificationAction.actionId;
            const uid = authUserRef.current?.id;

            setReminders((prev) => {
              const reminder = prev.find((r) => {
                const id = Math.abs(
                  r.id.split('').reduce((a: number, b: string) => {
                    a = (a << 5) - a + b.charCodeAt(0);
                    return a & a;
                  }, 0)
                );
                return id === numericId;
              });

              if (reminder && !reminder.completed) {
                if (actionId === 'dismiss') {
                  const updated = { ...reminder, completed: true, notified: true };
                  if (uid) {
                    void toggleReminderCompletionInFirestore(uid, reminder.id, true, true);
                    void logUserActivity(
                      uid,
                      'reminder_completed',
                      `Completed reminder "${reminder.text || reminder.taskName || 'Reminder'}"`,
                      reminder.id
                    );
                  }
                  return prev.map((r) => (r.id === reminder.id ? updated : r));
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

                  setTimeout(() => {
                    void scheduleNotification(updatedReminder);
                  }, 100);

                  if (uid) {
                    void snoozeReminderInFirestore(
                      uid,
                      reminder.id,
                      newDate,
                      newTime,
                      10,
                      snoozeTime.toISOString()
                    );
                  }

                  return prev.map((r) => (r.id === reminder.id ? updatedReminder : r));
                } else {
                  setActiveAlarms((alarms) => [...alarms, reminder]);
                }
              }
              return prev;
            });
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

  useEffect(() => {
    const playAlarm = (reminder: Reminder) => {
      if (!activeAudioRef.current) {
        try {
          activeAudioRef.current = playAlarmSound(alarmSoundId, true);
        } catch (e) {
          console.warn('Failed to start alarm sound:', e);
        }
      }
      setActiveAlarms((alarms) => {
        if (alarms.some((a) => a.id === reminder.id)) return alarms;
        return [...alarms, reminder];
      });
    };

    const checkReminders = () => {
      const now = new Date();
      const uid = authUserRef.current?.id;

      setReminders((prev) => {
        let updated = false;
        const next = prev.map((reminder) => {
          if (!reminder.completed && !reminder.notified && reminder.date && reminder.time) {
            const reminderTime = new Date(`${reminder.date}T${reminder.time}`).getTime();
            const timeDiff = now.getTime() - reminderTime;

            if (timeDiff >= 0) {
              playAlarm(reminder);
              if (uid) {
                void toggleReminderCompletionInFirestore(uid, reminder.id, false, true);
              }

              (async () => {
                if (Capacitor.isNativePlatform()) {
                  return;
                }
                try {
                  if ('Notification' in window && Notification.permission === 'granted') {
                    if ('serviceWorker' in navigator) {
                      navigator.serviceWorker.ready.then((registration) => {
                        registration.showNotification('TaskMaster Reminder', {
                          body: reminder.text,
                          icon: '/vite.svg',
                          tag: reminder.id,
                          requireInteraction: true,
                        });
                      });
                    } else {
                      new Notification('TaskMaster Reminder', {
                        body: reminder.text,
                        icon: '/vite.svg',
                        tag: reminder.id,
                        requireInteraction: true,
                      });
                    }
                  }
                } catch (e) {
                  console.warn('Notification failed:', e);
                }
              })();

              updated = true;
              return { ...reminder, notified: true };
            }
          }
          return reminder;
        });
        return updated ? next : prev;
      });
    };

    const worker = new Worker('/worker.js');
    checkReminders();
    worker.postMessage({ command: 'start' });
    worker.onmessage = () => {
      checkReminders();
    };

    return () => {
      worker.terminate();
    };
  }, [alarmSoundId]);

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
      cloudRankingStats ?? undefined,
      breakSettings
    );
    const nextRanking = calculateRankingState(
      tasks,
      newCompletions,
      cloudRankingStats ?? undefined,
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

    setCloudRankingStats({
      currentStreak: nextRanking.currentStreak,
      longestStreak: mergedLongest,
      rankPoints: nextRanking.rankPoints,
      currentRank: nextRanking.currentRank?.id || '',
      totalCompletedDays,
      lastCompletedDate,
      unlockedBadges: mergedBadges,
      eliteAchievedDate: eliteDate,
    });

    if (uid) {
      void setHabitCompletionInFirestore(uid, taskId, dateStr, isCompleted);
      void logUserActivity(
        uid,
        isCompleted ? 'habit_completed' : 'habit_unchecked',
        `${isCompleted ? 'Completed' : 'Unchecked'} habit "${targetTask?.title || taskId}" on ${dateStr}`,
        taskId,
        { completionDate: dateStr, completed: isCompleted }
      );
      void saveRankingStatsToFirestore(uid, nextRanking, {
        totalCompletedDays,
        lastCompletedDate,
        eliteAchievedDate: eliteDate,
        existingUnlockedBadges: mergedBadges,
        existingLongestStreak: mergedLongest,
      });

      if (newlyUnlocked.length > 0) {
        newlyUnlocked.forEach((tier) => {
          void saveRankAchievementInFirestore(uid, tier, todayStr, badgeAnimationStyle);
          void logUserActivity(
            uid,
            'badge_unlocked',
            `Unlocked ${tier.name} badge`,
            `rank_${tier.id}`,
            { rankId: tier.id, points: nextRanking.rankPoints }
          );
        });
      }
      if (rankIncreased && nextRanking.currentRank) {
        void logUserActivity(
          uid,
          'rank_unlocked',
          `Reached ${nextRanking.currentRank.name} rank`,
          nextRanking.currentRank.id,
          { rankPoints: nextRanking.rankPoints, currentStreak: nextRanking.currentStreak }
        );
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

  // Reminder CRUD -> Firestore + activityLogs (never auto-delete completed reminders)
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
      void createReminderInFirestore(uid, {
        id,
        title: text,
        date,
        time,
        alarmTone: alarmSoundId,
        snoozeDuration,
      });
      void logUserActivity(uid, 'reminder_created', `Created reminder "${text}"`, id, {
        date,
        time,
      });
    }
  };

  const handleToggleReminder = (id: string) => {
    if (activeAlarm?.id === id || activeAlarms.some((a) => a.id === id)) {
      stopAllAlarmAudio();
      setActiveAlarms((prev) => prev.filter((a) => a.id !== id));
    }

    const target = reminders.find((r) => r.id === id);
    if (!target) return;
    const isNowCompleted = !target.completed;
    const uid = authUserRef.current?.id;

    if (isNowCompleted) {
      void cancelNotification(id);
    } else {
      void scheduleNotification({ ...target, completed: false });
    }

    setReminders((prev) =>
      prev.map((r) => (r.id === id ? { ...r, completed: isNowCompleted } : r))
    );

    if (uid) {
      void toggleReminderCompletionInFirestore(uid, id, isNowCompleted);
      if (isNowCompleted) {
        void logUserActivity(
          uid,
          'reminder_completed',
          `Completed reminder "${target.text || target.taskName || 'Reminder'}"`,
          id
        );
      }
    }
  };

  const handleDeleteReminder = (id: string) => {
    const target = reminders.find((r) => r.id === id);
    if (reminderTimeouts.current[id]) {
      clearTimeout(reminderTimeouts.current[id]);
      delete reminderTimeouts.current[id];
    }
    void cancelNotification(id);
    setReminders((prev) => prev.filter((r) => r.id !== id));

    const uid = authUserRef.current?.id;
    if (uid) {
      void deleteReminderInFirestore(uid, id);
      void logUserActivity(
        uid,
        'reminder_deleted',
        `Deleted reminder "${target?.text || target?.taskName || id}"`,
        id
      );
    }
  };

  const handleUpdateReminder = (id: string, text: string, date: string, time: string) => {
    setReminders((prev) =>
      prev.map((r) => {
        if (r.id === id) {
          const updatedReminder = { ...r, text, date, time, notified: false };
          void scheduleNotification(updatedReminder);
          return updatedReminder;
        }
        return r;
      })
    );

    const uid = authUserRef.current?.id;
    if (uid) {
      void updateReminderDetailsInFirestore(uid, id, {
        title: text,
        date,
        time,
        notified: false,
        alarmTone: alarmSoundId,
      });
      void logUserActivity(uid, 'reminder_edited', `Updated reminder "${text}"`, id, {
        date,
        time,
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

      setReminders((prev) =>
        prev.map((r) => {
          if (r.id === id) return updatedReminder;
          if (activeAlarms.some((a) => a.id === r.id)) return { ...r, notified: true };
          return r;
        })
      );

      void scheduleNotification(updatedReminder);

      if (uid) {
        void snoozeReminderInFirestore(
          uid,
          id,
          newDate,
          newTime,
          snoozeDuration,
          snoozeTime.toISOString()
        );
      }
    }
    setActiveAlarms([]);
  };

  // Workout & Body Measurement cloud callbacks
  const handleLogExercise = async (
    date: string,
    exercise: WorkoutExercise,
    exerciseSourceId: string,
    isUpdate: boolean
  ) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;

    if (isUpdate) {
      await updateWorkoutEntryParamsInFirestore(uid, exercise.id, {
        sets: exercise.sets,
        reps: exercise.reps,
        weight: exercise.weight || 0,
      });
    } else {
      await createWorkoutEntryInFirestore(uid, {
        workoutId: exercise.id,
        exerciseId: exerciseSourceId,
        exerciseName: exercise.name,
        category: exercise.category,
        date,
        sets: exercise.sets,
        reps: exercise.reps,
        weight: exercise.weight || 0,
        completed: exercise.completed,
        image: exercise.image,
        targetMuscles: exercise.targetMuscles,
      });
      await logUserActivity(
        uid,
        'workout_logged',
        `Logged exercise "${exercise.name}"`,
        exercise.id,
        { date, sets: exercise.sets, reps: exercise.reps, weight: exercise.weight || 0 }
      );
    }
  };

  const handleToggleExercise = async (
    date: string,
    workoutId: string,
    completed: boolean,
    exerciseName: string
  ) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;
    await toggleWorkoutEntryCompletedInFirestore(uid, workoutId, completed);
    if (completed) {
      await logUserActivity(
        uid,
        'workout_completed',
        `Completed exercise "${exerciseName}"`,
        workoutId,
        { date }
      );
    }
  };

  const handleDeleteExercise = async (
    date: string,
    workoutId: string,
    exerciseName: string
  ) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;
    await deleteWorkoutEntryInFirestore(uid, workoutId);
    await logUserActivity(
      uid,
      'workout_deleted',
      `Removed exercise "${exerciseName}"`,
      workoutId,
      { date }
    );
  };

  const handleClearDayWorkout = async (date: string, workoutIds: string[]) => {
    const uid = authUserRef.current?.id;
    if (!uid) return;
    await clearWorkoutDateInFirestore(uid, workoutIds);
    await logUserActivity(uid, 'workout_deleted', `Cleared workout log for ${date}`, date, {
      count: workoutIds.length,
    });
  };

  const handleSaveBodyMeasurement = async (entry: BodyMeasurementEntry) => {
    setBodyMeasurements((prev) => {
      const remaining = prev.filter((e) => e.date !== entry.date);
      return [entry, ...remaining].sort((a, b) => b.date.localeCompare(a.date));
    });

    const uid = authUserRef.current?.id;
    if (!uid) return;

    await saveBodyMeasurementEntryInFirestore(uid, entry);
    await logUserActivity(
      uid,
      'measurement_added',
      `Saved body measurements for ${entry.date}`,
      entry.id,
      {
        date: entry.date,
        unit: entry.unit,
        partsCount: Object.keys(entry.measurements || {}).length,
      }
    );
  };

  // Profile & Preference updates -> Firestore + activityLogs
  const handleProfileUpdate = (updates: any) => {
    setUserData((prev: any) => ({ ...(prev || {}), ...updates }));

    const nextTheme = updates.theme;
    const nextLanguage = updates.language;
    const nextAlarmSound = updates.alarmSound;
    const nextBadgeAnim = updates.badgeAnimation;
    const hasCustomRingtoneField = Object.prototype.hasOwnProperty.call(
      updates,
      'customRingtoneName'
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
      hasCustomRingtoneField;

    if (hasPrefChange) {
      const prefPayload: Partial<CloudUserPreferences> = {};
      if (nextTheme !== undefined) prefPayload.selectedTheme = nextTheme;
      if (nextLanguage !== undefined) prefPayload.selectedLanguage = nextLanguage;
      if (nextAlarmSound !== undefined) prefPayload.alarmTone = nextAlarmSound;
      if (nextBadgeAnim !== undefined) prefPayload.selectedBadgeAnimation = nextBadgeAnim;
      if (hasCustomRingtoneField) {
        prefPayload.customRingtoneName = updates.customRingtoneName;
      }

      cloudPrefsRef.current = {
        ...cloudPrefsRef.current,
        ...prefPayload,
      };

      void saveUserPreferencesToFirestore(uid, prefPayload, cloudPrefsRef.current);
      void logUserActivity(uid, 'settings_changed', 'Updated app preferences', 'preferences', {
        ...(nextTheme !== undefined ? { theme: nextTheme } : {}),
        ...(nextLanguage !== undefined ? { language: nextLanguage } : {}),
        ...(nextAlarmSound !== undefined ? { alarmTone: nextAlarmSound } : {}),
        ...(nextBadgeAnim !== undefined ? { badgeAnimation: nextBadgeAnim } : {}),
      });
    }

    const hasProfileField =
      updates.displayName !== undefined ||
      updates.firstName !== undefined ||
      updates.lastName !== undefined ||
      updates.dob !== undefined ||
      updates.gender !== undefined ||
      updates.height !== undefined ||
      updates.heightUnit !== undefined ||
      updates.weight !== undefined ||
      updates.weightUnit !== undefined ||
      updates.avatarUrl !== undefined ||
      updates.isProfileCreated !== undefined ||
      updates.onboardingCompleted !== undefined;

    if (hasProfileField) {
      void updateUserProfileInFirestore(uid, updates);
      void logUserActivity(uid, 'profile_updated', 'Updated user profile details', uid);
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
    void saveUserPreferencesToFirestore(
      uid,
      { selectedBadgeAnimation: styleId },
      cloudPrefsRef.current
    );
    void logUserActivity(
      uid,
      'settings_changed',
      'Changed badge reveal animation',
      'preferences',
      { badgeAnimation: styleId }
    );
  };

  const handleAuthenticated = (user: AuthUser, token: string) => {
    preferredUsernameRef.current = user.username || null;
    setAuthUser(user);
    setAuthToken(token);
    setActiveTab('home');
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
    const current = auth.currentUser;
    if (current && current.emailVerified) {
      void hydrateUserCloudSession(current, user.username);
    }
  };

  const handleLogout = async () => {
    const exitingUid = authUserRef.current?.id;
    if (exitingUid && typeof navigator !== 'undefined' && navigator.onLine !== false) {
      await retryPendingFirestoreWrites(exitingUid);
    }
    resetAllCloudState();
    setAuthToken(null);
    setAuthUser(null);
    await clearLocalUserSessionCache(exitingUid);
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

  // Show loading screen during auth verification or initial Firestore data restoration
  if (authChecking || cloudLoading) {
    return (
      <div
        className={`min-h-[100dvh] w-full flex items-center justify-center transition-colors duration-300 ${
          isDark ? 'bg-[#0B1120] text-slate-300' : 'bg-neutral-50 text-slate-700'
        }`}
      >
        <div className="flex flex-col items-center gap-3 text-center px-6">
          <Layers className={`w-8 h-8 animate-pulse ${isDark ? 'text-blue-500' : 'text-blue-600'}`} />
          <span className="text-sm font-semibold tracking-wide">
            {cloudLoading ? 'Loading your TaskMaster cloud data...' : 'Checking authentication...'}
          </span>
          <span className="text-xs opacity-65">
            {cloudLoading
              ? 'Restoring habits, streaks, workouts, measurements, and settings from Firebase'
              : 'Connecting to Firebase'}
          </span>
        </div>
      </div>
    );
  }

  // Error recovery state: never overwrite cloud data with empty defaults if initial cloud load failed
  if (cloudError) {
    return (
      <div
        className={`min-h-[100dvh] w-full flex items-center justify-center p-4 transition-colors duration-300 ${
          isDark ? 'bg-[#0B1120] text-slate-200' : 'bg-neutral-50 text-slate-800'
        }`}
      >
        <div
          className={`w-full max-w-md rounded-2xl border p-6 shadow-xl text-center space-y-4 ${
            isDark ? 'bg-[#131D33] border-rose-500/30' : 'bg-white border-rose-200'
          }`}
        >
          <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-rose-500/15 text-rose-400 border border-rose-500/30">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold">Unable to Load Cloud Data</h2>
          <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
            {cloudError.friendlyMessage}
          </p>
          {cloudError.hint && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-left text-[11px] leading-relaxed border ${
                isDark
                  ? 'bg-amber-500/10 border-amber-500/25 text-amber-200'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {cloudError.hint}
            </div>
          )}
          {(cloudError.operationType || cloudError.path) && (
            <div
              className={`rounded-lg px-3 py-1.5 text-[11px] font-mono break-all border ${
                isDark
                  ? 'bg-[#0B1120]/70 border-slate-700/70 text-slate-400'
                  : 'bg-slate-50 border-slate-200 text-slate-500'
              }`}
            >
              {[
                cloudError.operationType ? `op=${cloudError.operationType}` : null,
                cloudError.path ? `path=${cloudError.path}` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                if (auth.currentUser) {
                  void hydrateUserCloudSession(auth.currentUser);
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Cloud Sync</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className={`px-4 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                isDark
                  ? 'border-slate-700 text-slate-300 hover:bg-white/5'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out</span>
            </button>
          </div>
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

  return (
    <div
      className={`app-root-canvas h-[100dvh] overflow-hidden font-sans transition-colors duration-300 flex flex-col ${
        isDark ? 'bg-[#0B1120] text-neutral-200' : 'bg-neutral-50 text-neutral-800'
      }`}
    >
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
        className={`app-topbar w-full px-4 py-2 flex justify-between items-center shrink-0 transition-colors duration-300 ${
          isDark ? 'bg-[#0B1120]' : 'bg-white'
        }`}
      >
        <div className="flex items-center gap-2">
          <Layers className={`w-5 h-5 ${isDark ? 'text-blue-500' : 'text-blue-600'}`} />
          <span className="font-bold tracking-wide">TaskMaster</span>
        </div>
        <div className="flex items-center gap-2">
          <PWAInstallButton isDark={isDark} />
          <CloudSyncBadge isDark={isDark} />
        </div>
      </div>

      <div className="w-full flex-1 flex flex-col min-h-0 bg-transparent shadow-none">
        {/* Header (Month Navigation) */}
        {activeTab === 'home' && (
          <div className="flex items-center justify-between pt-2 pb-3 px-4 shrink-0">
            <div
              className={`flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full shrink-0 ${
                isDark ? 'bg-[#131D33] border border-blue-900/40 text-white' : 'bg-neutral-200'
              }`}
            >
              <button
                onClick={handlePrevMonth}
                className={`p-1 rounded-full transition-colors ${
                  isDark ? 'hover:bg-blue-900/40' : 'hover:bg-neutral-300'
                }`}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={handleToday}
                className="text-[10px] sm:text-xs font-bold px-2 sm:px-4 min-w-[108px] sm:min-w-[136px] text-center uppercase tracking-wider whitespace-nowrap transition-colors"
              >
                {currentMonth.toLocaleDateString(language, { month: 'long', year: 'numeric' })}
              </button>
              <button
                onClick={handleNextMonth}
                className={`p-1 rounded-full transition-colors ${
                  isDark ? 'hover:bg-blue-900/40' : 'hover:bg-neutral-300'
                }`}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleToday}
                className={`px-3 py-1.5 sm:px-4 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-colors shrink-0 ${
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
                className={`p-1.5 sm:p-2 rounded-full transition-all shrink-0 flex items-center justify-center cursor-pointer shadow-sm hover:scale-105 active:scale-95 ${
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
            />
          )}
          {activeTab === 'workout' && (
            <WorkoutTracker
              workouts={workouts}
              setWorkouts={setWorkouts}
              isDark={isDark}
              language={language}
              currentMonth={currentMonth}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onToday={handleToday}
              bodyMeasurements={bodyMeasurements}
              onSaveBodyMeasurement={handleSaveBodyMeasurement}
              onLogExercise={handleLogExercise}
              onToggleExercise={handleToggleExercise}
              onDeleteExercise={handleDeleteExercise}
              onClearDayWorkout={handleClearDayWorkout}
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
            />
          )}
        </div>

        {/* Bottom Navigation */}
        <div
          className={`app-bottomnav shrink-0 flex items-center justify-around pt-1 pb-1.5 border-t mt-auto transition-colors duration-300 ${
            isDark ? 'border-blue-900/30 bg-[#0B1120]' : 'border-neutral-200 bg-neutral-50'
          }`}
        >
          <button
            onClick={() => {
              setActiveTab('home');
              handleToday();
            }}
            className={`flex flex-col items-center gap-0.5 p-1 transition-colors ${
              activeTab === 'home'
                ? isDark
                  ? 'text-white'
                  : 'text-neutral-900'
                : isDark
                ? 'text-white/70 hover:text-white'
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-medium">{t(language, 'nav.home')}</span>
          </button>
          <button
            onClick={() => setActiveTab('reminders')}
            className={`flex flex-col items-center gap-0.5 p-1 transition-colors ${
              activeTab === 'reminders'
                ? isDark
                  ? 'text-white'
                  : 'text-neutral-900'
                : isDark
                ? 'text-white/70 hover:text-white'
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <Bell className="w-5 h-5" />
            <span className="text-[10px] font-medium">{t(language, 'nav.reminders')}</span>
          </button>
          <button
            onClick={() => setActiveTab('workout')}
            className={`flex flex-col items-center gap-0.5 p-1 transition-colors ${
              activeTab === 'workout'
                ? isDark
                  ? 'text-white'
                  : 'text-neutral-900'
                : isDark
                ? 'text-white/70 hover:text-white'
                : 'text-neutral-500 hover:text-neutral-700'
            }`}
          >
            <Dumbbell className="w-5 h-5" />
            <span className="text-[10px] font-medium">{t(language, 'nav.workout') || 'Workout'}</span>
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            title={
              rankingSummary.currentRank
                ? `${rankingSummary.currentRank.emoji} ${rankingSummary.currentRank.name} (${rankingSummary.currentStreak}d)`
                : t(language, 'nav.profile')
            }
            className={`flex flex-col items-center gap-0.5 p-1 transition-colors ${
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
              <User className="w-5 h-5" />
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
            <span className="text-[10px] font-medium">
              {rankingSummary.currentRank ? rankingSummary.currentRank.name : t(language, 'nav.profile')}
            </span>
          </button>
        </div>
      </div>

      {/* Overview Modal */}
      {showOverview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200">
          <div className="absolute inset-0" onClick={() => setShowOverview(false)} />
          <div className="relative w-full max-w-4xl max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200 z-10 custom-scrollbar rounded-[24px]">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200">
          <div
            className={`w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 ${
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
                {activeAlarm.time}
              </h2>
              <p className={`text-lg mb-6 ${isDark ? 'text-neutral-300' : 'text-neutral-600'}`}>
                {activeAlarm.text}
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

      {/* Profile Setup Modal */}
      {showProfileSetup && (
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
              void updateUserProfileInFirestore(uid, payload);
              void logUserActivity(uid, 'profile_updated', 'Completed initial profile setup', uid);
            }
          }}
        />
      )}

      {/* First-Time Interactive App Walkthrough */}
      <OnboardingWalkthrough
        isOpen={showWalkthrough && !showProfileSetup}
        isDark={isDark}
        hasTasks={tasks.length > 0}
        onChangeTab={setActiveTab}
        onComplete={(openAddTask) => {
          setShowWalkthrough(false);
          setActiveTab('home');
          const uid = authUserRef.current?.id;
          if (uid) {
            cloudPrefsRef.current = {
              ...cloudPrefsRef.current,
              onboardingCompleted: true,
            };
            void updateUserProfileInFirestore(uid, { onboardingCompleted: true });
            void saveUserPreferencesToFirestore(
              uid,
              { onboardingCompleted: true },
              cloudPrefsRef.current
            );
            void logUserActivity(uid, 'settings_changed', 'Completed app walkthrough', uid);
          }
          if (openAddTask) {
            setTimeout(() => {
              setOpenAddTaskTrigger((c) => c + 1);
            }, 120);
          }
        }}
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
