import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Reminder, Task } from '../types';
import { 
  ChevronLeft, 
  ChevronRight, 
  Check, 
  Plus, 
  Trash2, 
  Pencil, 
  Calendar, 
  Clock, 
  X,
  Layers,
  Bell,
  AlarmClock,
  CheckCircle2,
  Volume2,
  Square
} from 'lucide-react';
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  eachDayOfInterval, 
  isSameDay, 
  isSameMonth, 
  isToday 
} from 'date-fns';
import { DateTimePickerModal } from './DateTimePickerModal';
import { motion } from 'motion/react';
import { t, translateTerm } from '../translations';
import { formatTime12Hour } from '../services/localSync';
import {
  APP_PERMISSIONS_EVENT,
  BrowserNotificationStatus,
  getBrowserNotificationPermission,
  getDevicePermissions,
  requestPersistentAppStorage,
  requestTaskNotificationPermission,
  saveDevicePermissions,
  unlockReminderAlarmAudio,
} from '../utils/permissions';
import { playAlarmSound } from '../utils/audio';

interface RemindersProps {
  reminders?: Reminder[];
  onAdd?: (text: string, date: string, time: string) => void;
  onToggle?: (id: string) => void;
  onDelete?: (id: string) => void;
  onUpdate?: (id: string, text: string, date: string, time: string) => void;
  isDark: boolean;
  language: string;
  tasks?: Task[];
  uid?: string | null;
  alarmSoundId?: string;
}

export function Reminders({
  reminders = [],
  onAdd,
  onToggle,
  onDelete,
  onUpdate,
  isDark,
  language,
  uid,
  alarmSoundId = 'alarm_1',
}: RemindersProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const fabDraggedRef = useRef(false);

  // Permission state for notifications and reminder alarm
  const [notifStatus, setNotifStatus] = useState<BrowserNotificationStatus>(() =>
    getBrowserNotificationPermission()
  );
  const [alarmAllowed, setAlarmAllowed] = useState<boolean>(
    () => getDevicePermissions(uid).alarmPermissionGranted
  );
  const [showPermissionPopup, setShowPermissionPopup] = useState<boolean>(false);
  const [permissionStep, setPermissionStep] = useState<'notification' | 'alarm'>('notification');
  const [permBusy, setPermBusy] = useState<boolean>(false);
  const [permFeedback, setPermFeedback] = useState<string | null>(null);
  const [isTestingSound, setIsTestingSound] = useState<boolean>(false);
  const autoPromptShownRef = useRef<boolean>(false);
  const testSoundRef = useRef<{ stop: () => void } | null>(null);
  const testTimerRef = useRef<number | null>(null);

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
    const syncPermState = () => {
      const liveNotif = getBrowserNotificationPermission();
      const saved = getDevicePermissions(uid);
      setNotifStatus(liveNotif);
      setAlarmAllowed(saved.alarmPermissionGranted);
    };
    syncPermState();
    window.addEventListener(APP_PERMISSIONS_EVENT, syncPermState);
    return () => {
      window.removeEventListener(APP_PERMISSIONS_EVENT, syncPermState);
      stopTestSound();
    };
  }, [uid]);

  const notifGranted = notifStatus === 'granted';
  const needsReminderPermission = !notifGranted || !alarmAllowed;

  useEffect(() => {
    if (needsReminderPermission && !autoPromptShownRef.current) {
      autoPromptShownRef.current = true;
      setPermissionStep(!notifGranted ? 'notification' : 'alarm');
      setPermFeedback(null);
      setShowPermissionPopup(true);
    }
  }, [needsReminderPermission, notifGranted]);

  const openReminderPermissionPopup = () => {
    const liveNotif = getBrowserNotificationPermission();
    const saved = getDevicePermissions(uid);
    setNotifStatus(liveNotif);
    setAlarmAllowed(saved.alarmPermissionGranted);
    setPermissionStep(liveNotif !== 'granted' ? 'notification' : 'alarm');
    setPermFeedback(null);
    setShowPermissionPopup(true);
  };

  const handleAllowNotificationInPopup = async () => {
    if (permBusy) return;
    setPermBusy(true);
    setPermFeedback(null);
    const result = await requestTaskNotificationPermission();
    setNotifStatus(result);
    saveDevicePermissions(uid, { notificationsGranted: result === 'granted' });
    setPermBusy(false);

    if (result === 'granted') {
      if (!alarmAllowed) {
        setPermissionStep('alarm');
      } else {
        setShowPermissionPopup(false);
      }
    } else if (result === 'denied') {
      setPermFeedback(
        'Notifications are blocked in your browser or device settings. Enable site notifications to receive task alerts.'
      );
    } else if (result === 'unsupported') {
      setPermFeedback(
        'System notifications are unavailable here, so TaskMaster will show in-app alerts.'
      );
    }
  };

  const handleTestAlarmSound = async () => {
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

  const handleAllowAlarmInPopup = async () => {
    if (permBusy) return;
    stopTestSound();
    setPermBusy(true);
    await unlockReminderAlarmAudio();
    await requestPersistentAppStorage();
    setAlarmAllowed(true);
    saveDevicePermissions(uid, {
      alarmPermissionGranted: true,
      notificationsGranted: notifStatus === 'granted',
    });
    setPermBusy(false);
    setShowPermissionPopup(false);
  };

  // Calendar state
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [currentMonth, setCurrentMonth] = useState<Date>(new Date());

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null);
  const [showPickerModal, setShowPickerModal] = useState(false);

  // Form state
  const [taskName, setTaskName] = useState('');
  const [reminderDate, setReminderDate] = useState('');
  const [reminderTime, setReminderTime] = useState('');
  const [dateTimeError, setDateTimeError] = useState<string | null>(null);

  const isPastReminderDateTime = (dateStr: string, timeStr: string): boolean => {
    if (!dateStr) return false;
    const dParts = dateStr.trim().split('-').map(Number);
    if (dParts.length !== 3 || dParts.some((n) => !Number.isFinite(n))) return false;
    const [y, m, d] = dParts;
    const now = new Date();
    if (!timeStr || !timeStr.trim()) {
      const targetDayMs = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
      const todayStartMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      return targetDayMs < todayStartMs;
    }
    const tParts = timeStr.trim().split(':').map(Number);
    const hh = Number.isFinite(tParts[0]) ? tParts[0] : 0;
    const mm = Number.isFinite(tParts[1]) ? tParts[1] : 0;
    const targetMs = new Date(y, m - 1, d, hh, mm, 0, 0).getTime();
    const currentMinuteMs = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      now.getHours(),
      now.getMinutes(),
      0,
      0
    ).getTime();
    return targetMs < currentMinuteMs;
  };

  // Calculate calendar days
  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(currentMonth);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 0 }); // Sunday first
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 0 });
    return eachDayOfInterval({ start: startDate, end: endDate });
  }, [currentMonth]);

  // Group reminders by date for fast lookup
  const remindersByDate = useMemo(() => {
    const map: { [key: string]: Reminder[] } = {};
    reminders.forEach(r => {
      if (r.date) {
        if (!map[r.date]) map[r.date] = [];
        map[r.date].push(r);
      }
    });
    return map;
  }, [reminders]);

  // Filter mode: default 'all' (keeps all reminders visible one by one) or 'selected'
  const [filterMode, setFilterMode] = useState<'all' | 'selected'>('all');

  // Reminders for currently selected date
  const selectedDateKey = format(selectedDate, 'yyyy-MM-dd');
  const dateReminders = remindersByDate[selectedDateKey] || [];

  // Displayed reminders: keep timeless/no-date reminders visible at the top of All Reminders until completed
  const displayedReminders = useMemo(() => {
    const list = filterMode === 'selected' ? dateReminders : reminders;
    return [...list].sort((a, b) => {
      if (Boolean(a.completed) !== Boolean(b.completed)) {
        return a.completed ? 1 : -1;
      }
      const hasDateA = Boolean(a.date);
      const hasDateB = Boolean(b.date);
      if (hasDateA !== hasDateB) {
        return hasDateA ? 1 : -1;
      }
      const dateA = a.date ? `${a.date}T${a.time || '99:99'}` : '';
      const dateB = b.date ? `${b.date}T${b.time || '99:99'}` : '';
      return dateA.localeCompare(dateB);
    });
  }, [filterMode, dateReminders, reminders]);

  // Handlers for month navigation
  const handlePrevMonth = () => {
    setCurrentMonth(prev => subMonths(prev, 1));
  };

  const handleNextMonth = () => {
    setCurrentMonth(prev => addMonths(prev, 1));
  };

  const handleGoToday = () => {
    const today = new Date();
    setSelectedDate(today);
    setCurrentMonth(today);
  };

  const handleSelectDate = (date: Date) => {
    setSelectedDate(date);
    if (!isSameMonth(date, currentMonth)) {
      setCurrentMonth(date);
    }
  };

  // Modal open helpers
  const handleOpenNewReminder = () => {
    setEditingReminder(null);
    setTaskName('');
    // Leave date and time blank by default so user can set them explicitly
    setReminderDate('');
    setReminderTime('');
    setDateTimeError(null);
    setShowModal(true);
  };

  const handleOpenEdit = (reminder: Reminder) => {
    setEditingReminder(reminder);
    setTaskName(reminder.text || reminder.taskName || '');
    setReminderDate(reminder.date || '');
    setReminderTime(reminder.time || '');
    setDateTimeError(null);
    setShowModal(true);
  };

  const handleDateTimeConfirmed = (dateTimeStr: string) => {
    if (!dateTimeStr) {
      setReminderDate('');
      setReminderTime('');
      setDateTimeError(null);
      if (taskName.trim()) {
        if (editingReminder && onUpdate) {
          onUpdate(editingReminder.id, taskName.trim(), '', '');
        } else if (onAdd) {
          onAdd(taskName.trim(), '', '');
        }
        setFilterMode('all');
        setShowModal(false);
        setShowPickerModal(false);
        setEditingReminder(null);
        setTaskName('');
        setReminderDate('');
        setReminderTime('');
        setDateTimeError(null);
        return;
      }
      setShowPickerModal(false);
      return;
    }

    const [d, t] = dateTimeStr.split('T');
    const finalDate = d || '';
    const finalTime = t || '';
    if (isPastReminderDateTime(finalDate, finalTime)) {
      setDateTimeError('Cannot set a previous date or time. Choose current or future.');
      setShowPickerModal(false);
      return;
    }
    setDateTimeError(null);
    setReminderDate(finalDate);
    setReminderTime(finalTime);

    // If task name is already entered, pressing Confirm in the Date & Time picker directly adds the reminder!
    if (taskName.trim() && finalDate) {
      if (editingReminder && onUpdate) {
        onUpdate(editingReminder.id, taskName.trim(), finalDate, finalTime);
      } else if (onAdd) {
        onAdd(taskName.trim(), finalDate, finalTime);
        try {
          const addedDate = new Date(finalDate + 'T00:00:00');
          if (!isNaN(addedDate.getTime())) {
            setSelectedDate(addedDate);
            setCurrentMonth(addedDate);
          }
        } catch (err) {
          // Fallback
        }
      }

      // Close both modals immediately, reset state
      setShowModal(false);
      setShowPickerModal(false);
      setEditingReminder(null);
      setTaskName('');
      setReminderDate('');
      setReminderTime('');
      setDateTimeError(null);
      return;
    }
    setShowPickerModal(false);
  };

  const handleSaveReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskName.trim()) return;

    const finalDate = reminderDate.trim();
    const finalTime = finalDate ? reminderTime.trim() : '';

    if (finalDate && isPastReminderDateTime(finalDate, finalTime)) {
      setDateTimeError('Cannot set a previous date or time. Please pick a current or future time.');
      return;
    }
    setDateTimeError(null);

    if (editingReminder && onUpdate) {
      onUpdate(editingReminder.id, taskName.trim(), finalDate, finalTime);
      if (!finalDate) {
        setFilterMode('all');
      }
    } else if (onAdd) {
      onAdd(taskName.trim(), finalDate, finalTime);
      if (finalDate) {
        try {
          const addedDate = new Date(finalDate + 'T00:00:00');
          if (!isNaN(addedDate.getTime())) {
            setSelectedDate(addedDate);
            setCurrentMonth(addedDate);
          }
        } catch (err) {
          // Fallback
        }
      }
      setFilterMode('all');
    }

    setShowModal(false);
    setEditingReminder(null);
    setTaskName('');
    setReminderDate('');
    setReminderTime('');
    setDateTimeError(null);
  };

  const formatBadgeDate = (dateStr: string) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr + 'T00:00:00');
      if (isNaN(d.getTime())) return dateStr;
      if (isToday(d)) return translateTerm(language, 'Today');
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      if (isSameDay(d, tomorrow)) return translateTerm(language, 'Tomorrow');
      return d.toLocaleDateString(language, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // Formatted display string for "Select Date & Time" input
  const displayDateTime = useMemo(() => {
    if (!reminderDate) return '';
    try {
      const parsedDate = new Date(reminderDate + 'T00:00:00');
      if (isNaN(parsedDate.getTime())) return '';
      const datePart = parsedDate.toLocaleDateString(language, { month: 'short', day: 'numeric', year: 'numeric' });
      return reminderTime ? `${datePart} · ${formatTime12Hour(reminderTime)}` : `${datePart} · No time`;
    } catch {
      return '';
    }
  }, [reminderDate, reminderTime, language]);

  return (
    <div
      ref={containerRef}
      className={`relative w-full max-w-md sm:max-w-xl mx-auto flex-1 flex flex-col min-h-0 px-3 sm:px-4 py-2 select-none overflow-y-auto custom-scrollbar ${
        isDark ? 'text-white' : 'text-slate-800'
      }`}
    >

      {/* Calendar Card (Matches Screenshot 1) */}
      <div className={`rounded-2xl sm:rounded-3xl border p-3.5 sm:p-5 shadow-xl shrink-0 transition-colors ${
        isDark 
          ? 'bg-[#131D33] border-slate-800/80 text-white' 
          : 'bg-white border-slate-200 text-slate-900 shadow-sm'
      }`}>
        {/* Calendar Header Row */}
        <div className="flex items-center justify-between gap-2">
          {/* Month Pill Navigation: < MONTH YEAR > (Home page icon style) */}
          <div className={`flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-3 py-1 rounded-full min-w-0 shrink ${
            isDark ? 'bg-[#131D33] border border-blue-900/40 text-white' : 'bg-neutral-200 text-neutral-900'
          }`}>
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous Month"
              className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer ${
                isDark ? 'hover:bg-blue-900/40' : 'hover:bg-neutral-300'
              }`}
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleGoToday}
              className="text-[11px] sm:text-xs font-bold px-1.5 sm:px-3 max-w-[145px] sm:max-w-none truncate uppercase tracking-wider whitespace-nowrap cursor-pointer hover:text-blue-400 transition-colors"
              title="Current Month"
            >
              {currentMonth.toLocaleDateString(language, { month: 'long', year: 'numeric' })}
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next Month"
              className={`w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer ${
                isDark ? 'hover:bg-blue-900/40' : 'hover:bg-neutral-300'
              }`}
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* TODAY Button (Home page style) */}
          <button
            type="button"
            onClick={handleGoToday}
            className={`min-h-[36px] px-3 sm:px-4 rounded-full text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-colors shrink-0 cursor-pointer ${
              isDark 
                ? 'bg-[#131D33] hover:bg-[#1A2846] text-blue-200 border border-blue-900/40' 
                : 'bg-neutral-200 hover:bg-neutral-300 text-neutral-900'
            }`}
          >
            {t(language, 'nav.today')}
          </button>
        </div>

        {/* Days of Week Row */}
        <div className="grid grid-cols-7 text-center mt-4 sm:mt-5 mb-2 text-xs font-bold tracking-wider text-slate-400">
          {calendarDays.slice(0, 7).map((d, i) => (
            <div key={i} className="py-1 uppercase">
              {d.toLocaleDateString(language, { weekday: 'narrow' })}
            </div>
          ))}
        </div>

        {/* Days of Month Grid */}
        <div className="grid grid-cols-7 gap-y-1.5 sm:gap-y-2 text-center text-sm font-medium">
          {calendarDays.map((day, idx) => {
            const isSelected = isSameDay(day, selectedDate);
            const isCurrentMonth = isSameMonth(day, currentMonth);
            const isDayToday = isToday(day);
            const dayKey = format(day, 'yyyy-MM-dd');
            const hasReminders = (remindersByDate[dayKey]?.length || 0) > 0;

            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleSelectDate(day)}
                className={`relative w-9 h-9 sm:w-10 sm:h-10 mx-auto flex flex-col items-center justify-center rounded-xl transition-all ${
                  isSelected
                    ? 'bg-[#2563EB] text-white font-bold shadow-md shadow-blue-500/40 scale-105'
                    : isCurrentMonth
                    ? isDark
                      ? 'text-slate-200 hover:text-white hover:bg-white/5 active:scale-95'
                      : 'text-slate-800 hover:bg-slate-100 active:scale-95'
                    : isDark
                    ? 'text-slate-600 hover:text-slate-400'
                    : 'text-slate-300 hover:text-slate-500'
                }`}
              >
                <span className={`text-xs sm:text-sm ${isSelected ? 'font-bold' : ''}`}>
                  {format(day, 'd')}
                </span>
                
                {/* Subtle reminder dot indicator */}
                {hasReminders && !isSelected && (
                  <span className={`w-1 h-1 rounded-full mt-0.5 ${isDark ? 'bg-blue-400' : 'bg-blue-600'}`} />
                )}
                {isDayToday && !isSelected && !hasReminders && (
                  <span className={`w-1 h-1 rounded-full mt-0.5 ${isDark ? 'bg-slate-500' : 'bg-slate-400'}`} />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Reminders Section Header: Default left side current date, right side all icon */}
      <div className="mt-5 mb-3 px-1 flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h3 className={`text-xs sm:text-sm font-bold tracking-wider uppercase ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
            {filterMode === 'selected' 
              ? `${isToday(selectedDate) ? translateTerm(language, 'Today') : selectedDate.toLocaleDateString(language, { weekday: 'long', month: 'short', day: 'numeric' })} (${dateReminders.length})` 
              : `${translateTerm(language, 'All Reminders')} (${reminders.length})`}
          </h3>
        </div>

        {/* Tab Controls: Default left side current date, right side all icon */}
        <div className={`flex items-center gap-1 p-1 rounded-xl border transition-colors ${
          isDark ? 'bg-[#0B1120] border-slate-800' : 'bg-slate-200/80 border-slate-300'
        }`}>
          {/* Default Left: Current Date */}
          <button
            type="button"
            onClick={() => setFilterMode('selected')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              filterMode === 'selected'
                ? 'bg-blue-600 text-white font-bold shadow-sm'
                : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
            title="Current / selected date reminders"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>{isToday(selectedDate) ? translateTerm(language, 'Today') : selectedDate.toLocaleDateString(language, { month: 'short', day: 'numeric' })} ({dateReminders.length})</span>
          </button>

          {/* Right: All Icon */}
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              filterMode === 'all'
                ? 'bg-blue-600 text-white font-bold shadow-sm'
                : isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
            title="All reminders"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{translateTerm(language, 'All')} ({reminders.length})</span>
          </button>
        </div>
      </div>

      {/* Permission Prompt Banner if Notification or Alarm is not yet allowed */}
      {needsReminderPermission && (
        <div
          className={`mt-4 rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
            isDark
              ? 'bg-[#131D33] border-blue-500/35 text-blue-100'
              : 'bg-blue-50 border-blue-200 text-blue-950'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                isDark
                  ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                  : 'bg-white border-blue-200 text-blue-600'
              }`}
            >
              {!notifGranted ? <Bell className="w-4 h-4" /> : <AlarmClock className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold leading-snug">
                {!notifGranted && !alarmAllowed
                  ? 'Allow notifications & reminder alarm'
                  : !notifGranted
                  ? 'Allow task reminder notifications'
                  : 'Allow reminder alarm sound'}
              </p>
              <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Tap Give Permission so reminders alert &amp; ring on time.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openReminderPermissionPopup}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            Give Permission
          </button>
        </div>
      )}

      {/* Reminders List - displays all reminders one by one */}
      <div className="flex-1 flex flex-col min-h-0 pb-24">
        {displayedReminders.length === 0 ? (
          /* Empty state */
          <div className="flex-1 flex flex-col items-center justify-center py-10 px-4 text-center">
            <div className={`w-12 h-12 rounded-full border flex items-center justify-center mb-3 shadow-inner ${
              isDark ? 'bg-blue-500/15 border-blue-500/30 text-blue-400' : 'bg-blue-50 border-blue-200 text-blue-600'
            }`}>
              <Check className="w-5 h-5 stroke-[2]" />
            </div>
            <p className={`text-sm font-normal ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {filterMode === 'all' ? translateTerm(language, 'No reminders yet. Tap + to add one!') : translateTerm(language, 'No reminders for this date')}
            </p>
            {filterMode === 'selected' && reminders.length > 0 && (
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`mt-3 text-xs font-semibold underline cursor-pointer ${
                  isDark ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'
                }`}
              >
                {translateTerm(language, 'View all reminders')} ({reminders.length})
              </button>
            )}
          </div>
        ) : (
          /* List of scheduled reminders rendered one by one */
          <div className="space-y-2.5 pr-0.5">
            {displayedReminders.map(reminder => {
              const isCompleted = reminder.completed;
              const title = reminder.text || reminder.taskName || 'Untitled Reminder';

              return (
                <div
                  key={reminder.id}
                  className={`relative overflow-hidden p-3.5 sm:p-4 rounded-xl border flex items-center justify-between gap-2.5 sm:gap-3 transition-all ${
                    isDark 
                      ? isCompleted 
                        ? 'bg-[#0E1524]/70 border-emerald-500/30 opacity-75' 
                        : 'bg-[#131D33] border-slate-700/60 hover:border-slate-600'
                      : isCompleted 
                        ? 'bg-emerald-50/60 border-emerald-200 opacity-75' 
                        : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* Checkbox toggle */}
                    <button
                      type="button"
                      onClick={() => onToggle && onToggle(reminder.id)}
                      aria-label={isCompleted ? 'Mark incomplete' : 'Mark complete'}
                      className={`w-8 h-8 sm:w-7 sm:h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        isCompleted
                          ? 'bg-emerald-500 text-white'
                          : isDark
                          ? 'border border-slate-600 bg-slate-800/80 hover:border-blue-400'
                          : 'border border-slate-300 bg-slate-100 hover:border-blue-500'
                      }`}
                    >
                      {isCompleted && <Check className="w-4 h-4 stroke-[3]" />}
                    </button>

                    {/* Title, Date and Time */}
                    <div className="min-w-0 flex-1">
                      <h4 className={`text-sm font-semibold line-clamp-2 break-words leading-snug ${
                        isCompleted 
                          ? 'line-through text-slate-500' 
                          : isDark ? 'text-white' : 'text-slate-900'
                      }`}>
                        {title}
                      </h4>
                      <div className={`flex items-center gap-2 mt-1 text-xs flex-wrap ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                        {!reminder.date && !reminder.time ? (
                          <div className={`flex items-center gap-1 font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            <Layers className={`w-3 h-3 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                            <span>No date &amp; time · Always in All</span>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center gap-1 font-mono font-medium whitespace-nowrap">
                              <Clock className={`w-3 h-3 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                              <span>{reminder.time ? formatTime12Hour(reminder.time) : 'No time'}</span>
                            </div>
                            {reminder.date && (
                              <div className={`flex items-center gap-1 font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                <span>•</span>
                                <Calendar className="w-3 h-3 shrink-0" />
                                <span>{formatBadgeDate(reminder.date)}</span>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions: Edit & Delete */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(reminder)}
                      className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-slate-400 transition-colors cursor-pointer ${isDark ? 'hover:text-white hover:bg-white/5' : 'hover:text-slate-900 hover:bg-slate-100'}`}
                      title="Edit"
                      aria-label="Edit reminder"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete && onDelete(reminder.id)}
                      className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-400 transition-colors cursor-pointer ${isDark ? 'hover:bg-rose-500/10' : 'hover:bg-rose-50'}`}
                      title="Delete"
                      aria-label="Delete reminder"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {isCompleted && (
                    <motion.div
                      initial={{ scaleX: 1 }}
                      animate={{ scaleX: 0 }}
                      transition={{ duration: 3, ease: 'linear' }}
                      style={{ transformOrigin: 'left' }}
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-emerald-500 pointer-events-none"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* {t(language, 'app.developed_by') || 'Developed by RK'} at the end of the reminders list, moves down as new reminders are added */}
        <div className="w-full flex items-center justify-center pt-3 pb-4 select-none pointer-events-none">
          <p className="text-xs text-slate-500 tracking-wide transition-colors">
            {t(language, 'app.developed_by') || 'Developed by RK'}
          </p>
        </div>
      </div>

      {/* Draggable Floating Action Button (+) */}
      <motion.div
        drag
        dragConstraints={containerRef}
        dragElastic={0.08}
        dragMomentum={false}
        onDragStart={() => {
          fabDraggedRef.current = true;
        }}
        onDragEnd={() => {
          setTimeout(() => {
            fabDraggedRef.current = false;
          }, 80);
        }}
        className="fixed z-40 touch-none"
        style={{ right: '20px', bottom: 'calc(78px + env(safe-area-inset-bottom, 0px))' }}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
      >
        <button
          type="button"
          data-tour="add-reminder-btn"
          onClick={() => {
            if (fabDraggedRef.current) return;
            handleOpenNewReminder();
          }}
          className="w-14 h-14 rounded-full bg-blue-600 hover:bg-blue-500 active:scale-95 text-white flex items-center justify-center shadow-2xl shadow-blue-500/50 transition-all cursor-grab active:cursor-grabbing border-2 border-white/20 select-none group"
          aria-label="Add reminder"
          title="Click to add reminder, or drag to reposition icon"
        >
          <Plus className="w-7 h-7 stroke-[2.5] group-hover:rotate-90 transition-transform duration-200" />
        </button>
      </motion.div>

      {/* New Reminder Modal (Pixel-Accurate to Screenshot 2) */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200">
          <div 
            className="absolute inset-0"
            onClick={() => setShowModal(false)}
          />
          <div className={`relative w-full max-w-[360px] max-h-[90dvh] overflow-y-auto custom-scrollbar rounded-2xl border p-5 sm:p-6 shadow-2xl z-10 animate-in zoom-in-95 duration-200 ${
            isDark ? 'bg-[#131D33] border-[#1E2B48] text-white' : 'bg-white border-slate-200 text-slate-900'
          }`}>
            {/* Modal Header */}
            <div className="flex items-center justify-between mb-4 sm:mb-5">
              <h3 className={`text-[17px] sm:text-[18px] font-semibold tracking-wide ${isDark ? 'text-white' : 'text-slate-900'}`}>
                {editingReminder ? translateTerm(language, 'Edit Reminder') : translateTerm(language, 'Add Reminder')}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close"
                className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
              >
                <X className="w-5 h-5 stroke-[2]" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveReminder} className="space-y-3.5">
              {/* Task name input */}
              <div>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder={translateTerm(language, "Task name...")}
                  value={taskName}
                  onChange={(e) => setTaskName(e.target.value)}
                  className={`w-full border focus:border-blue-500 rounded-xl px-4 py-3.5 text-[15px] outline-none transition-colors ${
                    isDark ? 'bg-[#0B1120] border-slate-700/60 text-white placeholder-slate-400/70' : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                  }`}
                />
              </div>

              {/* Date & Time Selector Input Button */}
              <div>
                <div
                  onClick={() => setShowPickerModal(true)}
                  className={`w-full border focus-within:border-blue-500 rounded-xl px-4 py-3.5 text-[15px] flex items-center justify-between gap-2 transition-colors cursor-pointer select-none ${
                    isDark ? 'bg-[#0B1120] border-slate-700/60 hover:border-slate-500 text-white' : 'bg-slate-50 border-slate-300 hover:border-slate-400 text-slate-900'
                  }`}
                >
                  <span className={`truncate ${displayDateTime ? (isDark ? 'text-slate-100 font-medium' : 'text-slate-900 font-medium') : 'text-slate-400'}`}>
                    {displayDateTime || 'No date & time (Optional)'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {(reminderDate || reminderTime) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReminderDate('');
                          setReminderTime('');
                          setDateTimeError(null);
                        }}
                        aria-label="Clear date and time"
                        title="No date & time"
                        className={`p-1 rounded-md transition-colors cursor-pointer ${
                          isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                        }`}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                    <Calendar className={`w-5 h-5 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                  </div>
                </div>
                {dateTimeError ? (
                  <p className="mt-1.5 text-xs font-medium text-rose-400">
                    {dateTimeError}
                  </p>
                ) : !reminderDate ? (
                  <p className={`mt-1.5 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Leave blank to keep in All Reminders until you mark it complete.
                  </p>
                ) : null}
              </div>

              {/* Add Reminder Primary Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  className={`w-full py-3.5 rounded-xl active:scale-[0.99] font-medium text-[15px] flex items-center justify-center gap-2 transition-all duration-200 cursor-pointer ${
                    taskName.trim().length > 0
                      ? 'bg-blue-500 hover:bg-blue-400 text-white font-semibold ring-2 ring-blue-300/70 shadow-lg shadow-blue-500/45 brightness-110'
                      : 'bg-[#284A8A]/75 hover:bg-[#3158A3] text-white/80 shadow-md shadow-blue-950/30'
                  }`}
                >
                  <Plus className={`w-4 h-4 stroke-[2.5] transition-transform duration-200 ${
                    taskName.trim().length > 0 ? 'scale-110 text-white' : ''
                  }`} />
                  <span>{editingReminder ? translateTerm(language, 'Save Changes') : translateTerm(language, 'Add Reminder')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Date & Time Picker Modal */}
      <DateTimePickerModal
        isOpen={showPickerModal}
        onClose={() => setShowPickerModal(false)}
        onConfirm={handleDateTimeConfirmed}
        initialDateTime={reminderDate ? (reminderTime ? `${reminderDate}T${reminderTime}` : reminderDate) : ''}
        isDark={isDark}
        language={language}
      />

      {/* Reminder Permissions Popup (One-by-one: Notification -> Alarm) */}
      {showPermissionPopup && (
        <div
          className="fixed inset-0 z-[72] flex items-center justify-center p-4 bg-black/55 backdrop-blur-md animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reminder-perm-popup-title"
        >
          <div
            className={`relative w-full max-w-[380px] rounded-2xl border p-5 sm:p-6 shadow-2xl animate-in zoom-in-95 duration-200 ${
              isDark
                ? 'bg-[#131D33] border-blue-900/50 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-4">
              <span
                className={`text-[11px] font-bold uppercase tracking-[0.16em] ${
                  isDark ? 'text-blue-400' : 'text-blue-600'
                }`}
              >
                REMINDER PERMISSION
              </span>
              <button
                type="button"
                onClick={() => {
                  stopTestSound();
                  setShowPermissionPopup(false);
                }}
                aria-label="Close permission popup"
                className={`p-1 rounded-lg cursor-pointer ${
                  isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {permissionStep === 'notification' ? (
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
                    <Bell className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 id="reminder-perm-popup-title" className="text-base font-bold">
                      Allow Task Notifications
                    </h3>
                    <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {notifGranted ? 'Notifications are enabled' : 'Needed to show reminder alerts'}
                    </p>
                  </div>
                </div>

                <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  Give notification permission so TaskMaster can alert you right when your reminder time arrives.
                </p>

                {permFeedback && (
                  <div
                    className={`rounded-xl border px-3 py-2.5 text-xs leading-relaxed ${
                      isDark
                        ? 'bg-amber-950/35 border-amber-500/35 text-amber-200'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    {permFeedback}
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  {notifGranted ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (!alarmAllowed) {
                          setPermissionStep('alarm');
                        } else {
                          setShowPermissionPopup(false);
                        }
                      }}
                      className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-bold text-xs uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{!alarmAllowed ? 'Allowed · Next: Alarm Permission' : 'Done'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={permBusy}
                      onClick={() => void handleAllowNotificationInPopup()}
                      className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-bold text-xs uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <Bell className="w-4 h-4" />
                      <span>
                        {permBusy
                          ? 'Requesting...'
                          : notifStatus === 'denied'
                          ? 'Retry Notification Permission'
                          : 'Allow Notifications'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (!alarmAllowed) {
                        setPermissionStep('alarm');
                      } else {
                        setShowPermissionPopup(false);
                      }
                    }}
                    className={`w-full min-h-[40px] py-2.5 px-4 rounded-xl border font-semibold text-xs uppercase tracking-wider transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-transparent border-blue-900/40 text-slate-300 hover:bg-white/5 hover:text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    {!alarmAllowed ? 'Next: Alarm Permission' : 'Later'}
                  </button>
                </div>
              </div>
            ) : (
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
                    <AlarmClock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 id="reminder-perm-popup-title" className="text-base font-bold">
                      Allow Reminder Alarm
                    </h3>
                    <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      {alarmAllowed ? 'Reminder alarm is ready' : 'Needed to play alarm sound & vibrate'}
                    </p>
                  </div>
                </div>

                <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                  Allow TaskMaster to ring your alarm tone and pop up the full-screen reminder alert when a task is due.
                </p>

                <button
                  type="button"
                  onClick={() => void handleTestAlarmSound()}
                  className={`w-full py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    isTestingSound
                      ? isDark
                        ? 'bg-blue-500/20 border-blue-500/40 text-blue-300'
                        : 'bg-blue-50 border-blue-300 text-blue-700'
                      : isDark
                      ? 'bg-[#0B1120] border-blue-900/50 text-slate-200 hover:bg-[#1A2846]'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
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

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={permBusy}
                    onClick={() => void handleAllowAlarmInPopup()}
                    className="w-full min-h-[44px] py-3 px-4 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] text-white font-bold text-xs uppercase tracking-[0.12em] flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{permBusy ? 'Enabling...' : 'Allow Reminder Alarm'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      stopTestSound();
                      setShowPermissionPopup(false);
                    }}
                    className={`w-full min-h-[40px] py-2.5 px-4 rounded-xl border font-semibold text-xs uppercase tracking-wider transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-transparent border-blue-900/40 text-slate-300 hover:bg-white/5 hover:text-white'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    Later
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
