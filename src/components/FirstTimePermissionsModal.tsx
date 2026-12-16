import React, { useEffect, useRef, useState } from 'react';
import {
  AlarmClock,
  ArrowLeft,
  ArrowUpCircle,
  Bell,
  CheckCircle2,
  Layers,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  BrowserNotificationStatus,
  DevicePermissionsState,
  getBrowserNotificationPermission,
  getDevicePermissions,
  requestPersistentAppStorage,
  requestTaskNotificationPermission,
  saveDevicePermissions,
  unlockReminderAlarmAudio,
} from '../utils/permissions';
import { playAlarmSound } from '../utils/audio';
import { getInstalledAppVersion } from '../services/firestoreSync';

interface FirstTimePermissionsModalProps {
  isOpen: boolean;
  isDark: boolean;
  uid?: string | null;
  alarmSoundId?: string;
  initialSubView?: 'overview' | 'auto_update';
  isFirstTimeFlow?: boolean;
  onComplete: (nextPermissions: DevicePermissionsState) => void;
  onClose?: () => void;
}

type PermissionStep = 1 | 2 | 3;

export function FirstTimePermissionsModal({
  isOpen,
  isDark,
  uid,
  alarmSoundId = 'alarm_1',
  isFirstTimeFlow = true,
  onComplete,
  onClose,
}: FirstTimePermissionsModalProps) {
  const [step, setStep] = useState<PermissionStep>(1);
  const [autoUpdateAllowed, setAutoUpdateAllowed] = useState(false);
  const [notifStatus, setNotifStatus] = useState<BrowserNotificationStatus>('default');
  const [alarmAllowed, setAlarmAllowed] = useState(false);
  const [busyAction, setBusyAction] = useState<'update' | 'notif' | 'alarm' | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<string | null>(null);
  const [isTestingSound, setIsTestingSound] = useState(false);

  const testSoundRef = useRef<{ stop: () => void } | null>(null);
  const testTimerRef = useRef<number | null>(null);
  const stepAdvanceTimerRef = useRef<number | null>(null);
  const installedVersion = getInstalledAppVersion();

  const stopTestSound = () => {
    if (testTimerRef.current !== null) {
      window.clearTimeout(testTimerRef.current);
      testTimerRef.current = null;
    }
    if (testSoundRef.current) {
      try {
        testSoundRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      testSoundRef.current = null;
    }
    setIsTestingSound(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopTestSound();
      if (stepAdvanceTimerRef.current !== null) {
        window.clearTimeout(stepAdvanceTimerRef.current);
        stepAdvanceTimerRef.current = null;
      }
      return;
    }

    const saved = getDevicePermissions(uid);
    const liveNotif = getBrowserNotificationPermission();
    setStep(1);
    setAutoUpdateAllowed(saved.autoUpdateAllowed);
    setNotifStatus(liveNotif);
    setAlarmAllowed(saved.alarmPermissionGranted);
    setBusyAction(null);
    setFeedbackNotice(null);
  }, [isOpen, uid]);

  useEffect(() => {
    if (step !== 3) {
      stopTestSound();
    }
    setFeedbackNotice(null);
  }, [step]);

  useEffect(() => {
    return () => {
      stopTestSound();
      if (stepAdvanceTimerRef.current !== null) {
        window.clearTimeout(stepAdvanceTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  // Step 1: Allow Unknown Apps / Automatic Updates
  const handleToggleAutoUpdate = async (nextVal: boolean) => {
    if (busyAction) return;
    setBusyAction('update');
    if (nextVal) {
      await requestPersistentAppStorage();
    }
    setAutoUpdateAllowed(nextVal);
    saveDevicePermissions(uid, { autoUpdateAllowed: nextVal });
    setBusyAction(null);
  };

  const handleAllowAutoUpdateAndNext = async () => {
    if (busyAction) return;
    setBusyAction('update');
    await requestPersistentAppStorage();
    setAutoUpdateAllowed(true);
    saveDevicePermissions(uid, { autoUpdateAllowed: true });
    setBusyAction(null);
    setStep(2);
  };

  const handleSkipAutoUpdate = () => {
    saveDevicePermissions(uid, { autoUpdateAllowed });
    setStep(2);
  };

  // Step 2: Task Reminder Notifications
  const handleAllowNotifications = async () => {
    if (busyAction) return;
    setBusyAction('notif');
    setFeedbackNotice(null);

    const result = await requestTaskNotificationPermission();
    setNotifStatus(result);
    const granted = result === 'granted';
    saveDevicePermissions(uid, { notificationsGranted: granted });
    setBusyAction(null);

    if (granted) {
      stepAdvanceTimerRef.current = window.setTimeout(() => {
        setStep(3);
      }, 420);
    } else if (result === 'denied') {
      setFeedbackNotice(
        'Notifications are blocked by your browser or device settings. Enable notifications in site settings so task alerts pop up reliably.'
      );
    } else if (result === 'unsupported') {
      setFeedbackNotice(
        'System notifications are unavailable in this browser view. TaskMaster will show in-app alerts when reminders are due.'
      );
    }
  };

  // Step 3: Reminder Alarm & Sound
  const handleToggleTestSound = async () => {
    if (isTestingSound) {
      stopTestSound();
      return;
    }
    await unlockReminderAlarmAudio();
    setIsTestingSound(true);
    const controller = playAlarmSound(alarmSoundId || 'alarm_1', false, () => {
      setIsTestingSound(false);
      testSoundRef.current = null;
    });
    testSoundRef.current = controller;
    testTimerRef.current = window.setTimeout(() => {
      stopTestSound();
    }, 2600);
  };

  const handleAllowAlarmAndFinish = async () => {
    if (busyAction) return;
    stopTestSound();
    setBusyAction('alarm');
    await unlockReminderAlarmAudio();
    await requestPersistentAppStorage();

    setAlarmAllowed(true);
    const saved = saveDevicePermissions(uid, {
      promptCompleted: true,
      autoUpdateAllowed,
      notificationsGranted: notifStatus === 'granted',
      alarmPermissionGranted: true,
    });
    setBusyAction(null);
    onComplete(saved);
  };

  const handleFinishWithoutAlarm = () => {
    stopTestSound();
    const saved = saveDevicePermissions(uid, {
      promptCompleted: true,
      autoUpdateAllowed,
      notificationsGranted: notifStatus === 'granted',
      alarmPermissionGranted: alarmAllowed,
    });
    onComplete(saved);
  };

  const notifGranted = notifStatus === 'granted';

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="permissions-step-title"
    >
      <div
        className={`relative w-full max-w-[400px] max-h-[90dvh] overflow-y-auto custom-scrollbar rounded-2xl border p-5 sm:p-6 shadow-2xl animate-in zoom-in-95 duration-200 ${
          isDark
            ? 'bg-[#131D33] border-blue-900/50 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Top Progress & Navigation Header */}
        <div className="space-y-3 mb-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => (s > 1 ? ((s - 1) as PermissionStep) : 1))}
                  className={`flex items-center gap-1.5 text-xs font-semibold px-2 py-1 -ml-2 rounded-lg cursor-pointer transition-colors ${
                    isDark
                      ? 'text-slate-300 hover:text-white hover:bg-white/5'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              ) : (
                <span
                  className={`text-[11px] font-bold uppercase tracking-[0.16em] ${
                    isDark ? 'text-blue-400' : 'text-blue-600'
                  }`}
                >
                  {isFirstTimeFlow ? 'FIRST-TIME PERMISSIONS' : 'APP PERMISSIONS'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`text-[11px] font-bold tabular-nums ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                Step {step} of 3
              </span>
              {!isFirstTimeFlow && onClose && (
                <button
                  type="button"
                  onClick={() => {
                    stopTestSound();
                    onClose();
                  }}
                  aria-label="Close permissions"
                  className={`p-1 rounded-lg cursor-pointer ${
                    isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* 3-Segment Step Bar */}
          <div className="grid grid-cols-3 gap-1.5">
            {[1, 2, 3].map((idx) => {
              const active = idx <= step;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={isFirstTimeFlow && idx > step}
                  onClick={() => {
                    if (!isFirstTimeFlow || idx <= step) {
                      setStep(idx as PermissionStep);
                    }
                  }}
                  aria-label={`Permission step ${idx}`}
                  className={`h-1.5 rounded-full transition-all ${
                    active
                      ? isDark
                        ? 'bg-blue-500'
                        : 'bg-[#284A8A]'
                      : isDark
                      ? 'bg-slate-800'
                      : 'bg-slate-200'
                  } ${!isFirstTimeFlow || idx <= step ? 'cursor-pointer' : 'cursor-default'}`}
                />
              );
            })}
          </div>
        </div>

        {/* STEP 1 OF 3: Install Unknown Apps / Automatic Updates */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 ${
                  isDark
                    ? 'bg-blue-600/20 border-blue-500/40 text-blue-400'
                    : 'bg-blue-50 border-blue-200 text-blue-600'
                }`}
              >
                <Layers className="w-6 h-6" />
              </div>
              <div>
                <span
                  className={`block text-[10px] font-bold uppercase tracking-[0.16em] ${
                    isDark ? 'text-blue-400' : 'text-blue-600'
                  }`}
                >
                  INSTALL UNKNOWN APPS
                </span>
                <h2
                  id="permissions-step-title"
                  className="text-lg font-bold tracking-tight"
                >
                  TaskMaster · v{installedVersion}
                </h2>
              </div>
            </div>

            {/* Screenshot-faithful rounded toggle row */}
            <button
              type="button"
              role="switch"
              aria-checked={autoUpdateAllowed}
              disabled={busyAction === 'update'}
              onClick={() => void handleToggleAutoUpdate(!autoUpdateAllowed)}
              className={`w-full rounded-2xl border px-4 py-4 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
                isDark
                  ? 'bg-[#0B1120] border-blue-900/50 hover:border-blue-700/60'
                  : 'bg-slate-50 border-slate-200 hover:border-blue-300'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <ArrowUpCircle
                  className={`w-5 h-5 shrink-0 ${
                    autoUpdateAllowed
                      ? 'text-emerald-400'
                      : isDark
                      ? 'text-blue-400'
                      : 'text-blue-600'
                  }`}
                />
                <span className="text-sm font-semibold leading-snug">
                  Allow unknown apps &amp; automatic updates to be installed
                </span>
              </div>
              <span
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                  autoUpdateAllowed
                    ? 'bg-[#284A8A] border-blue-400/50'
                    : isDark
                    ? 'bg-slate-700 border-slate-600'
                    : 'bg-slate-300 border-slate-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    autoUpdateAllowed ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </span>
            </button>

            <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Allowing updates from this source lets TaskMaster download and install new updates automatically whenever a release is published. Your login and personal data always stay preserved.
            </p>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                disabled={busyAction === 'update'}
                onClick={() => void handleAllowAutoUpdateAndNext()}
                className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-bold text-xs uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{autoUpdateAllowed ? 'Allowed · Next' : 'Allow & Next'}</span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleSkipAutoUpdate}
                className={`w-full min-h-[42px] py-2.5 px-4 rounded-xl border font-semibold text-xs uppercase tracking-wider transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-transparent border-blue-900/40 text-slate-300 hover:bg-white/5 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                Skip for Now
              </button>
            </div>
          </div>
        )}

        {/* STEP 2 OF 3: Task Reminder Notifications */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 ${
                  notifGranted
                    ? isDark
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-600'
                    : isDark
                    ? 'bg-blue-600/20 border-blue-500/40 text-blue-400'
                    : 'bg-blue-50 border-blue-200 text-blue-600'
                }`}
              >
                <Bell className="w-6 h-6" />
              </div>
              <div>
                <span
                  className={`block text-[10px] font-bold uppercase tracking-[0.16em] ${
                    isDark ? 'text-blue-400' : 'text-blue-600'
                  }`}
                >
                  TASK REMINDER PERMISSION
                </span>
                <h2
                  id="permissions-step-title"
                  className="text-lg font-bold tracking-tight"
                >
                  Task Notifications
                </h2>
              </div>
            </div>

            <div
              className={`rounded-2xl border p-4 space-y-2.5 ${
                isDark
                  ? 'bg-[#0B1120] border-blue-900/40'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Show Task &amp; Reminder Alerts</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                    notifGranted
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : notifStatus === 'denied'
                      ? 'bg-rose-500/15 text-rose-400'
                      : isDark
                      ? 'bg-slate-800 text-slate-300'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {notifGranted
                    ? 'Allowed'
                    : notifStatus === 'denied'
                    ? 'Blocked'
                    : notifStatus === 'unsupported'
                    ? 'In-App Only'
                    : 'Needed'}
                </span>
              </div>
              <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                TaskMaster sends notifications when a scheduled task or reminder reaches its time, so you stay on track even if the app is minimized.
              </p>
            </div>

            {feedbackNotice && (
              <div
                className={`rounded-xl border px-3 py-2.5 text-xs leading-relaxed ${
                  isDark
                    ? 'bg-amber-950/35 border-amber-500/35 text-amber-200'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                {feedbackNotice}
              </div>
            )}

            <div className="space-y-2 pt-2">
              {notifGranted ? (
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-bold text-xs uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Allowed · Next: Reminder Alarm</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyAction === 'notif'}
                  onClick={() => void handleAllowNotifications()}
                  className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-bold text-xs uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  <Bell className="w-4 h-4" />
                  <span>
                    {busyAction === 'notif'
                      ? 'Requesting Permission...'
                      : notifStatus === 'denied'
                      ? 'Retry Notification Permission'
                      : 'Allow Notifications'}
                  </span>
                </button>
              )}

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => setStep(3)}
                className={`w-full min-h-[42px] py-2.5 px-4 rounded-xl border font-semibold text-xs uppercase tracking-wider transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-transparent border-blue-900/40 text-slate-300 hover:bg-white/5 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {notifStatus === 'denied' || notifStatus === 'unsupported'
                  ? 'Continue to Alarm'
                  : 'Not Now'}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3 OF 3: Reminder Alarm & Sound */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center border shrink-0 ${
                  alarmAllowed
                    ? isDark
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-600'
                    : isDark
                    ? 'bg-blue-600/20 border-blue-500/40 text-blue-400'
                    : 'bg-blue-50 border-blue-200 text-blue-600'
                }`}
              >
                <AlarmClock className="w-6 h-6" />
              </div>
              <div>
                <span
                  className={`block text-[10px] font-bold uppercase tracking-[0.16em] ${
                    isDark ? 'text-blue-400' : 'text-blue-600'
                  }`}
                >
                  ALARM &amp; SOUND PERMISSION
                </span>
                <h2
                  id="permissions-step-title"
                  className="text-lg font-bold tracking-tight"
                >
                  Reminder Alarm
                </h2>
              </div>
            </div>

            <div
              className={`rounded-2xl border p-4 space-y-3 ${
                isDark
                  ? 'bg-[#0B1120] border-blue-900/40'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">High-Priority Alarm &amp; Audio</span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                    alarmAllowed
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : isDark
                      ? 'bg-slate-800 text-slate-300'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {alarmAllowed ? 'Ready' : 'Needed'}
                </span>
              </div>
              <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Allows TaskMaster to unlock device audio playback, vibrate, and ring your chosen alarm sound immediately when a reminder time arrives.
              </p>

              <button
                type="button"
                onClick={() => void handleToggleTestSound()}
                className={`w-full py-2 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  isTestingSound
                    ? isDark
                      ? 'bg-blue-500/20 border-blue-500/40 text-blue-300'
                      : 'bg-blue-50 border-blue-300 text-blue-700'
                    : isDark
                    ? 'bg-[#131D33] border-blue-900/50 text-slate-200 hover:bg-[#1A2846]'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {isTestingSound ? (
                  <>
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop Test Alarm Sound</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Test Alarm Sound</span>
                  </>
                )}
              </button>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                disabled={busyAction === 'alarm'}
                onClick={() => void handleAllowAlarmAndFinish()}
                className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-bold text-xs uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {busyAction === 'alarm'
                    ? 'Enabling Alarm...'
                    : 'Allow Alarm & Finish'}
                </span>
              </button>

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleFinishWithoutAlarm}
                className={`w-full min-h-[42px] py-2.5 px-4 rounded-xl border font-semibold text-xs uppercase tracking-wider transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-transparent border-blue-900/40 text-slate-300 hover:bg-white/5 hover:text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                Finish Without Alarm
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
