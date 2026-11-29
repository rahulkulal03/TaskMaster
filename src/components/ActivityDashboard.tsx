import React, { useEffect, useState } from 'react';
import {
  Activity,
  Award,
  Bell,
  Calendar,
  CheckCircle2,
  Dumbbell,
  Flame,
  Layers,
  TrendingDown,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { ActivityLogItem } from '../types';
import { t } from '../translations';
import { ActivityDashboardMetrics, fetchUserActivities } from '../utils/activityAnalytics';

interface ActivityDashboardProps {
  uid: string;
  metrics: ActivityDashboardMetrics;
  isDark: boolean;
  language: string;
}

export function ActivityDashboard({
  uid,
  metrics,
  isDark,
  language,
}: ActivityDashboardProps) {
  const [recentActivities, setRecentActivities] = useState<ActivityLogItem[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [hoveredWeekDay, setHoveredWeekDay] = useState<string | null>(null);
  const [hoveredWorkoutDay, setHoveredWorkoutDay] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoadingFeed(true);
    fetchUserActivities(uid, 10)
      .then((res) => {
        if (!active) return;
        setRecentActivities(res.items);
      })
      .finally(() => {
        if (active) setLoadingFeed(false);
      });
    return () => {
      active = false;
    };
  }, [uid, metrics.totalCompletedHabits, metrics.totalWorkoutSessions]);

  const cardSurface = isDark
    ? 'bg-[#131D33] border-blue-900/30 shadow-lg'
    : 'bg-white border-neutral-200 shadow-sm';
  const insetSurface = isDark
    ? 'bg-[#0B1120] border-blue-900/30'
    : 'bg-neutral-50 border-neutral-200';

  const renderDeltaBadge = (delta: number, suffix: string, label: string) => {
    const positive = delta > 0;
    const negative = delta < 0;
    return (
      <span
        className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-lg border tabular-nums ${
          positive
            ? isDark
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
            : negative
            ? isDark
              ? 'bg-rose-500/15 border-rose-500/30 text-rose-300'
              : 'bg-rose-50 border-rose-200 text-rose-700'
            : isDark
            ? 'bg-slate-800/80 border-slate-700 text-slate-300'
            : 'bg-neutral-100 border-neutral-200 text-neutral-600'
        }`}
      >
        {positive ? (
          <TrendingUp className="w-3 h-3" />
        ) : negative ? (
          <TrendingDown className="w-3 h-3" />
        ) : null}
        <span>
          {delta > 0 ? `+${delta}` : delta}
          {suffix} {label}
        </span>
      </span>
    );
  };

  const maxWorkoutSets = Math.max(1, ...metrics.workoutDays.map((d) => d.sets));

  // SVG ring calculations for Habit Completion Rate
  const ringRadius = 42;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringDashOffset = ringCirc - (metrics.weeklyPercent / 100) * ringCirc;

  const statCards = [
    {
      label: t(language, 'activity.daily_habit_completion'),
      value: `${metrics.dailyCompleted}/${metrics.dailyTotal}`,
      sub: `${metrics.dailyPercent}%`,
      icon: CheckCircle2,
      iconColor: 'text-emerald-400',
    },
    {
      label: t(language, 'activity.weekly_habit_performance'),
      value: `${metrics.weeklyPercent}%`,
      sub: `${metrics.weeklyDelta >= 0 ? '+' : ''}${metrics.weeklyDelta}% ${t(language, 'activity.vs_last_week')}`,
      icon: TrendingUp,
      iconColor: 'text-blue-400',
    },
    {
      label: t(language, 'activity.monthly_habit_performance'),
      value: `${metrics.monthlyPercent}%`,
      sub: `${metrics.monthlyCompleted}/${metrics.monthlyTotal}`,
      icon: Calendar,
      iconColor: 'text-indigo-400',
    },
    {
      label: t(language, 'activity.current_streak'),
      value: `${metrics.currentStreak}`,
      sub: t(language, 'activity.days_unit'),
      icon: Flame,
      iconColor: 'text-amber-400',
    },
    {
      label: t(language, 'activity.longest_streak'),
      value: `${metrics.longestStreak}`,
      sub: t(language, 'activity.days_unit'),
      icon: Trophy,
      iconColor: 'text-yellow-400',
    },
    {
      label: t(language, 'activity.total_completed_habits'),
      value: `${metrics.totalCompletedHabits}`,
      sub: t(language, 'activity.habits_unit'),
      icon: Layers,
      iconColor: 'text-cyan-400',
    },
    {
      label: t(language, 'activity.total_workout_sessions'),
      value: `${metrics.totalWorkoutSessions}`,
      sub: t(language, 'activity.sessions_unit'),
      icon: Dumbbell,
      iconColor: 'text-pink-400',
    },
    {
      label: t(language, 'activity.total_exercise_sets'),
      value: `${metrics.totalExerciseSets}`,
      sub: t(language, 'activity.sets_unit'),
      icon: Activity,
      iconColor: 'text-violet-400',
    },
    {
      label: t(language, 'activity.total_reminders_completed'),
      value: `${metrics.totalRemindersCompleted}`,
      sub: t(language, 'nav.reminders'),
      icon: Bell,
      iconColor: 'text-orange-400',
    },
    {
      label: t(language, 'activity.current_rank_points'),
      value: metrics.ranking.currentRank
        ? `${metrics.ranking.currentRank.emoji} ${t(language, metrics.ranking.currentRank.name)}`
        : t(language, 'achievements.no_rank'),
      sub: `${metrics.ranking.rankPoints} ${t(language, 'activity.pts_unit')}`,
      icon: Award,
      iconColor: 'text-blue-400',
    },
  ];

  return (
    <div className="space-y-4">
      {/* 10 Key Performance Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
        {statCards.map((item, index) => {
          const IconComp = item.icon;
          return (
            <div
              key={index}
              className={`rounded-2xl border p-3.5 transition-all hover:translate-y-[-1px] ${cardSurface}`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span
                  className={`text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider leading-tight ${
                    isDark ? 'text-slate-400' : 'text-neutral-500'
                  }`}
                >
                  {item.label}
                </span>
                <IconComp className={`w-4 h-4 shrink-0 ${item.iconColor}`} />
              </div>
              <div
                className={`text-lg sm:text-xl font-extrabold tracking-tight tabular-nums truncate ${
                  isDark ? 'text-white' : 'text-neutral-900'
                }`}
              >
                {item.value}
              </div>
              <div
                className={`text-[11px] font-medium mt-0.5 truncate tabular-nums ${
                  isDark ? 'text-slate-400' : 'text-neutral-500'
                }`}
              >
                {item.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts Row 1: Weekly Consistency + Habit Completion Ring */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* Weekly Consistency Chart */}
        <div className={`lg:col-span-2 rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3
                className={`text-sm sm:text-base font-bold ${
                  isDark ? 'text-white' : 'text-neutral-900'
                }`}
              >
                {t(language, 'activity.chart_weekly')}
              </h3>
              <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
                {metrics.weeklyDays[0]?.dateStr} — {metrics.weeklyDays[6]?.dateStr}
              </p>
            </div>
            {renderDeltaBadge(metrics.weeklyDelta, '%', t(language, 'activity.vs_last_week'))}
          </div>

          <div className={`rounded-xl border p-3 sm:p-4 ${insetSurface}`}>
            <div className="h-40 flex items-end justify-between gap-2 sm:gap-3 pt-4">
              {metrics.weeklyDays.map((day) => {
                const isHovered = hoveredWeekDay === day.dateStr;
                const barHeight = Math.max(day.percent > 0 ? 10 : 4, day.percent);
                return (
                  <div
                    key={day.dateStr}
                    onMouseEnter={() => setHoveredWeekDay(day.dateStr)}
                    onMouseLeave={() => setHoveredWeekDay(null)}
                    onClick={() =>
                      setHoveredWeekDay((prev) => (prev === day.dateStr ? null : day.dateStr))
                    }
                    className="relative flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer group"
                  >
                    {isHovered && (
                      <div
                        className={`absolute -top-2 z-20 px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap shadow-lg border pointer-events-none tabular-nums ${
                          isDark
                            ? 'bg-[#131D33] border-blue-500/40 text-white'
                            : 'bg-white border-neutral-300 text-neutral-900'
                        }`}
                      >
                        {day.completed}/{day.total} ({day.percent}%)
                      </div>
                    )}
                    <div
                      className={`w-full max-w-[34px] h-28 rounded-xl flex items-end overflow-hidden p-0.5 ${
                        isDark ? 'bg-[#15203A]' : 'bg-neutral-200/80'
                      }`}
                    >
                      <div
                        className={`w-full rounded-lg transition-all duration-500 ${
                          day.isToday
                            ? 'bg-gradient-to-t from-blue-600 to-cyan-400 shadow-[0_0_12px_rgba(59,130,246,0.45)]'
                            : 'bg-gradient-to-t from-blue-700 to-blue-500 opacity-85 group-hover:opacity-100'
                        }`}
                        style={{ height: `${barHeight}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] sm:text-xs font-semibold ${
                        day.isToday
                          ? isDark
                            ? 'text-blue-400'
                            : 'text-blue-600'
                          : isDark
                          ? 'text-slate-400'
                          : 'text-neutral-600'
                      }`}
                    >
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Habit Completion Percentage Ring */}
        <div className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between ${cardSurface}`}>
          <div>
            <h3
              className={`text-sm sm:text-base font-bold ${
                isDark ? 'text-white' : 'text-neutral-900'
              }`}
            >
              {t(language, 'activity.chart_completion_rate')}
            </h3>
            <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
              {t(language, 'activity.weekly_habit_performance')}
            </p>
          </div>

          <div className="flex items-center justify-center my-4">
            <div className="relative w-32 h-32 flex items-center justify-center">
              <svg className="w-32 h-32 -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="9"
                  className={isDark ? 'stroke-[#1B2846]' : 'stroke-neutral-200'}
                />
                <circle
                  cx="50"
                  cy="50"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringDashOffset}
                  className="stroke-blue-500 transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span
                  className={`text-2xl font-extrabold tabular-nums ${
                    isDark ? 'text-white' : 'text-neutral-900'
                  }`}
                >
                  {metrics.weeklyPercent}%
                </span>
                <span className={`text-[10px] font-semibold ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
                  7D Avg
                </span>
              </div>
            </div>
          </div>

          <div className={`rounded-xl border px-3 py-2 flex items-center justify-between text-xs ${insetSurface}`}>
            <span className={isDark ? 'text-slate-400' : 'text-neutral-500'}>
              {t(language, 'activity.daily_habit_completion')}
            </span>
            <span className={`font-bold tabular-nums ${isDark ? 'text-white' : 'text-neutral-900'}`}>
              {metrics.dailyPercent}% ({metrics.dailyCompleted}/{metrics.dailyTotal})
            </span>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Monthly Habit Completion + Workout Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {/* Monthly Habit Completion Chart */}
        <div className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3
                className={`text-sm sm:text-base font-bold ${
                  isDark ? 'text-white' : 'text-neutral-900'
                }`}
              >
                {t(language, 'activity.chart_monthly')}
              </h3>
              <p className={`text-xs tabular-nums ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
                {metrics.monthlyCompleted} / {metrics.monthlyTotal} {t(language, 'activity.habits_unit')}
              </p>
            </div>
            {renderDeltaBadge(metrics.monthlyDelta, '%', t(language, 'activity.vs_last_month'))}
          </div>

          <div className={`rounded-xl border p-3.5 space-y-2.5 ${insetSurface}`}>
            {metrics.monthlyWeeks.map((bucket) => (
              <div key={bucket.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold ${isDark ? 'text-slate-300' : 'text-neutral-700'}`}>
                    {bucket.label}
                  </span>
                  <span className={`font-bold tabular-nums ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                    {bucket.percent}% ({bucket.completed}/{bucket.total})
                  </span>
                </div>
                <div
                  className={`w-full h-2.5 rounded-full overflow-hidden ${
                    isDark ? 'bg-[#15203A]' : 'bg-neutral-200'
                  }`}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-blue-400 transition-all duration-500"
                    style={{ width: `${bucket.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Workout Activity Chart */}
        <div className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3
                className={`text-sm sm:text-base font-bold ${
                  isDark ? 'text-white' : 'text-neutral-900'
                }`}
              >
                {t(language, 'activity.chart_workout')}
              </h3>
              <p className={`text-xs tabular-nums ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
                {metrics.workoutThisWeekSessions} {t(language, 'activity.sessions_unit')} ·{' '}
                {metrics.totalExerciseSets} {t(language, 'activity.sets_unit')}
              </p>
            </div>
            {renderDeltaBadge(metrics.workoutWeeklyDelta, '', t(language, 'activity.vs_last_week'))}
          </div>

          <div className={`rounded-xl border p-3 sm:p-4 ${insetSurface}`}>
            <div className="h-36 flex items-end justify-between gap-2 sm:gap-3 pt-4">
              {metrics.workoutDays.map((day) => {
                const pct =
                  day.sets > 0 ? Math.max(12, Math.round((day.sets / maxWorkoutSets) * 100)) : 4;
                const isHovered = hoveredWorkoutDay === day.dateStr;
                return (
                  <div
                    key={day.dateStr}
                    onMouseEnter={() => setHoveredWorkoutDay(day.dateStr)}
                    onMouseLeave={() => setHoveredWorkoutDay(null)}
                    onClick={() =>
                      setHoveredWorkoutDay((prev) => (prev === day.dateStr ? null : day.dateStr))
                    }
                    className="relative flex-1 h-full flex flex-col items-center justify-end gap-1.5 cursor-pointer group"
                  >
                    {isHovered && (
                      <div
                        className={`absolute -top-2 z-20 px-2 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap shadow-lg border pointer-events-none tabular-nums ${
                          isDark
                            ? 'bg-[#131D33] border-pink-500/40 text-white'
                            : 'bg-white border-neutral-300 text-neutral-900'
                        }`}
                      >
                        {day.sessions} {t(language, 'activity.sessions_unit')} • {day.sets}{' '}
                        {t(language, 'activity.sets_unit')}
                      </div>
                    )}
                    <div
                      className={`w-full max-w-[34px] h-24 rounded-xl flex items-end overflow-hidden p-0.5 ${
                        isDark ? 'bg-[#15203A]' : 'bg-neutral-200/80'
                      }`}
                    >
                      <div
                        className={`w-full rounded-lg transition-all duration-500 ${
                          day.sets > 0
                            ? 'bg-gradient-to-t from-pink-600 to-rose-400'
                            : isDark
                            ? 'bg-slate-700/40'
                            : 'bg-neutral-300'
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                    <span
                      className={`text-[10px] sm:text-xs font-semibold ${
                        day.isToday
                          ? isDark
                            ? 'text-pink-400'
                            : 'text-pink-600'
                          : isDark
                          ? 'text-slate-400'
                          : 'text-neutral-600'
                      }`}
                    >
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Cloud Activity Feed */}
      <div className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Activity className={`w-4 h-4 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
            <h3
              className={`text-sm sm:text-base font-bold ${
                isDark ? 'text-white' : 'text-neutral-900'
              }`}
            >
              {t(language, 'activity.recent_activity')}
            </h3>
          </div>
        </div>

        {loadingFeed ? (
          <div className="space-y-2 animate-pulse">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={`h-11 rounded-xl ${isDark ? 'bg-[#0B1120]' : 'bg-neutral-100'}`}
              />
            ))}
          </div>
        ) : recentActivities.length === 0 ? (
          <div
            className={`rounded-xl border p-5 text-center text-xs ${
              isDark
                ? 'bg-[#0B1120] border-blue-900/30 text-slate-400'
                : 'bg-neutral-50 border-neutral-200 text-neutral-500'
            }`}
          >
            {t(language, 'activity.no_recent_activity')}
          </div>
        ) : (
          <div className="space-y-2">
            {recentActivities.map((act) => (
              <div
                key={act.id}
                className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${insetSurface}`}
              >
                <div className="min-w-0">
                  <p
                    className={`text-xs sm:text-sm font-medium truncate ${
                      isDark ? 'text-slate-200' : 'text-neutral-800'
                    }`}
                  >
                    {act.description}
                  </p>
                </div>
                <span
                  className={`text-[11px] font-mono shrink-0 ${
                    isDark ? 'text-slate-400' : 'text-neutral-500'
                  }`}
                >
                  {act.date}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
