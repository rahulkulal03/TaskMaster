import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  BarChart2,
  Bell,
  Dumbbell,
  Award,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  X,
  Check,
  Sparkles,
  Palette,
  Globe,
  Volume2,
  CalendarOff,
  Star,
  Clock,
  TrendingUp,
} from 'lucide-react';

export type WalkthroughTab = 'home' | 'reminders' | 'workout' | 'profile';

interface WalkthroughStep {
  id: string;
  tab: WalkthroughTab;
  targetSelector: string;
  scrollBlock?: ScrollLogicalPosition;
  title: string;
  subtitle: string;
  steps: string[];
  flowPills: string[];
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
  hasTasks?: boolean;
  onChangeTab: (tab: WalkthroughTab) => void;
  onComplete: (openAddTask?: boolean) => void;
}

const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: 'add-task',
    tab: 'home',
    targetSelector: '[data-tour="add-task-btn"]',
    scrollBlock: 'center',
    title: 'Add & Tick a Daily Task',
    subtitle: 'Build daily consistency from your Home tracker.',
    icon: <Plus className="w-5 h-5 text-blue-400" strokeWidth={2.5} />,
    accentBg: 'bg-blue-500/15 border-blue-500/30',
    flowPills: ['Tap +', 'Task Name', 'Star Mark (Optional)', 'Tick Today'],
    steps: [
      'Tap the highlighted + button (or "Add Your First Task" on Home) to open the Add Task popup.',
      'Enter your task name, toggle Star Mark if it is a must-do daily habit, and tap Add Task.',
      'Tap Today’s checkbox to mark it done. Past & future columns stay locked automatically.',
    ],
  },
  {
    id: 'analytics',
    tab: 'home',
    targetSelector: '[data-tour="analytics-btn"]',
    scrollBlock: 'center',
    title: 'Analytics & Consistency',
    subtitle: 'Track your daily completion trend and monthly rate.',
    icon: <BarChart2 className="w-5 h-5 text-emerald-400" />,
    accentBg: 'bg-emerald-500/15 border-emerald-500/30',
    flowPills: ['Tap Chart Icon', 'Daily Trend Graph', 'Monthly Consistency %'],
    steps: [
      'Tap the highlighted Bar Chart icon next to Today.',
      'View your interactive progress curve, daily completion percentage, and consistency across the month.',
      'Slide horizontally on the tracker or tap < and > arrows to jump across months.',
    ],
  },
  {
    id: 'reminder',
    tab: 'reminders',
    targetSelector: '[data-tour="add-reminder-btn"]',
    scrollBlock: 'center',
    title: 'Set a New Reminder',
    subtitle: 'Never miss an important task or schedule.',
    icon: <Bell className="w-5 h-5 text-amber-400" />,
    accentBg: 'bg-amber-500/15 border-amber-500/30',
    flowPills: ['Reminders Tab', 'Tap +', 'Date & Time', 'Alarm Alert'],
    steps: [
      'Open the Reminders tab from the bottom bar and tap the highlighted + button.',
      'Type your reminder title, pick a Date & Time, and confirm to schedule it.',
      'When due, TaskMaster rings with your alarm sound and lets you Mark Completed or Snooze.',
    ],
  },
  {
    id: 'workout',
    tab: 'workout',
    targetSelector: '[data-tour="workout-card"]',
    scrollBlock: 'start',
    title: 'Add a Workout',
    subtitle: 'Log muscle-targeted exercises and track today’s session.',
    icon: <Dumbbell className="w-5 h-5 text-cyan-400" />,
    accentBg: 'bg-cyan-500/15 border-cyan-500/30',
    flowPills: ['Pick Muscle Part', 'Choose Exercise', 'Sets · Reps · Weight', 'Today Log'],
    steps: [
      'In the Workout tab, tap any body part card (such as Chest, Back, or Legs).',
      'Select an exercise, enter your Sets, Reps, and Weight, then add it to Today’s workout.',
      'Tap Today at the top-right anytime to view and tick off your logged exercises.',
    ],
  },
  {
    id: 'ranks',
    tab: 'profile',
    targetSelector: '[data-tour="profile-ranks"]',
    scrollBlock: 'start',
    title: 'Show Ranks & Rank Vault',
    subtitle: 'Unlock 10 rank tiers through daily consistency.',
    icon: <Award className="w-5 h-5 text-yellow-400" />,
    accentBg: 'bg-yellow-500/15 border-yellow-500/30',
    flowPills: ['+2 Pts/Day Max', 'Tap Rank Badge', '10 Rank Tiers'],
    steps: [
      'Earn +1 point for completing starred tasks and +1 point for standard tasks each day (up to 2 pts/day).',
      'Tap your current Rank Badge or any emblem inside the Rank Vault strip to view all 10 rank milestones.',
      'Tap unlocked ranks to replay their celebration unlock animations.',
    ],
  },
  {
    id: 'settings',
    tab: 'profile',
    targetSelector: '[data-tour="profile-settings"]',
    scrollBlock: 'end',
    title: 'Theme, Language, Alarm & Breaks',
    subtitle: 'Customize TaskMaster and protect rest days.',
    icon: <SlidersHorizontal className="w-5 h-5 text-purple-400" />,
    accentBg: 'bg-purple-500/15 border-purple-500/30',
    flowPills: ['Theme', 'Language', 'Alarm Sound', 'Break & Sunday'],
    steps: [],
    extraItems: [
      {
        label: 'Theme',
        desc: 'Switch between Dark, Obsidian, Glass, Light, and Sky styles.',
        icon: <Palette className="w-3.5 h-3.5 text-purple-400" />,
        color: 'bg-purple-500/15 border-purple-500/30',
      },
      {
        label: 'Language',
        desc: 'Change the app interface language at any time.',
        icon: <Globe className="w-3.5 h-3.5 text-sky-400" />,
        color: 'bg-sky-500/15 border-sky-500/30',
      },
      {
        label: 'Alarm Sound',
        desc: 'Preview built-in tones or upload your own reminder ringtone.',
        icon: <Volume2 className="w-3.5 h-3.5 text-amber-400" />,
        color: 'bg-amber-500/15 border-amber-500/30',
      },
      {
        label: 'Break & Sunday',
        desc: 'Toggle Sunday Break (X) or mark up to 2 rest days/month without breaking your streak.',
        icon: <CalendarOff className="w-3.5 h-3.5 text-rose-400" />,
        color: 'bg-rose-500/15 border-rose-500/30',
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
  hasTasks = false,
  onChangeTab,
  onComplete,
}: OnboardingWalkthroughProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [demoTaskDone, setDemoTaskDone] = useState(false);
  const [demoTaskStarred, setDemoTaskStarred] = useState(true);
  const [demoWorkoutSets, setDemoWorkoutSets] = useState(3);
  const [viewport, setViewport] = useState({
    width: typeof window !== 'undefined' ? window.innerWidth : 400,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  });

  const currentStep = WALKTHROUGH_STEPS[stepIndex];

  // Reset to step 0 whenever tour opens
  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
      setDemoTaskDone(false);
      setDemoTaskStarred(true);
      setDemoWorkoutSets(3);
    }
  }, [isOpen]);

  // Switch to the step's tab whenever step changes
  useEffect(() => {
    if (!isOpen) return;
    onChangeTab(currentStep.tab);
  }, [isOpen, stepIndex, currentStep.tab, onChangeTab]);

  const measureTarget = useCallback((shouldScroll: boolean) => {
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
        // Fallback for older webviews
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
  }, [isOpen, currentStep.targetSelector, currentStep.scrollBlock]);

  useEffect(() => {
    if (!isOpen) return;
    setRect(null);

    const t1 = setTimeout(() => measureTarget(true), 80);
    const t2 = setTimeout(() => measureTarget(false), 380);
    const t3 = setTimeout(() => measureTarget(false), 650);

    const handleUpdate = () => measureTarget(false);
    window.addEventListener('resize', handleUpdate);
    window.addEventListener('scroll', handleUpdate, true);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      window.removeEventListener('resize', handleUpdate);
      window.removeEventListener('scroll', handleUpdate, true);
    };
  }, [isOpen, stepIndex, measureTarget]);

  if (!isOpen) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex === WALKTHROUGH_STEPS.length - 1;

  // Position the walkthrough card in the opposite half of the screen from the spotlighted element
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

  const renderInteractivePreview = () => {
    if (currentStep.id === 'add-task') {
      return (
        <div
          className={`mt-3 rounded-xl border p-2.5 ${
            isDark ? 'bg-[#0B1120]/90 border-blue-900/45' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-blue-300' : 'text-blue-600'}`}>
              Interactive Demo — Tap Star or Today Box
            </span>
            <button
              type="button"
              onClick={() => onComplete(true)}
              className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white cursor-pointer transition-colors"
            >
              + Add Real Task Now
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
                className="p-1 rounded-md hover:bg-amber-500/10 cursor-pointer shrink-0"
              >
                <Star
                  className={`w-3.5 h-3.5 transition-colors ${
                    demoTaskStarred ? 'text-amber-400 fill-amber-400' : 'text-slate-400'
                  }`}
                />
              </button>
              <div className="min-w-0">
                <p className={`text-xs font-semibold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  Morning Walk (Sample)
                </p>
                <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {demoTaskStarred ? 'Starred daily habit' : 'Standard daily habit'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <div
                className={`w-7 h-7 rounded-md border flex items-center justify-center text-[9px] opacity-55 ${
                  isDark ? 'bg-[#0B1120] border-blue-900/30 text-slate-500' : 'bg-slate-100 border-slate-200 text-slate-400'
                }`}
                title="Yesterday is locked"
              >
                Lock
              </div>
              <button
                type="button"
                onClick={() => setDemoTaskDone((d) => !d)}
                className={`w-8 h-8 rounded-md flex items-center justify-center transition-all cursor-pointer ${
                  demoTaskDone
                    ? 'bg-[#10B981] text-white shadow-[0_0_10px_rgba(16,185,129,0.5)] scale-105'
                    : isDark
                    ? 'bg-[#0B1120] border border-blue-500/60 text-blue-300 hover:border-blue-400'
                    : 'bg-blue-50 border border-blue-400 text-blue-600'
                }`}
                title="Tap to mark today done"
              >
                {demoTaskDone ? <Check className="w-4 h-4" strokeWidth={3} /> : <span className="text-[9px] font-bold">Today</span>}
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
          className={`mt-3 rounded-xl border p-2.5 ${
            isDark ? 'bg-[#0B1120]/90 border-emerald-500/25' : 'bg-emerald-50/50 border-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
              <TrendingUp className="w-3 h-3" /> Monthly Consistency Preview
            </span>
            <span className="text-[11px] font-bold text-emerald-400">86% Consistency</span>
          </div>
          <div className="flex items-end gap-1.5 h-10 px-1">
            {bars.map((pct, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                <div
                  className={`w-full rounded-t-sm transition-all ${
                    pct >= 80 ? 'bg-emerald-500' : 'bg-blue-500/70'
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
          className={`mt-3 rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
            isDark ? 'bg-[#0B1120]/90 border-amber-500/25' : 'bg-amber-50/60 border-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
                07:30 AM · Drink Water
              </p>
              <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Tap + → Title → Date &amp; Time → Alarm Rings
              </p>
            </div>
          </div>
          <span className="text-[10px] font-bold px-2 py-1 rounded-md bg-amber-500/20 text-amber-400 shrink-0">
            Snooze / Done
          </span>
        </div>
      );
    }

    if (currentStep.id === 'workout') {
      return (
        <div
          className={`mt-3 rounded-xl border p-2.5 flex items-center justify-between gap-2 ${
            isDark ? 'bg-[#0B1120]/90 border-cyan-500/25' : 'bg-cyan-50/60 border-cyan-200'
          }`}
        >
          <div className="min-w-0">
            <p className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-slate-900'}`}>
              Chest → Bench Press
            </p>
            <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {demoWorkoutSets} Sets × 12 Reps × 40 kg → Added to Today
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setDemoWorkoutSets((s) => Math.max(1, s - 1))}
              className={`w-6 h-6 rounded-md text-xs font-bold cursor-pointer ${
                isDark ? 'bg-[#131D33] text-slate-200 hover:bg-blue-950' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              -
            </button>
            <span className={`text-xs font-bold w-6 text-center ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`}>
              {demoWorkoutSets}s
            </span>
            <button
              type="button"
              onClick={() => setDemoWorkoutSets((s) => Math.min(8, s + 1))}
              className={`w-6 h-6 rounded-md text-xs font-bold cursor-pointer ${
                isDark ? 'bg-[#131D33] text-slate-200 hover:bg-blue-950' : 'bg-white border border-slate-200 text-slate-700'
              }`}
            >
              +
            </button>
          </div>
        </div>
      );
    }

    if (currentStep.id === 'ranks') {
      const tiers = ['🥉 Bronze', '🥈 Silver', '🥇 Gold', '💎 Diamond'];
      return (
        <div
          className={`mt-3 rounded-xl border p-2.5 ${
            isDark ? 'bg-[#0B1120]/90 border-yellow-500/25' : 'bg-yellow-50/60 border-yellow-200'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            {tiers.map((tier) => (
              <span
                key={tier}
                className={`flex-1 text-center py-1 px-1 rounded-lg text-[10px] font-bold border ${
                  isDark ? 'bg-[#131D33] border-yellow-500/20 text-yellow-200' : 'bg-white border-yellow-200 text-slate-800'
                }`}
              >
                {tier}
              </span>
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
        >
          <span className="absolute -inset-1 rounded-2xl border-2 border-blue-400/50 animate-ping opacity-35" />
        </div>
      ) : (
        <div className="fixed inset-0 bg-slate-950/72 backdrop-blur-[2px] pointer-events-none" />
      )}

      {/* Non-blocking backdrop click catcher */}
      <div className="fixed inset-0" />

      {/* Walkthrough Card */}
      <div
        className={`fixed left-1/2 -translate-x-1/2 z-[95] w-[calc(100vw-24px)] max-w-md transition-all duration-300 ${
          placeCardAtTop ? 'top-3 sm:top-5' : 'bottom-3 sm:bottom-6'
        }`}
      >
        <div
          className={`rounded-2xl border p-4 sm:p-5 shadow-2xl max-h-[76dvh] overflow-y-auto custom-scrollbar ${
            isDark
              ? 'bg-[#111A2E]/98 border-blue-500/35 text-white shadow-black/70'
              : 'bg-white/98 border-slate-200 text-slate-900 shadow-slate-900/20'
          }`}
        >
          {/* Top Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${currentStep.accentBg}`}>
                {currentStep.icon}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/25">
                    <Sparkles className="w-2.5 h-2.5" />
                    How to Use • {stepIndex + 1} / {WALKTHROUGH_STEPS.length}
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
              className={`p-1.5 rounded-lg transition-colors shrink-0 cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="Skip Guide"
              aria-label="Skip Guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className={`text-xs mt-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {currentStep.subtitle}
          </p>

          {/* Visual Action Flow Strip */}
          <div className="flex flex-wrap items-center gap-1.5 mt-3">
            {currentStep.flowPills.map((pill, idx) => (
              <React.Fragment key={pill}>
                <span
                  className={`text-[10px] sm:text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/50 text-blue-200'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  {pill.includes('Star') && <Star className="w-2.5 h-2.5 text-amber-400 fill-amber-400 inline mr-1 -mt-0.5" />}
                  {pill}
                </span>
                {idx < currentStep.flowPills.length - 1 && (
                  <ChevronRight className={`w-3 h-3 shrink-0 ${isDark ? 'text-slate-500' : 'text-slate-400'}`} />
                )}
              </React.Fragment>
            ))}
          </div>

          {/* Interactive Step Mini-Demo */}
          {renderInteractivePreview()}

          {/* Step Details */}
          {currentStep.steps.length > 0 && (
            <ul className="mt-3 space-y-1.5">
              {currentStep.steps.map((text, idx) => (
                <li
                  key={idx}
                  className={`flex items-start gap-2 text-xs leading-relaxed ${
                    isDark ? 'text-slate-200' : 'text-slate-700'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-blue-500/20 text-blue-400 text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {idx + 1}
                  </span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Extra 4-Item Settings Breakdown for Step 6 */}
          {currentStep.extraItems && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
              {currentStep.extraItems.map((item) => (
                <div
                  key={item.label}
                  className={`p-2.5 rounded-xl border ${
                    isDark ? 'bg-[#0B1120]/80 border-blue-900/40' : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 mb-0.5">
                    <span className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${item.color}`}>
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

          {/* Clickable Step Dots */}
          <div className="flex items-center justify-center gap-1.5 mt-4">
            {WALKTHROUGH_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                aria-label={`Go to step ${idx + 1}: ${s.title}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === stepIndex
                    ? 'w-6 bg-blue-500'
                    : isDark
                    ? 'w-2 bg-slate-700 hover:bg-slate-600'
                    : 'w-2 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>

          {/* Footer Controls */}
          <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-slate-500/20">
            <button
              type="button"
              onClick={() => onComplete(false)}
              className={`text-xs font-semibold px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-white hover:bg-white/5' : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
              }`}
            >
              Skip
            </button>

            <div className="flex items-center gap-2">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1 transition-colors cursor-pointer ${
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
                  className="px-4 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                  {hasTasks ? 'Get Started' : 'Add Your First Task'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.min(WALKTHROUGH_STEPS.length - 1, i + 1))}
                  className="px-4 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-md flex items-center gap-1 transition-colors cursor-pointer"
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
