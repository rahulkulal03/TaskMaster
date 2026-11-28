import React, { useState, useEffect, useMemo } from 'react';
import { Task, Completions, Reminder, Workout, BreakSettings } from './types';
import { WorkoutTracker } from "./components/WorkoutTracker";
import { HabitTable } from './components/HabitTable';
import { HabitChart } from './components/HabitChart';
import { Reminders } from './components/Reminders';
import { Profile } from './components/Profile';
import { t } from './translations';
import { subDays, addDays, format, addMonths, subMonths, startOfMonth, endOfMonth, eachDayOfInterval } from 'date-fns';
import { Dumbbell, Layers, ChevronLeft, ChevronRight, Trophy, BellRing, Home, BarChart2, LineChart as GraphIcon, Bell, User } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ProfileSetupModal } from './components/ProfileSetupModal';
import { ALARM_SOUNDS, APP_THEMES, BADGE_ANIMATION_STYLES, BadgeAnimationStyleId } from './constants';
import { playAlarmSound, stopAllAlarmSounds, playBadgeUnlockSound } from './utils/audio';
import { calculateRankingState, syncRankingStatsToStorage, getStoredBreakSettings, saveBreakSettings, isBreakDay, RANK_TIERS, RankTier } from './utils/ranking';
import { BadgeUnlockCelebration } from './components/BadgeUnlockCelebration';
import { OnboardingWalkthrough } from './components/OnboardingWalkthrough';
import { AuthScreen, AuthUser } from './components/AuthScreen';
import { supabase } from './supabaseClient.js';
import {
  readStoredJson,
  writeStoredJson,
  requestPersistentStorage,
  readBackupKey,
  writeBackupKey,
} from './utils/storage';
import confetti from 'canvas-confetti';

const playCelebrationSound = () => {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const audioCtx = new AudioContext();
    const playTone = (freq: number, type: OscillatorType, time: number, duration: number, vol: number) => {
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

    // Tada chord
    playTone(523.25, 'sine', 0, 0.2, 0.3); // C5
    playTone(659.25, 'sine', 0, 0.2, 0.3); // E5
    playTone(783.99, 'sine', 0, 0.2, 0.3); // G5
    
    playTone(523.25, 'sine', 0.2, 0.6, 0.3); // C5
    playTone(659.25, 'sine', 0.2, 0.6, 0.3); // E5
    playTone(783.99, 'sine', 0.2, 0.6, 0.3); // G5
    playTone(1046.50, 'sine', 0.2, 0.6, 0.3); // C6
  } catch (e) {
    console.warn('Audio playback failed', e instanceof Error ? e.message : e);
  }
};

export default function App() {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [showCelebration, setShowCelebration] = useState(false);
  const [unlockedBadgeCelebration, setUnlockedBadgeCelebration] = useState<{
    tier: RankTier;
    streak: number;
    rankPoints?: number;
    animationStyle?: BadgeAnimationStyleId;
    unlockedDate?: string;
  } | null>(null);
  const [badgeAnimationStyle, setBadgeAnimationStyle] = useState<BadgeAnimationStyleId>(() => {
    const migrated = localStorage.getItem('habit_badge_animation_v2');
    if (!migrated) {
      localStorage.setItem('habit_badge_animation_v2', '1');
      localStorage.setItem('habit_badge_animation', 'cinematic_particle_reveal');
      return 'cinematic_particle_reveal';
    }
    const saved = localStorage.getItem('habit_badge_animation') as BadgeAnimationStyleId | null;
    return saved && BADGE_ANIMATION_STYLES.some(s => s.id === saved) ? saved : 'cinematic_particle_reveal';
  });
  const [hasCelebratedToday, setHasCelebratedToday] = useState(false);
  const [theme, setTheme] = useState<string>(() => {
    const saved = localStorage.getItem('habit_theme');
    return saved && APP_THEMES.some(th => th.id === saved) ? saved : 'dark';
  });
  const activeThemeObj = APP_THEMES.find(th => th.id === theme) || APP_THEMES[0];
  const isDark = activeThemeObj.mode === 'dark';
  const setIsDark = (dark: boolean) => setTheme(dark ? 'dark' : 'light');

  const [activeTab, setActiveTab] = useState<'home' | 'reminders' | 'workout' | 'profile'>('home');
  const [showTodayHighlight, setShowTodayHighlight] = useState(false);
  const [showOverview, setShowOverview] = useState(false);

  useEffect(() => {
    setShowTodayHighlight(false);
  }, [activeTab]);

  const [tasks, setTasks] = useState<Task[]>(() => readStoredJson<Task[]>('habit_tasks', []));
  const [completions, setCompletions] = useState<Completions>(() => readStoredJson<Completions>('habit_completions', {}));
  const [reminders, setReminders] = useState<Reminder[]>(() => readStoredJson<Reminder[]>('habit_reminders', []));
  const [workouts, setWorkouts] = useState<Workout[]>(() => readStoredJson<Workout[]>('habit_workouts', []));
  const [activeAlarms, setActiveAlarms] = useState<Reminder[]>([]);
  const activeAlarm = activeAlarms[0] || null;
  const [snoozeDuration, setSnoozeDuration] = useState<number>(10);
  const [alarmSoundId, setAlarmSoundId] = useState<string>('alarm_1');
  const [language, setLanguage] = useState<string>('en');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [userData, setUserData] = useState<any>(null);
  const [showProfileSetup, setShowProfileSetup] = useState(false);
  const [showWalkthrough, setShowWalkthrough] = useState(false);
  const [openAddTaskTrigger, setOpenAddTaskTrigger] = useState(0);
  const [breakSettings, setBreakSettings] = useState<BreakSettings>(() => getStoredBreakSettings());
  const activeAudioRef = React.useRef<{ stop: () => void } | null>(null);
  const reminderTimeouts = React.useRef<{ [key: string]: NodeJS.Timeout }>({});

  const hasCheckedBackupRef = React.useRef(false);

  // Request persistent storage & restore from IndexedDB backup if localStorage was cleared
  useEffect(() => {
    requestPersistentStorage();

    (async () => {
      if (localStorage.getItem('habit_tasks') === null) {
        const backupTasks = await readBackupKey<Task[]>('habit_tasks');
        if (Array.isArray(backupTasks) && backupTasks.length > 0) {
          setTasks(backupTasks);
          writeStoredJson('habit_tasks', backupTasks);
        }
      }
      if (localStorage.getItem('habit_completions') === null) {
        const backupCompletions = await readBackupKey<Completions>('habit_completions');
        if (backupCompletions && Object.keys(backupCompletions).length > 0) {
          setCompletions(backupCompletions);
          writeStoredJson('habit_completions', backupCompletions);
        }
      }
      if (localStorage.getItem('habit_reminders') === null) {
        const backupReminders = await readBackupKey<Reminder[]>('habit_reminders');
        if (Array.isArray(backupReminders) && backupReminders.length > 0) {
          setReminders(backupReminders);
          writeStoredJson('habit_reminders', backupReminders);
        }
      }
      if (localStorage.getItem('habit_workouts') === null) {
        const backupWorkouts = await readBackupKey<Workout[]>('habit_workouts');
        if (Array.isArray(backupWorkouts) && backupWorkouts.length > 0) {
          setWorkouts(backupWorkouts);
          writeStoredJson('habit_workouts', backupWorkouts);
        }
      }
      hasCheckedBackupRef.current = true;
    })();

    const savedProfile = localStorage.getItem('habit_profile');
    const isProfileCompleted = localStorage.getItem('taskmaster_profile_completed');
    if (savedProfile) {
      const profile = JSON.parse(savedProfile);
      setUserData(profile);
      if (profile.alarmSound && (profile.alarmSound === 'custom' || ALARM_SOUNDS.some(s => s.id === profile.alarmSound))) {
        setAlarmSoundId(profile.alarmSound);
      } else {
        setAlarmSoundId(ALARM_SOUNDS[0]?.id || 'alarm_1');
      }
      if (profile.language) setLanguage(profile.language);
      const syncedV2 = localStorage.getItem('habit_badge_animation_v2_synced');
      if (!syncedV2) {
        localStorage.setItem('habit_badge_animation_v2_synced', '1');
        setBadgeAnimationStyle('cinematic_particle_reveal');
      } else if (profile.badgeAnimation && BADGE_ANIMATION_STYLES.some(s => s.id === profile.badgeAnimation)) {
        setBadgeAnimationStyle(profile.badgeAnimation);
      }
      
      if (!isProfileCompleted || !profile.dob || !profile.displayName || !profile.gender) {
        setShowProfileSetup(true);
      } else if (localStorage.getItem('taskmaster_onboarding_guide_seen') !== 'true') {
        setShowWalkthrough(true);
      }
    } else {
      setShowProfileSetup(true);
    }

    // Protect private pages with supabase.auth.getSession() and auth state listener
    let isMounted = true;
    const toAuthUser = (sbUser: any): AuthUser => {
      const email = sbUser.email || '';
      const meta = sbUser.user_metadata || {};
      const username =
        meta.username || meta.preferred_username || (email ? email.split('@')[0] : 'user');
      return {
        id: sbUser.id,
        username,
        email,
        displayName: meta.full_name || meta.name || username,
        avatarUrl: meta.avatar_url || meta.picture || undefined,
        authProvider: sbUser.app_metadata?.provider === 'google' ? 'google' : 'password',
        createdAt: sbUser.created_at || new Date().toISOString(),
      };
    };

    const syncSession = (session: any) => {
      if (!isMounted) return;
      if (sessionStorage.getItem('taskmaster_suppress_signup_autologin') === '1') {
        setAuthUser(null);
        setAuthToken(null);
        if (window.location.pathname !== '/login') {
          window.history.replaceState(null, '', '/login');
        }
        setAuthChecking(false);
        return;
      }
      if (session?.user && session?.access_token) {
        setAuthUser(toAuthUser(session.user));
        setAuthToken(session.access_token);
        if (window.location.pathname === '/login') {
          window.history.replaceState(null, '', '/');
        }
      } else {
        setAuthUser(null);
        setAuthToken(null);
        if (window.location.pathname !== '/login') {
          window.history.replaceState(null, '', '/login');
        }
      }
      setAuthChecking(false);
    };

    supabase.auth
      .getSession()
      .then(({ data }) => syncSession(data?.session ?? null))
      .catch(() => syncSession(null));

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      syncSession(session ?? null);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Re-verify session on browser navigation or private tab changes; redirect to /login if no session
  useEffect(() => {
    let cancelled = false;
    const verifyPrivateSession = async () => {
      if (sessionStorage.getItem('taskmaster_suppress_signup_autologin') === '1') {
        return;
      }
      try {
        const { data } = await supabase.auth.getSession();
        if (cancelled) return;
        const session = data?.session;
        if (!session?.user || !session?.access_token) {
          setAuthUser(null);
          setAuthToken(null);
          if (window.location.pathname !== '/login') {
            window.history.replaceState(null, '', '/login');
          }
        }
      } catch {
        if (!cancelled) {
          setAuthUser(null);
          setAuthToken(null);
          if (window.location.pathname !== '/login') {
            window.history.replaceState(null, '', '/login');
          }
        }
      }
    };

    verifyPrivateSession();
    window.addEventListener('popstate', verifyPrivateSession);
    return () => {
      cancelled = true;
      window.removeEventListener('popstate', verifyPrivateSession);
    };
  }, [activeTab]);

  // Sync to localStorage & IndexedDB backup
  useEffect(() => {
    localStorage.setItem('habit_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
    document.body.style.backgroundColor = activeThemeObj.bg;
  }, [theme, activeThemeObj.bg]);

  useEffect(() => {
    if (!hasCheckedBackupRef.current && localStorage.getItem('habit_tasks') === null) return;
    writeStoredJson('habit_tasks', tasks);
    writeBackupKey('habit_tasks', tasks);
  }, [tasks]);

  useEffect(() => {
    if (!hasCheckedBackupRef.current && localStorage.getItem('habit_completions') === null) return;
    writeStoredJson('habit_completions', completions);
    writeBackupKey('habit_completions', completions);
  }, [completions]);

  useEffect(() => {
    if (!hasCheckedBackupRef.current && localStorage.getItem('habit_reminders') === null) return;
    writeStoredJson('habit_reminders', reminders);
    writeBackupKey('habit_reminders', reminders);
  }, [reminders]);

  useEffect(() => {
    if (!hasCheckedBackupRef.current && localStorage.getItem('habit_workouts') === null) return;
    writeStoredJson('habit_workouts', workouts);
    writeBackupKey('habit_workouts', workouts);
  }, [workouts]);

  const handleUpdateBreakSettings = (next: BreakSettings) => {
    const saved = saveBreakSettings(next);
    setBreakSettings(saved);
  };

  const rankingSummary = useMemo(
    () => calculateRankingState(tasks, completions, undefined, breakSettings),
    [tasks, completions, breakSettings]
  );

  useEffect(() => {
    syncRankingStatsToStorage(rankingSummary);
  }, [rankingSummary]);

  useEffect(() => {
    localStorage.setItem('habit_badge_animation', badgeAnimationStyle);
  }, [badgeAnimationStyle]);

  useEffect(() => {
    if (userData) {
      localStorage.setItem('habit_profile', JSON.stringify({
        ...userData,
        alarmSound: alarmSoundId,
        language: language,
        badgeAnimation: badgeAnimationStyle
      }));
    }
  }, [userData, alarmSoundId, language, badgeAnimationStyle]);

  const handleAddTask = (title: string = 'New Task', isStarred: boolean = false) => {
    const newId = Date.now().toString() + Math.random().toString(36).substring(2);
    const newTask: Task = { 
      id: newId, 
      uid: 'local-user',
      title: title.trim() || 'New Task',
      isStarred,
      createdAt: new Date().toISOString()
    };
    
    setTasks(prev => {
      const next = [...prev, newTask].sort(
        (a, b) => Number(Boolean(b.isStarred)) - Number(Boolean(a.isStarred))
      );
      writeStoredJson('habit_tasks', next);
      writeBackupKey('habit_tasks', next);
      return next;
    });
    return newId;
  };

  const handleUpdateTask = (id: string, title: string) => {
    setTasks(prev => {
      const next = prev.map(t => t.id === id ? { ...t, title } : t);
      writeStoredJson('habit_tasks', next);
      writeBackupKey('habit_tasks', next);
      return next;
    });
  };

  const handleDeleteTask = (id: string) => {
    setTasks(prev => {
      const next = prev.filter(t => t.id !== id);
      writeStoredJson('habit_tasks', next);
      writeBackupKey('habit_tasks', next);
      return next;
    });
    setCompletions((prev: Completions) => {
      const newCompletions = { ...prev };
      delete newCompletions[id];
      writeStoredJson('habit_completions', newCompletions);
      writeBackupKey('habit_completions', newCompletions);
      return newCompletions;
    });
  };

  useEffect(() => {
    const unlockAudio = () => {
      // Just initialize audio context on first interaction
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

  const stopAllAlarmAudio = () => {
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.stop();
      } catch (err) {
        console.warn('Error stopping audio:', err);
      }
      activeAudioRef.current = null;
    }
    stopAllAlarmSounds();
  };

  const dismissAlarm = (completeTask: boolean = false) => {
    stopAllAlarmAudio();
    
    const targets = activeAlarms.length > 0 ? activeAlarms : (activeAlarm ? [activeAlarm] : []);
    const targetIds = targets.map(a => a.id);
    
    targetIds.forEach(id => cancelNotification(id));

    if (completeTask) {
      setReminders(prev => {
        return prev.map(r => {
          if (targetIds.includes(r.id)) {
            if (r.completed) return r;
            
            reminderTimeouts.current[r.id] = setTimeout(() => {
              setReminders(currentReminders => currentReminders.filter(rem => rem.id !== r.id));
              delete reminderTimeouts.current[r.id];
            }, 5000);
            
            return { ...r, completed: true, notified: true };
          }
          return r;
        });
      });
    } else {
      // Dismissed: mark all targeted alarms as notified: true so they don't immediately ring again
      setReminders(prev => prev.map(r => targetIds.includes(r.id) ? { ...r, notified: true } : r));
    }
    
    // Completely clear all active alarms so the modal and ringtone shut off
    setActiveAlarms([]);
  };

  useEffect(() => {
    // Request Web Notification permissions
    try {
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(e => console.warn('Notification permission request failed:', e));
      }
    } catch (e) {
      console.warn('Notification API blocked:', e);
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js')
        .then(registration => console.log('SW registered'))
        .catch(err => console.error('SW registration failed', err));
    }

    // Handle Capacitor Local Notification taps and request permissions
    let listenerHandle: any = null;
    (async () => {
      try {
        // Request permissions for Capacitor Local Notifications
        const permStatus = await LocalNotifications.checkPermissions();
        if (permStatus.display !== 'granted') {
          await LocalNotifications.requestPermissions();
        }

        // Create high-priority channel for alarms
        await LocalNotifications.createChannel({
          id: 'alarm_channel',
          name: 'Alarms',
          description: 'High priority alarms',
          importance: 5, // Importance.High (heads-up notification)
          visibility: 1, // Visibility.Public
          vibration: true,
        });

        // Register action types (buttons on the notification)
        await LocalNotifications.registerActionTypes({
          types: [
            {
              id: 'ALARM_ACTIONS',
              actions: [
                { id: 'dismiss', title: 'Dismiss', destructive: true },
                { id: 'snooze', title: 'Snooze (10m)' }
              ]
            }
          ]
        });

        listenerHandle = await LocalNotifications.addListener('localNotificationActionPerformed', (notificationAction: any) => {
          const numericId = notificationAction.notification.id;
          const actionId = notificationAction.actionId;
          
          setReminders(prev => {
            const reminder = prev.find(r => {
              const id = Math.abs(r.id.split('').reduce((a: number, b: string) => {
                a = ((a << 5) - a) + b.charCodeAt(0);
                return a & a;
              }, 0));
              return id === numericId;
            });
            
            if (reminder && !reminder.completed) {
              if (actionId === 'dismiss') {
                // Mark as completed
                const updated = { ...reminder, completed: true };
                return prev.map(r => r.id === reminder.id ? updated : r);
              } else if (actionId === 'snooze') {
                // Snooze for 10 minutes
                const now = new Date();
                const snoozeTime = new Date(now.getTime() + 10 * 60000);
                const newDate = format(snoozeTime, 'yyyy-MM-dd');
                const newTime = format(snoozeTime, 'HH:mm');
                const updatedReminder = { ...reminder, date: newDate, time: newTime, notified: false };
                
                // Reschedule
                setTimeout(() => {
                  scheduleNotification(updatedReminder);
                }, 100);
                
                return prev.map(r => r.id === reminder.id ? updatedReminder : r);
              } else {
                // Default tap, open app and show alarm modal
                setActiveAlarms(alarms => [...alarms, reminder]);
              }
            }
            return prev;
          });
        });
      } catch (e) {
        console.warn('Capacitor LocalNotifications listener failed:', e);
      }
    })();

    return () => {
      if (listenerHandle && typeof listenerHandle.remove === 'function') {
        listenerHandle.remove();
      }
    };
  }, []);

  const cancelNotification = async (id: string) => {
    if (!Capacitor.isNativePlatform()) return;
    try {
      const numericId = Math.abs(id.split('').reduce((a, b) => {
        a = ((a << 5) - a) + b.charCodeAt(0);
        return a & a;
      }, 0));
      await LocalNotifications.cancel({ notifications: [{ id: numericId }] });
    } catch (e) {
      console.warn('Failed to cancel local notification:', e);
    }
  };

  const scheduleNotification = async (reminder: Reminder) => {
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

        const numericId = Math.abs(reminder.id.split('').reduce((a: number, b: string) => {
          a = ((a << 5) - a) + b.charCodeAt(0);
          return a & a;
        }, 0));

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
              extra: null
            }
          ]
        });
      } catch (e) {
        console.warn('Capacitor LocalNotifications failed:', e);
      }
    } else {
      // Fallback to Web API
      try {
        if (!('Notification' in window)) return;
        if (Notification.permission !== 'granted') return;
        
        if ('serviceWorker' in navigator) {
          const registration = await navigator.serviceWorker.ready;
          if ('showTrigger' in Notification.prototype && 'TimestampTrigger' in window) {
            const soundUrl = ALARM_SOUNDS.find(s => s.id === alarmSoundId)?.url || ALARM_SOUNDS[0].url;
            await registration.showNotification('TaskMaster Reminder', {
              body: reminder.text,
              icon: '/vite.svg',
              tag: reminder.id,
              requireInteraction: true,
              // @ts-ignore
              sound: soundUrl,
              // @ts-ignore
              showTrigger: new window.TimestampTrigger(reminderTime)
            });
            console.log('Web scheduled via showTrigger');
          } else {
             // Browser doesn't support TimestampTrigger
             console.log('TimestampTrigger not supported on this browser. Notifications require keeping the app open.');
          }
        }
      } catch (err) {
        console.error('Failed to schedule text notification', err);
      }
    }
  };

  useEffect(() => {
    const playAlarm = (reminder: Reminder) => {
      if (!activeAudioRef.current) {
        try {
          activeAudioRef.current = playAlarmSound(alarmSoundId, true);
        } catch (e) {
          console.warn('Failed to start alarm sound:', e);
        }
      }
      setActiveAlarms(alarms => {
        if (alarms.some(a => a.id === reminder.id)) return alarms;
        return [...alarms, reminder];
      });
    };

    const checkReminders = () => {
      const now = new Date();

      setReminders(prev => {
        let updated = false;
        const next = prev.map(reminder => {
          if (!reminder.completed && !reminder.notified && reminder.date && reminder.time) {
            const reminderTime = new Date(`${reminder.date}T${reminder.time}`).getTime();
            const timeDiff = now.getTime() - reminderTime;
            
            // Trigger if due now or in the past (missed reminders popup on open)
            if (timeDiff >= 0) {
              playAlarm(reminder);
              
              (async () => {
                if (Capacitor.isNativePlatform()) {
                   // Already handled by OS schedule
                   return;
                } else {
                  // Fallback to Web API for foreground/background tab
                  try {
                    if ('Notification' in window && Notification.permission === 'granted') {
                      if ('serviceWorker' in navigator) {
                        navigator.serviceWorker.ready.then(registration => {
                          registration.showNotification('TaskMaster Reminder', {
                            body: reminder.text,
                            icon: '/vite.svg',
                            tag: reminder.id,
                            requireInteraction: true
                          });
                        });
                      } else {
                        new Notification('TaskMaster Reminder', {
                          body: reminder.text,
                          icon: '/vite.svg',
                          tag: reminder.id,
                          requireInteraction: true
                        });
                      }
                    }
                  } catch (e) {
                    console.warn('Notification failed:', e);
                  }
                }
              })();
              
              updated = true;
              const updatedReminder = { ...reminder, notified: true };
              return updatedReminder;
            }
          }
          return reminder;
        });
        return updated ? next : prev;
      });
    };

    const worker = new Worker('/worker.js');
    checkReminders(); // Call immediately on mount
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
    const isCompleted = !(completions[taskId]?.[dateStr]);
    
    const newCompletions = {
      ...completions,
      [taskId]: {
        ...(completions[taskId] || {}),
        [dateStr]: isCompleted
      }
    };

    setCompletions(newCompletions);
    writeStoredJson('habit_completions', newCompletions);
    writeBackupKey('habit_completions', newCompletions);

    // Check if completing this task unlocked a new rank or increased current rank (e.g. climbing back after a streak reset)
    const prevRanking = calculateRankingState(tasks, completions, undefined, breakSettings);
    const nextRanking = calculateRankingState(tasks, newCompletions, undefined, breakSettings);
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
      isCompleted &&
      nextRankIdx > prevRankIdx &&
      nextRanking.currentRank !== null;

    if (newlyUnlocked.length > 0 || rankIncreased) {
      const achievedTier =
        newlyUnlocked.length > 0
          ? newlyUnlocked[newlyUnlocked.length - 1]
          : nextRanking.currentRank!;
      syncRankingStatsToStorage(nextRanking);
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

    // Check for daily completion celebration
    if (isCompleted && dateStr === todayStr && tasks.length > 0) {
      const allCompleted = tasks.every(t => newCompletions[t.id]?.[todayStr]);
      if (allCompleted) {
        setShowCelebration(true);
        playCelebrationSound();
        
        // Multiple party popups (confetti bursts)
        const duration = 3000;
        const end = Date.now() + duration;

        const frame = () => {
          confetti({
            particleCount: 5,
            angle: 60,
            spread: 55,
            origin: { x: 0 },
            colors: ['#4F8AFB', '#FFD700', '#FF6B6B', '#4CAF50']
          });
          confetti({
            particleCount: 5,
            angle: 120,
            spread: 55,
            origin: { x: 1 },
            colors: ['#4F8AFB', '#FFD700', '#FF6B6B', '#4CAF50']
          });

          if (Date.now() < end) {
            requestAnimationFrame(frame);
          }
        };
        frame();
        
        // Hide popup and clear confetti after 3 seconds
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
  const [monthJumpTarget, setMonthJumpTarget] = useState<{ month: Date; seq: number } | null>(null);

  const handlePrevMonth = () => {
    setShowTodayHighlight(false);
    const target = startOfMonth(subMonths(currentMonth, 1));
    setCurrentMonth(target);
    setTimelineBounds(bounds =>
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
    setTimelineBounds(bounds =>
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
    setTimelineBounds(bounds => {
      let nextStart = bounds.start;
      let nextEnd = bounds.end;
      if (now < addMonths(bounds.start, 1)) nextStart = startOfMonth(subMonths(now, 3));
      if (now > subMonths(bounds.end, 1)) nextEnd = endOfMonth(addMonths(now, 3));
      return nextStart !== bounds.start || nextEnd !== bounds.end
        ? { start: nextStart, end: nextEnd }
        : bounds;
    });
    setTodayTrigger(prev => prev + 1);
  };

  const handleExtendTimeline = React.useCallback((direction: 'prev' | 'next') => {
    setTimelineBounds(bounds => {
      if (direction === 'prev') {
        return { ...bounds, start: startOfMonth(subMonths(bounds.start, 3)) };
      }
      return { ...bounds, end: endOfMonth(addMonths(bounds.end, 3)) };
    });
  }, []);

  const handleVisibleMonthChange = React.useCallback((visibleDate: Date) => {
    setCurrentMonth(prev => {
      if (
        prev.getFullYear() === visibleDate.getFullYear() &&
        prev.getMonth() === visibleDate.getMonth()
      ) {
        return prev;
      }
      return startOfMonth(visibleDate);
    });
  }, []);

  const handleAddReminder = (text: string, date: string, time: string) => {
    const newReminder: Reminder = {
      id: Date.now().toString() + Math.random().toString(36).substring(2),
      uid: 'local-user',
      text,
      date,
      time,
      completed: false,
      notified: false
    };
    setReminders(prev => [...prev, newReminder]);
    scheduleNotification(newReminder);
  };

  const handleToggleReminder = (id: string) => {
    // If an alarm is ringing or active for this reminder, immediately turn off the alarm sound and modal
    if (activeAlarm?.id === id || activeAlarms.some(a => a.id === id)) {
      stopAllAlarmAudio();
      setActiveAlarms(prev => prev.filter(a => a.id !== id));
    }

    setReminders(prev => {
      const reminder = prev.find(r => r.id === id);
      if (!reminder) return prev;
      
      const isNowCompleted = !reminder.completed;
      
      if (isNowCompleted) {
        cancelNotification(id);
        // Set a timeout to delete it after 5 seconds
        reminderTimeouts.current[id] = setTimeout(() => {
          setReminders(currentReminders => currentReminders.filter(r => r.id !== id));
          delete reminderTimeouts.current[id];
        }, 5000);
      } else {
        // Un-toggled, clear the timeout if it exists
        if (reminderTimeouts.current[id]) {
          clearTimeout(reminderTimeouts.current[id]);
          delete reminderTimeouts.current[id];
        }
        // Reschedule if it's in the future
        scheduleNotification({ ...reminder, completed: false });
      }

      const updated = { ...reminder, completed: isNowCompleted };
      return prev.map(r => r.id === id ? updated : r);
    });
  };

  const handleDeleteReminder = (id: string) => {
    if (reminderTimeouts.current[id]) {
      clearTimeout(reminderTimeouts.current[id]);
      delete reminderTimeouts.current[id];
    }
    cancelNotification(id);
    setReminders(prev => prev.filter(r => r.id !== id));
  };

  const handleUpdateReminder = (id: string, text: string, date: string, time: string) => {
    setReminders(prev => {
      const updated = prev.map(r => {
        if (r.id === id) {
          const updatedReminder = { ...r, text, date, time, notified: false };
          scheduleNotification(updatedReminder);
          return updatedReminder;
        }
        return r;
      });
      return updated;
    });
  };

  const snoozeAlarm = () => {
    stopAllAlarmAudio();

    if (activeAlarm) {
      const id = activeAlarm.id;
      cancelNotification(id);
      const now = new Date();
      const snoozeTime = new Date(now.getTime() + snoozeDuration * 60000); // snoozeDuration minutes from now
      const newDate = format(snoozeTime, 'yyyy-MM-dd');
      const newTime = format(snoozeTime, 'HH:mm');

      const updatedReminder = { ...activeAlarm, date: newDate, time: newTime, notified: false };
      
      setReminders(prev => prev.map(r => {
        if (r.id === id) return updatedReminder;
        if (activeAlarms.some(a => a.id === r.id)) return { ...r, notified: true };
        return r;
      }));
      
      scheduleNotification(updatedReminder);
    }
    setActiveAlarms([]);
  };

  const handleAuthenticated = (user: AuthUser, token: string) => {
    setAuthUser(user);
    setAuthToken(token);
    setActiveTab('home');
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/');
    }
    setUserData((prev: any) => {
      const next = {
        ...(prev || {}),
        username: user.username,
        email: user.email,
        displayName: prev?.displayName || user.displayName || user.username,
        avatarUrl: prev?.avatarUrl || user.avatarUrl,
      };
      localStorage.setItem('habit_profile', JSON.stringify(next));
      return next;
    });
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Best effort sign out
    }
    setAuthToken(null);
    setAuthUser(null);
    if (window.location.pathname !== '/login') {
      window.history.replaceState(null, '', '/login');
    }
  };

  const dates = useMemo(() => {
    return eachDayOfInterval({ start: timelineBounds.start, end: timelineBounds.end });
  }, [timelineBounds]);

  if (authChecking) {
    return (
      <div
        className={`min-h-[100dvh] w-full flex items-center justify-center transition-colors duration-300 ${
          isDark ? 'bg-[#0B1120] text-slate-300' : 'bg-neutral-50 text-slate-700'
        }`}
      >
        <div className="flex flex-col items-center gap-3">
          <Layers className={`w-7 h-7 animate-pulse ${isDark ? 'text-blue-500' : 'text-blue-600'}`} />
          <span className="text-xs font-medium tracking-wide opacity-75">Loading...</span>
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
    <div className={`app-root-canvas h-[100dvh] overflow-hidden font-sans transition-colors duration-300 flex flex-col ${isDark ? 'bg-[#0B1120] text-neutral-200' : 'bg-neutral-50 text-neutral-800'}`}>
      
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
          <div className={`p-8 rounded-2xl shadow-2xl transform animate-in zoom-in-95 duration-500 flex flex-col items-center gap-4 ${isDark ? 'bg-[#1A233A] text-white' : 'bg-white text-neutral-900'}`}>
            <div className="w-20 h-20 bg-yellow-400/20 rounded-full flex items-center justify-center text-4xl">
              🎉
            </div>
            <h2 className="text-3xl font-bold text-center">{t(language, 'home.congratulations') || 'Congratulations! 🥳'}</h2>
            <p className={`text-center max-w-[260px] ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
              {t(language, 'home.all_tasks_completed') || "You've completed all your daily tasks! Time to celebrate your amazing consistency. 🎊"}
            </p>
          </div>
        </div>
      )}

      {/* Top Bar */}
      <div className={`app-topbar w-full px-4 py-2 flex justify-between items-center shrink-0 transition-colors duration-300 ${isDark ? 'bg-[#0B1120]' : 'bg-white'}`}>
        <div className="flex items-center gap-2">
          <Layers className={`w-5 h-5 ${isDark ? 'text-blue-500' : 'text-blue-600'}`} />
          <span className="font-bold tracking-wide">TaskMaster</span>
        </div>
      </div>

      <div className="w-full flex-1 flex flex-col min-h-0 bg-transparent shadow-none">
          
          {/* Header (Month Navigation) */}
          {(activeTab === 'home') && (
            <div className="flex items-center justify-between pt-2 pb-3 px-4 shrink-0">
              <div className={`flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full shrink-0 ${isDark ? 'bg-[#131D33] border border-blue-900/40 text-white' : 'bg-neutral-200'}`}>
                <button onClick={handlePrevMonth} className={`p-1 rounded-full transition-colors ${isDark ? 'hover:bg-blue-900/40' : 'hover:bg-neutral-300'}`}>
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button onClick={handleToday} className="text-[10px] sm:text-xs font-bold px-2 sm:px-4 min-w-[108px] sm:min-w-[136px] text-center uppercase tracking-wider whitespace-nowrap transition-colors">
                  {currentMonth.toLocaleDateString(language, { month: 'long', year: 'numeric' })}
                </button>
                <button onClick={handleNextMonth} className={`p-1 rounded-full transition-colors ${isDark ? 'hover:bg-blue-900/40' : 'hover:bg-neutral-300'}`}>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={handleToday} 
                  className={`px-3 py-1.5 sm:px-4 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-colors shrink-0 ${isDark ? 'bg-[#131D33] hover:bg-[#1A2846] text-blue-200 border border-blue-900/40' : 'bg-neutral-200 hover:bg-neutral-300 text-neutral-900'}`}
                >
                  {t(language, 'nav.today')}
                </button>
                <button 
                  data-tour="analytics-btn"
                  onClick={() => setShowOverview(true)} 
                  className={`p-1.5 sm:p-2 rounded-full transition-all shrink-0 flex items-center justify-center cursor-pointer shadow-sm hover:scale-105 active:scale-95 ${isDark ? 'bg-[#131D33] hover:bg-[#1A2846] text-blue-400 border border-blue-900/40 hover:text-white' : 'bg-neutral-200 hover:bg-neutral-300 text-blue-600 hover:text-blue-700'}`}
                  title={t(language, "Analytics & Consistency")}
                  aria-label={t(language, "Analytics & Consistency")}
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
                breakSettings={breakSettings}
                onUpdateBreakSettings={handleUpdateBreakSettings}
                badgeAnimationStyle={badgeAnimationStyle}
                onSelectBadgeAnimation={setBadgeAnimationStyle}
                onPreviewBadgeAnimation={(styleId, tier, unlockedDate) => {
                  if (styleId !== 'cinematic_particle_reveal') {
                    playBadgeUnlockSound();
                  }
                  const targetTier = tier || rankingSummary.currentRank || RANK_TIERS[0];
                  setUnlockedBadgeCelebration({
                    tier: targetTier,
                    streak: unlockedDate
                      ? targetTier.badgeUnlockDay
                      : (rankingSummary.currentStreak || targetTier.badgeUnlockDay),
                    rankPoints: unlockedDate
                      ? targetTier.badgeUnlockDay
                      : (rankingSummary.rankPoints || targetTier.badgeUnlockDay),
                    animationStyle: styleId,
                    unlockedDate,
                  });
                }}
                onUpdateProfile={(updates) => {
                  setUserData((prev: any) => ({ ...prev, ...updates }));
                  if (updates.language) setLanguage(updates.language);
                  if (updates.alarmSound) setAlarmSoundId(updates.alarmSound);
                  if (updates.theme !== undefined) setTheme(updates.theme);
                  if (updates.badgeAnimation) setBadgeAnimationStyle(updates.badgeAnimation);
                }}
                onReplayGuide={() => setShowWalkthrough(true)}
                authUser={authUser}
                onLogout={handleLogout}
              />
            )}
          </div>

        {/* Bottom Navigation */}
        <div className={`app-bottomnav shrink-0 flex items-center justify-around pt-1 pb-1.5 border-t mt-auto transition-colors duration-300 ${isDark ? 'border-blue-900/30 bg-[#0B1120]' : 'border-neutral-200 bg-neutral-50'}`}>
          <button
            onClick={() => { setActiveTab('home'); handleToday(); }}
            className={`flex flex-col items-center gap-0.5 p-1 transition-colors ${activeTab === 'home' ? (isDark ? 'text-white' : 'text-neutral-900') : (isDark ? 'text-white/70 hover:text-white' : 'text-neutral-500 hover:text-neutral-700')}`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-medium">{t(language, 'nav.home')}</span>
          </button>
          <button
            onClick={() => setActiveTab('reminders')}
            className={`flex flex-col items-center gap-0.5 p-1 transition-colors ${activeTab === 'reminders' ? (isDark ? 'text-white' : 'text-neutral-900') : (isDark ? 'text-white/70 hover:text-white' : 'text-neutral-500 hover:text-neutral-700')}`}
          >
            <Bell className="w-5 h-5" />
            <span className="text-[10px] font-medium">{t(language, 'nav.reminders')}</span>
          </button>
          <button
            onClick={() => setActiveTab('workout')}
            className={`flex flex-col items-center gap-0.5 p-1 transition-colors ${activeTab === 'workout' ? (isDark ? 'text-white' : 'text-neutral-900') : (isDark ? 'text-white/70 hover:text-white' : 'text-neutral-500 hover:text-neutral-700')}`}
          >
            <Dumbbell className="w-5 h-5" />
            <span className="text-[10px] font-medium">{t(language, 'nav.workout') || 'Workout'}</span>
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            title={rankingSummary.currentRank ? `${rankingSummary.currentRank.emoji} ${rankingSummary.currentRank.name} (${rankingSummary.currentStreak}d)` : t(language, 'nav.profile')}
            className={`flex flex-col items-center gap-0.5 p-1 transition-colors ${activeTab === 'profile' ? (isDark ? 'text-white' : 'text-neutral-900') : (isDark ? 'text-white/70 hover:text-white' : 'text-neutral-500 hover:text-neutral-700')}`}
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
          <div 
            className="absolute inset-0"
            onClick={() => setShowOverview(false)}
          />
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
          <div className={`w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 ${isDark ? 'bg-[#131D33] border border-[#1E2B48]' : 'bg-white border border-slate-200'}`}>
            <div className="p-6 text-center">
              <div className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center mb-4 animate-pulse ${isDark ? 'bg-blue-500/20' : 'bg-blue-50'}`}>
                <BellRing className={`w-8 h-8 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
              </div>
              <h2 className={`text-2xl font-bold mb-2 ${isDark ? 'text-white' : 'text-neutral-900'}`}>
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
                    className={`flex-1 py-3 px-4 rounded-xl font-medium outline-none transition-colors ${isDark ? 'bg-[#0B1120] text-white border-blue-900/40 focus:border-blue-500' : 'bg-neutral-100 text-neutral-900 border-neutral-200 focus:border-blue-500'} border`}
                  >
                    <option value={5}>5 {t(language, 'alarm.min') || 'min'}</option>
                    <option value={10}>10 {t(language, 'alarm.min') || 'min'}</option>
                    <option value={15}>15 {t(language, 'alarm.min') || 'min'}</option>
                    <option value={30}>30 {t(language, 'alarm.min') || 'min'}</option>
                  </select>
                  <button
                    onClick={snoozeAlarm}
                    className={`flex-[2] py-3 px-4 rounded-xl font-medium transition-colors ${isDark ? 'bg-[#0B1120] hover:bg-[#1A2846] text-white border border-blue-900/40' : 'bg-neutral-100 hover:bg-neutral-200 text-neutral-900'}`}
                  >
                    {t(language, 'alarm.snooze') || 'Snooze'}
                  </button>
                </div>
                
                <button
                  onClick={() => dismissAlarm(false)}
                  className={`w-full py-3 px-4 rounded-xl font-medium transition-colors ${isDark ? 'bg-transparent hover:bg-white/5 text-neutral-400' : 'bg-transparent hover:bg-neutral-100 text-neutral-500'}`}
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
            setUserData((prev: any) => {
              const updated = { ...(prev || {}), ...updates };
              localStorage.setItem('habit_profile', JSON.stringify(updated));
              return updated;
            });
            setShowProfileSetup(false);
            if (localStorage.getItem('taskmaster_onboarding_guide_seen') !== 'true') {
              setShowWalkthrough(true);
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
          localStorage.setItem('taskmaster_onboarding_guide_seen', 'true');
          setShowWalkthrough(false);
          setActiveTab('home');
          if (openAddTask) {
            setTimeout(() => {
              setOpenAddTaskTrigger(c => c + 1);
            }, 120);
          }
        }}
      />

      {/* Analytics Graph Popup Modal */}
      {showOverview && (
        <div 
          onClick={() => setShowOverview(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/35 backdrop-blur-md animate-in fade-in duration-200 cursor-pointer"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto custom-scrollbar animate-in zoom-in-95 duration-200 cursor-default"
          >
            <HabitChart
              completions={completions}
              currentMonth={currentMonth}
              tasks={tasks}
              isDark={isDark}
              language={language}
              breakSettings={breakSettings}
              onClose={() => setShowOverview(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
