import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  BarChart2,
  Bell,
  Dumbbell,
  Ruler,
  Award,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  X,
  Check,
  Palette,
  Globe,
  Volume2,
  CalendarOff,
  Star,
  Clock,
  TrendingUp,
  Cloud,
  UserCheck,
} from 'lucide-react';
import { translateTerm } from '../translations';

export type WalkthroughTab = 'home' | 'reminders' | 'workout' | 'profile';

interface WalkthroughStep {
  id: string;
  shortLabel: string;
  tab: WalkthroughTab;
  targetSelector: string;
  scrollBlock?: ScrollLogicalPosition;
  title: string;
  subtitle: string;
  steps: string[];
  workflow: string[];
  icon: React.ReactNode;
  accentBg: string;
  extraItems?: Array<{
    label: string;
    desc: string;
    icon: React.ReactNode;
    color: string;
  }>;
}

interface OnboardingWalkthroughProps {
  isOpen: boolean;
  isDark: boolean;
  language?: string;
  hasTasks?: boolean;
  onChangeTab: (tab: WalkthroughTab) => void;
  onComplete: (openAddTask?: boolean) => void;
}

const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: 'add-task',
    shortLabel: 'Tasks',
    tab: 'home',
    targetSelector: '[data-tour="add-task-btn"]',
    scrollBlock: 'center',
    title: 'Daily Tasks & Star Habits',
    subtitle: 'Create daily habits, star must-do items, and check off Today.',
    icon: <Plus className="w-5 h-5 text-blue-500" strokeWidth={2.75} />,
    accentBg: 'bg-blue-500/15 border-blue-500/35',
    workflow: ['Tap +', 'Task Name', 'Star Mark', 'Tick Today', 'Swipe Dates'],
    steps: [
      'Tap the highlighted + button (or Add Real Task) to create a daily habit. Toggle Star Mark for high-priority habits pinned to the top.',
      'Tap the Today column checkbox to mark a task complete. Past and future columns stay locked automatically so streaks stay accurate.',
      'Edit or delete tasks anytime from the task column, or swipe horizontally across the grid to review any past or future month.',
    ],
  },
  {
    id: 'analytics',
    shortLabel: 'Charts',
    tab: 'home',
    targetSelector: '[data-tour="analytics-btn"]',
    scrollBlock: 'center',
    title: 'Analytics & Consistency',
    subtitle: 'Inspect your daily trend graph and monthly completion score.',
    icon: <BarChart2 className="w-5 h-5 text-emerald-400" />,
    accentBg: 'bg-emerald-500/15 border-emerald-500/30',
    workflow: ['Chart Icon', 'Daily Trend', 'Monthly Rate', 'Month Arrows'],
    steps: [
      'Tap the highlighted Bar Chart icon beside Today on the Home screen to open the Analytics overview.',
      'Review your interactive completion curve, monthly percentage, and per-day habit breakdown.',
      'Use the top Month arrows or Today button to jump directly between months and re-center on Today.',
    ],
  },
  {
    id: 'reminder',
    shortLabel: 'Alarms',
    tab: 'reminders',
    targetSelector: '[data-tour="add-reminder-btn"]',
    scrollBlock: 'center',
    title: 'Reminders & Smart Alarms',
    subtitle: 'Schedule timed reminders with full-screen alarms and snooze.',
    icon: <Bell className="w-5 h-5 text-amber-400" />,
    accentBg: 'bg-amber-500/15 border-amber-500/30',
    workflow: ['Calendar View', 'Tap +', 'Date & Time', 'Alarm & Snooze'],
    steps: [
      'Browse the monthly calendar to see scheduled dots, and switch between All reminders or Selected Date.',
      'Tap + to enter a reminder title, choose a Date & Time, and confirm. Edit, complete, or delete items anytime.',
      'When a reminder is due, TaskMaster plays your alarm tone and lets you Mark as Completed, Snooze (5–30 min), or Dismiss.',
    ],
  },
  {
    id: 'workout',
    shortLabel: 'Workouts',
    tab: 'workout',
    targetSelector: '[data-tour="workout-card"]',
    scrollBlock: 'start',
    title: 'Workouts, Sub-Regions & Videos',
    subtitle: 'Explore muscle groups, watch form videos, and log sets & reps.',
    icon: <Dumbbell className="w-5 h-5 text-cyan-400" />,
    accentBg: 'bg-cyan-500/15 border-cyan-500/30',
    workflow: ['Muscle Card', 'Slide Sub-Regions', 'Demo Video', 'Today Log'],
    steps: [
      'Tap any body part card (Chest, Back, Biceps, Abdomen, Legs, Cardio, Yoga, Kegel, and more) to open its exercise library.',
      'Slide through specific muscle sub-regions, search exercises, watch demonstration videos inside cards, and open Info for form cues.',
      'Log Sets, Reps, and Weight to Today, then open Today at the top-right to check off completed exercises.',
    ],
  },
  {
    id: 'measurements',
    shortLabel: 'Sizes',
    tab: 'workout',
    targetSelector: '[data-tour="body-measurements-btn"]',
    scrollBlock: 'center',
    title: 'Body Part Sizes & History',
    subtitle: 'Record inches or centimeters and compare gains over time.',
    icon: <Ruler className="w-5 h-5 text-indigo-400" />,
    accentBg: 'bg-indigo-500/15 border-indigo-500/30',
    workflow: ['Top Grid Icon', 'IN / CM Toggle', 'Quick Steppers', 'History Diff'],
    steps: [
      'Tap the highlighted Grid icon at the top-left of the Workout tab to open Body Part Sizes & Measurements.',
      'Filter by region, switch smoothly between IN and CM, use +/- 0.5 steppers, Fill from previous logs, or Edit individual muscles.',
      'Open the History tab to compare Previous vs. Current measurements with automatic increase and decrease tracking synced to Firebase.',
    ],
  },
  {
    id: 'ranks',
    shortLabel: 'Ranks',
    tab: 'profile',
    targetSelector: '[data-tour="profile-ranks"]',
    scrollBlock: 'start',
    title: 'Streaks, Points & Rank Vault',
    subtitle: 'Climb 10 rank tiers through consistent daily habits.',
    icon: <Award className="w-5 h-5 text-yellow-400" />,
    accentBg: 'bg-yellow-500/15 border-yellow-500/30',
    workflow: ['+2 Pts/Day', 'Daily Streak', '10 Tiers', '3D Replay'],
    steps: [
      'Earn +1 point for completing starred tasks and +1 point for standard tasks each day (up to 2 pts/day) toward Elite at 728 pts.',
      'Track your Current Streak, Longest Streak, and unlock progress directly on your Profile card.',
      'Tap your Rank Badge or any emblem in the Rank Vault to inspect milestones and replay badge unlock animations.',
    ],
  },
  {
    id: 'settings',
    shortLabel: 'Settings',
    tab: 'profile',
    targetSelector: '[data-tour="profile-settings"]',
    scrollBlock: 'end',
    title: 'Customization, Breaks & Sync',
    subtitle: 'Personalize themes, languages, alarms, rest days, and cloud sync.',
    icon: <SlidersHorizontal className="w-5 h-5 text-purple-400" />,
    accentBg: 'bg-purple-500/15 border-purple-500/30',
    workflow: ['Themes', '27+ Languages', 'Ringtone', 'Break Days', 'Cloud Sync'],
    steps: [],
    extraItems: [
      {
        label: '8 App Themes',
        desc: 'Midnight Blue, Obsidian, Abyssal, Mint, Violet, Solar, Stone Glass & Ocean Breeze.',
        icon: <Palette className="w-3.5 h-3.5 text-purple-400" />,
        color: 'bg-purple-500/15 border-purple-500/30',
      },
      {
        label: '27+ Languages',
        desc: 'Switch the app interface language anytime from Profile.',
        icon: <Globe className="w-3.5 h-3.5 text-sky-400" />,
        color: 'bg-sky-500/15 border-sky-500/30',
      },
      {
        label: 'Alarm & Custom Audio',
        desc: 'Audition 20 built-in tones or upload your own ringtone file.',
        icon: <Volume2 className="w-3.5 h-3.5 text-amber-400" />,
        color: 'bg-amber-500/15 border-amber-500/30',
      },
      {
        label: 'Break & Sunday Days',
        desc: 'Enable Sunday Break (X) or pick up to 2 monthly rest days without losing your streak.',
        icon: <CalendarOff className="w-3.5 h-3.5 text-rose-400" />,
        color: 'bg-rose-500/15 border-rose-500/30',
      },
      {
        label: 'Profile & Photo',
        desc: 'Update your avatar, DOB, height (cm/ft), and weight (kg/lbs) anytime.',
        icon: <UserCheck className="w-3.5 h-3.5 text-cyan-400" />,
        color: 'bg-cyan-500/15 border-cyan-500/30',
      },
      {
        label: 'Cloud Sync & Install',
        desc: 'Automatic Firebase sync with offline queueing, PWA install, and replayable App Guide.',
        icon: <Cloud className="w-3.5 h-3.5 text-emerald-400" />,
        color: 'bg-emerald-500/15 border-emerald-500/30',
      },
    ],
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function OnboardingWalkthrough({
  isOpen,
  isDark,
  language = 'en',
  hasTasks = false,
  onChangeTab,
  onComplete,
}: OnboardingWalkthroughProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [demoTaskDone, setDemoTaskDone] = useState(false);
  const [demoTaskStarred, setDemoTaskStarred] = useState(true);
  const [demoReminderFilter, setDemoReminderFilter] = useState<'all' | 'selected'>('all');
  const [demoWorkoutSets, setDemoWorkoutSets] = useState(3);
  const [demoUnit, setDemoUnit] = useState<'in' | 'cm'>('in');
  const [viewport, setViewport] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 400,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  const currentStep = WALKTHROUGH_STEPS[stepIndex];

  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
      setDemoTaskDone(false);
      setDemoTaskStarred(true);
      setDemoReminderFilter('all');
      setDemoWorkoutSets(3);
      setDemoUnit('in');
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    onChangeTab(currentStep.tab);
  }, [isOpen, stepIndex, currentStep.tab, onChangeTab]);

  const measureTarget = useCallback(
    (shouldScroll: boolean) => {
      if (!isOpen) return;
      setViewport({ width: window.innerWidth, height: window.innerHeight });

      const el = document.querySelector(currentStep.targetSelector) as HTMLElement | null;
      if (!el) {
        setRect(null);
        return;
      }

      if (shouldScroll) {
        try {
          el.scrollIntoView({
            behavior: 'smooth',
            block: currentStep.scrollBlock || 'center',
            inline: 'nearest',
          });
        } catch {
          // Ignore scroll failures on older browsers
        }
      }

      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setRect({
          top: r.top,
          left: r.left,
          width: r.width,
          height: r.height,
        });
      } else {
        setRect(null);
      }
    },
    [isOpen, currentStep.targetSelector, currentStep.scrollBlock]
  );

  useEffect(() => {
    if (!isOpen) return;
    setRect(null);

    const raf = requestAnimationFrame(() => measureTarget(false));
    const t1 = setTimeout(() => measureTarget(true), 50);
    const t2 = setTimeout(() => measureTarget(false), 220);
    const t3 = setTimeout(() => measureTarget(false), 500);

    const handleUpdate = () => measureTarget(false);
    window.addEventListener('resize', handleUpdate);
    window.addEventListener('scroll', handleUpdate, true);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => measureTarget(false));
      resizeObserver.observe(document.body);
    }

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      window.removeEventListener('resize', handleUpdate);
      window.removeEventListener('scroll', handleUpdate, true);
      resizeObserver?.disconnect();
    };
  }, [isOpen, stepIndex, measureTarget]);

  if (!isOpen) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === WALKTHROUGH_STEPS.length - 1;

  const targetCenterY = rect ? rect.top + rect.height / 2 : viewport.height / 2;
  const placeCardAtTop = rect ? targetCenterY >= viewport.height * 0.48 : false;

  const pad = 6;
  const spotlightBox = rect
    ? {
        top: Math.max(4, rect.top - pad),
        left: Math.max(4, rect.left - pad),
        width: Math.min(viewport.width - 8, rect.width + pad * 2),
        height: Math.min(viewport.height - 8, rect.height + pad * 2),
      }
    : null;

  const defaultMaxHeight = Math.floor(viewport.height * 0.78);
  const cardMaxHeight = spotlightBox
    ? placeCardAtTop
      ? Math.max(220, Math.min(defaultMaxHeight, Math.floor(spotlightBox.top - 24)))
      : Math.max(
          220,
          Math.min(
            defaultMaxHeight,
            Math.floor(viewport.height - (spotlightBox.top + spotlightBox.height) - 24)
          )
        )
    : defaultMaxHeight;

  const renderInteractivePreview = () => {
    if (currentStep.id === 'add-task') {
      return (
        <div
          className={`mt-3 rounded-xl border p-3 ${
            isDark ? 'bg-[#0B1120]/90 border-blue-900/45' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => onComplete(true)}
                title="Tap + to add a task"
                aria-label="Add task"
                className="w-7 h-7 rounded-full bg-blue-500 hover:bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0 cursor-pointer transition-colors"
              >
                <Plus className="w-4 h-4" strokeWidth={2.75} />
              </button>
              <span className={`text-xs font-semibold truncate ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>
                Interactive Sample — Try Star or Today
              </span>
            </div>
            <button
              type="button"
              onClick={() => onComplete(true)}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white cursor-pointer transition-colors whitespace-nowrap shrink-0 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={2.75} />
              Add Real Task
            </button>
          </div>
          <div
            className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${
              isDark ? 'bg-[#131D33] border-blue-900/40' : 'bg-white border-slate-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setDemoTaskStarred((s) => !s)}
                title="Toggle Star Mark"
                className="min-w-[36px] min-h-[36px] rounded-md flex items-center justify-center hover:bg-amber-500/10 cursor-pointer shrink-0"
              >
                <Star
                  className={`w-4 h-4 transition-colors ${
                    demoTaskStarred ? 'text-amber-400 fill-amber-400' : 'text-slate-400'
                  }`}
                />
              </button>
              <div className="min-w-0">
                <p className={`text-xs font-semibold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Morning Walk
                </p>
                <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {demoTaskStarred ? 'Starred daily habit' : 'Standard daily habit'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div
                className={`w-9 h-9 rounded-md border flex items-center justify-center text-[10px] opacity-60 ${
                  isDark ? 'bg-[#0B1120] border-blue-900/30 text-slate-400' : 'bg-slate-100 border-slate-200 text-slate-500'
                }`}
                title="Yesterday is locked"
              >
                Lock
              </div>
              <button
                type="button"
                onClick={() => setDemoTaskDone((d) => !d)}
                className={`w-10 h-9 rounded-md flex items-center justify-center transition-all cursor-pointer ${
                  demoTaskDone
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : isDark
                    ? 'bg-[#0B1120] border border-blue-500/60 text-blue-300 hover:border-blue-400'
                    : 'bg-blue-50 border border-blue-400 text-blue-700'
                }`}
                title="Tap to mark today done"
              >
                {demoTaskDone ? (
                  <Check className="w-4 h-4" strokeWidth={3} />
                ) : (
                  <span className="text-[10px] font-semibold">Today</span>
                )}
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (currentStep.id === 'analytics') {
      const bars = [45, 70, 60, 85, 100, 80, 95];
      return (
        <div
          className={`mt-3 rounded-xl border p-3 ${
            isDark ? 'bg-[#0B1120]/90 border-emerald-500/25' : 'bg-emerald-50/50 border-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className={`text-xs font-semibold flex items-center gap-1.5 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
              <TrendingUp className="w-3.5 h-3.5" /> Monthly Consistency Preview
            </span>
            <span className="text-xs font-bold tabular-nums text-emerald-500">86% Complete</span>
          </div>
          <div className="flex items-end gap-1.5 h-10 px-1">
            {bars.map((pct, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                <div
                  className={`w-full rounded-t-sm transition-all ${
                    pct >= 80 ? 'bg-emerald-500' : 'bg-blue-500/75'
                  }`}
                  style={{ height: `${pct}%` }}
                />
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (currentStep.id === 'reminder') {
      return (
        <div
          className={`mt-3 rounded-xl border p-3 space-y-2 ${
            isDark ? 'bg-[#0B1120]/90 border-amber-500/25' : 'bg-amber-50/60 border-amber-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className={`text-xs font-bold tabular-nums truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  07:30 AM · Drink Water
                </p>
                <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  Alarm rings with Snooze (5–30 min) or Complete
                </p>
              </div>
            </div>
            <div className={`flex items-center p-0.5 rounded-lg border shrink-0 ${isDark ? 'bg-[#131D33] border-blue-900/40' : 'bg-white border-slate-200'}`}>
              <button
                type="button"
                onClick={() => setDemoReminderFilter('all')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  demoReminderFilter === 'all'
                    ? 'bg-blue-600 text-white'
                    : isDark ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setDemoReminderFilter('selected')}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  demoReminderFilter === 'selected'
                    ? 'bg-blue-600 text-white'
                    : isDark ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                Date
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (currentStep.id === 'workout') {
      return (
        <div
          className={`mt-3 rounded-xl border p-3 flex items-center justify-between gap-2 ${
            isDark ? 'bg-[#0B1120]/90 border-cyan-500/25' : 'bg-cyan-50/60 border-cyan-200'
          }`}
        >
          <div className="min-w-0">
            <p className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Chest · Bench Press
            </p>
            <p className={`text-[11px] tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {demoWorkoutSets} Sets × 12 Reps × 40 kg · Added to Today
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setDemoWorkoutSets((s) => Math.max(1, s - 1))}
              className={`w-8 h-8 rounded-md text-xs font-bold cursor-pointer ${
                isDark ? 'bg-[#131D33] text-slate-200 hover:bg-blue-950' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              -
            </button>
            <span className={`text-xs font-bold tabular-nums w-7 text-center ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`}>
              {demoWorkoutSets}s
            </span>
            <button
              type="button"
              onClick={() => setDemoWorkoutSets((s) => Math.min(8, s + 1))}
              className={`w-8 h-8 rounded-md text-xs font-bold cursor-pointer ${
                isDark ? 'bg-[#131D33] text-slate-200 hover:bg-blue-950' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              +
            </button>
          </div>
        </div>
      );
    }

    if (currentStep.id === 'measurements') {
      const displayVal = demoUnit === 'in' ? '15.50 in' : '39.37 cm';
      const prevVal = demoUnit === 'in' ? '15.00 in' : '38.10 cm';
      const diffVal = demoUnit === 'in' ? '+0.50 in' : '+1.27 cm';
      return (
        <div
          className={`mt-3 rounded-xl border p-3 flex items-center justify-between gap-2 ${
            isDark ? 'bg-[#0B1120]/90 border-indigo-500/25' : 'bg-indigo-50/60 border-indigo-200'
          }`}
        >
          <div className="min-w-0">
            <p className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Bicep (Left) · <span className="tabular-nums">{displayVal}</span>
            </p>
            <p className={`text-[11px] tabular-nums ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Prev {prevVal} · <span className="text-emerald-500 font-semibold">{diffVal}</span>
            </p>
          </div>
          <div className={`flex items-center p-0.5 rounded-lg border shrink-0 ${isDark ? 'bg-[#131D33] border-blue-900/40' : 'bg-white border-slate-200'}`}>
            <button
              type="button"
              onClick={() => setDemoUnit('in')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                demoUnit === 'in'
                  ? 'bg-blue-600 text-white'
                  : isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              IN
            </button>
            <button
              type="button"
              onClick={() => setDemoUnit('cm')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                demoUnit === 'cm'
                  ? 'bg-blue-600 text-white'
                  : isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              CM
            </button>
          </div>
        </div>
      );
    }

    if (currentStep.id === 'ranks') {
      const tiers = ['Bronze', 'Silver', 'Gold', 'Diamond', 'Elite (728p)'];
      return (
        <div
          className={`mt-3 rounded-xl border px-3 py-2.5 ${
            isDark ? 'bg-[#0B1120]/90 border-yellow-500/25' : 'bg-yellow-50/60 border-yellow-200'
          }`}
        >
          <div className={`flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs font-semibold tabular-nums ${isDark ? 'text-yellow-200' : 'text-slate-800'}`}>
            {tiers.map((tier, idx) => (
              <React.Fragment key={tier}>
                <span>{tier}</span>
                {idx < tiers.length - 1 && (
                  <span aria-hidden="true" className={isDark ? 'text-slate-500' : 'text-slate-400'}>
                    ·
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <div
      className="fixed inset-0 z-[90] overflow-hidden animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="TaskMaster Interactive App Guide"
    >
      {/* Dimmed Backdrop / Spotlight Cutout */}
      {spotlightBox ? (
        <div
          className="fixed rounded-2xl pointer-events-none transition-all duration-300 ease-out border-2 border-blue-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.72),0_0_24px_rgba(59,130,246,0.65)]"
          style={{
            top: spotlightBox.top,
            left: spotlightBox.left,
            width: spotlightBox.width,
            height: spotlightBox.height,
          }}
        />
      ) : (
        <div className="fixed inset-0 bg-slate-950/72 backdrop-blur-[2px] pointer-events-none" />
      )}

      {/* Non-blocking backdrop catcher */}
      <div className="fixed inset-0" />

      {/* Walkthrough Card */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-[95] w-[calc(100vw-24px)] max-w-lg transition-all duration-300 ${
          placeCardAtTop ? 'top-3 sm:top-5' : 'bottom-3 sm:bottom-6'
        }`}
      >
        <div
          style={{ maxHeight: `${cardMaxHeight}px` }}
          className={`rounded-2xl border p-4 sm:p-5 shadow-2xl overflow-y-auto custom-scrollbar ${
            isDark
              ? 'bg-[#111A2E]/95 border-blue-500/35 text-white shadow-black/70'
              : 'bg-white/95 border-slate-200 text-slate-900 shadow-slate-900/20'
          }`}
        >
          {/* Top Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${currentStep.accentBg}`}>
                {currentStep.icon}
              </div>
              <div className="min-w-0">
                <div className={`text-xs font-medium tabular-nums flex items-center gap-1.5 ${isDark ? 'text-blue-300' : 'text-blue-600'}`}>
                  <span>{translateTerm(language, 'How to Use')}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {stepIndex + 1} / {WALKTHROUGH_STEPS.length}
                  </span>
                </div>
                <h3 className={`text-base sm:text-lg font-bold tracking-tight mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {currentStep.title}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onComplete(false)}
              className={`min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title={translateTerm(language, 'Skip Guide') || 'Skip Guide'}
              aria-label={translateTerm(language, 'Skip Guide') || 'Skip Guide'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className={`text-xs sm:text-sm mt-2 leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
            {currentStep.subtitle}
          </p>

          {/* Interactive Feature Switcher */}
          <div
            className={`mt-3 flex items-center gap-1 p-1 rounded-xl border overflow-x-auto custom-scrollbar ${
              isDark ? 'bg-[#0B1120] border-blue-900/40' : 'bg-slate-100 border-slate-200'
            }`}
          >
            {WALKTHROUGH_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  idx === stepIndex
                    ? 'bg-blue-600 text-white shadow-sm'
                    : isDark
                    ? 'text-slate-400 hover:text-white hover:bg-white/5'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                }`}
              >
                {s.shortLabel}
              </button>
            ))}
          </div>

          {/* Unboxed Action Flow Line */}
          <div className={`mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {currentStep.workflow.map((item, idx) => (
              <React.Fragment key={item}>
                <span className={`font-medium inline-flex items-center gap-1 ${isDark ? 'text-blue-200/90' : 'text-slate-700'}`}>
                  {item === 'Tap +' ? (
                    <>
                      <span>Tap</span>
                      <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-500 text-white">
                        <Plus className="w-2.5 h-2.5" strokeWidth={3} />
                      </span>
                    </>
                  ) : (
                    item
                  )}
                </span>
                {idx < currentStep.workflow.length - 1 && (
                  <span aria-hidden="true">·</span>
                )}
              </React.Fragment>
            ))}
          </div>

          {/* Interactive Step Mini-Demo */}
          {renderInteractivePreview()}

          {/* Step Instructions */}
          {currentStep.steps.length > 0 && (
            <ul className="mt-3 space-y-2">
              {currentStep.steps.map((text, idx) => (
                <li
                  key={idx}
                  className={`flex items-start gap-2.5 text-xs leading-relaxed ${
                    isDark ? 'text-slate-200' : 'text-slate-700'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 text-[11px] font-bold tabular-nums flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Full Settings & Platform Breakdown for Final Step */}
          {currentStep.extraItems && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
              {currentStep.extraItems.map((item) => (
                <div
                  key={item.label}
                  className={`p-2.5 rounded-xl border ${
                    isDark ? 'bg-[#0B1120]/85 border-blue-900/40' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${item.color}`}>
                      {item.icon}
                    </span>
                    <span className={`text-xs font-bold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      {item.label}
                    </span>
                  </div>
                  <p className={`text-[11px] leading-snug ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          )}

          {/* Footer Controls */}
          <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-slate-500/20">
            <button
              type="button"
              onClick={() => onComplete(false)}
              className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isDark ? 'text-slate-400 hover:text-white hover:bg-white/5' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
              }`}
            >
              Skip Guide
            </button>

            <div className="flex items-center gap-2 shrink-0">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold border flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/50 text-slate-200 hover:bg-blue-950/60'
                      : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Back
                </button>
              )}

              {isLast ? (
                <button
                  type="button"
                  onClick={() => onComplete(!hasTasks)}
                  className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                  {hasTasks ? 'Get Started' : 'Add Your First Task'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.min(WALKTHROUGH_STEPS.length - 1, i + 1))}
                  className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-md flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Next
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
