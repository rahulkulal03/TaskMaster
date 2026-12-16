import React, { useState, useMemo } from 'react';
import { Completions, Task, BreakSettings } from '../types';
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  eachWeekOfInterval, 
  eachDayOfInterval, 
  subDays, 
  addMonths, 
  subMonths, 
  isSameMonth 
} from 'date-fns';
import { Flame, CheckCircle2, Award, Calendar, BarChart3, X, ChevronLeft, ChevronRight } from 'lucide-react';
import { translateTerm } from '../translations';
import { calculateRankingState } from '../utils/ranking';

export function HabitChart({ 
  completions, 
  currentMonth: initialMonth, 
  tasks, 
  isDark, 
  language, 
  breakSettings,
  onClose 
}: { 
  completions: Completions, 
  currentMonth: Date, 
  tasks: Task[], 
  isDark: boolean, 
  language: string, 
  showTodayHighlight?: boolean, 
  breakSettings?: BreakSettings,
  onClose?: () => void 
}) {
  // Mode: '7days' (default) or 'monthly' (both in capsule bar graph style, with monthly in matrix format row by row)
  const [viewMode, setViewMode] = useState<'7days' | 'monthly'>('7days');
  const [selectedMonth, setSelectedMonth] = useState<Date>(initialMonth || new Date());
  const [selectedDayDetail, setSelectedDayDetail] = useState<{
    dateStr: string;
    dayNum: string;
    dayName: string;
    completed: number;
    total: number;
    rate: number;
  } | null>(null);

  // Past 7 days calculation ending on today
  const past7Days = useMemo(() => {
    const today = new Date();
    const days = [];
    for (let i = 6; i >= 0; i--) {
      days.push(subDays(today, i));
    }

    return days.map(day => {
      const dateStr = format(day, 'yyyy-MM-dd');
      let completedCount = 0;
      Object.values(completions).forEach((taskCompletions: Record<string, boolean>) => {
        if (taskCompletions && taskCompletions[dateStr]) completedCount++;
      });

      let totalTasks = 0;
      tasks.forEach(task => {
        if (!task.createdAt) {
          totalTasks++;
        } else {
          const createdAtDate = new Date(task.createdAt);
          if (format(createdAtDate, 'yyyy-MM-dd') <= dateStr) {
            totalTasks++;
          }
        }
      });

      const total = totalTasks > 0 ? totalTasks : (tasks.length > 0 ? tasks.length : 1);
      const rate = Math.round((completedCount / total) * 100);

      return {
        date: day,
        dateStr,
        dayName: format(day, 'EEE'),
        rate,
        completedCount,
        totalCount: total,
        isToday: format(day, 'yyyy-MM-dd') === format(today, 'yyyy-MM-dd')
      };
    });
  }, [completions, tasks]);

  // Monthly Matrix calculation (row by row, week by week)
  const matrixWeeks = useMemo(() => {
    const monthStart = startOfMonth(selectedMonth);
    const monthEnd = endOfMonth(selectedMonth);
    const weekStarts = eachWeekOfInterval({ start: monthStart, end: monthEnd }, { weekStartsOn: 0 }); // Sunday
    const today = new Date();
    const todayStr = format(today, 'yyyy-MM-dd');

    return weekStarts.map((weekStart, idx) => {
      const weekEnd = endOfWeek(weekStart, { weekStartsOn: 0 });
      const days = eachDayOfInterval({ start: weekStart, end: weekEnd });

      let weekCompleted = 0;
      let weekTotal = 0;

      const dayItems = days.map(day => {
        const dateStr = format(day, 'yyyy-MM-dd');
        const inCurrentMonth = isSameMonth(day, selectedMonth);
        const isFuture = day > today && dateStr !== todayStr;
        const isToday = dateStr === todayStr;

        let completedCount = 0;
        Object.values(completions).forEach((tc: Record<string, boolean>) => {
          if (tc && tc[dateStr]) completedCount++;
        });

        let totalTasks = 0;
        tasks.forEach(task => {
          if (!task.createdAt) {
            totalTasks++;
          } else {
            const createdAtDate = new Date(task.createdAt);
            if (format(createdAtDate, 'yyyy-MM-dd') <= dateStr) {
              totalTasks++;
            }
          }
        });

        const total = totalTasks > 0 ? totalTasks : (tasks.length > 0 ? tasks.length : 1);
        const rate = isFuture ? 0 : Math.round((completedCount / total) * 100);

        if (inCurrentMonth && !isFuture) {
          weekCompleted += completedCount;
          weekTotal += total;
        }

        return {
          date: day,
          dateStr,
          dayNum: format(day, 'd'),
          dayName: format(day, 'EEE'),
          weekday: format(day, 'EEEEE'), // S, M, T, W, T, F, S
          inCurrentMonth,
          isFuture,
          isToday,
          completedCount,
          totalCount: total,
          rate
        };
      });

      const weekRate = weekTotal > 0 ? Math.round((weekCompleted / weekTotal) * 100) : 0;

      return {
        weekNumber: idx + 1,
        startDate: weekStart,
        endDate: weekEnd,
        days: dayItems,
        weekRate,
        weekCompleted,
        weekTotal
      };
    });
  }, [completions, selectedMonth, tasks]);

  // Overall key metrics for stat cards
  const stats = useMemo(() => {
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    let todayCompleted = 0;
    Object.values(completions).forEach((tc: Record<string, boolean>) => {
      if (tc && tc[todayStr]) todayCompleted++;
    });

    const todayTotal = tasks.length > 0 ? tasks.length : 7;
    const todayRate = todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 100) : 0;

    // Day streak calculation (counts days with >= 1 completed task and all starred tasks completed, preserving break days)
    const streak = calculateRankingState(tasks, completions, undefined, breakSettings).currentStreak;

    // Monthly aggregates across all in-month days
    let monthCompleted = 0;
    let monthTotalPossible = 0;
    matrixWeeks.forEach(w => {
      w.days.forEach(d => {
        if (d.inCurrentMonth && !d.isFuture) {
          monthCompleted += d.completedCount;
          monthTotalPossible += d.totalCount;
        }
      });
    });

    const monthRate = monthTotalPossible > 0 ? Math.round((monthCompleted / monthTotalPossible) * 100) : 0;

    return {
      streak,
      todayRate,
      todayCompleted,
      todayTotal,
      monthRate,
      monthCompleted,
      monthTotalPossible
    };
  }, [completions, tasks, matrixWeeks, breakSettings]);

  const handlePrevMonth = () => {
    setSelectedMonth(prev => subMonths(prev, 1));
    setSelectedDayDetail(null);
  };

  const handleNextMonth = () => {
    setSelectedMonth(prev => addMonths(prev, 1));
    setSelectedDayDetail(null);
  };

  return (
    <div className={`w-full max-w-lg mx-auto rounded-[28px] border shadow-2xl p-4 sm:p-6 flex flex-col transition-all duration-300 select-none ${
      isDark ? 'bg-[#0B132B] border-blue-900/40 text-white' : 'bg-white border-neutral-200 text-neutral-900'
    }`}>
      {/* Header */}
      <div className="flex justify-between items-start gap-2 mb-5 sm:mb-6">
        <div className="min-w-0">
          <span className={`text-[11px] sm:text-xs font-bold uppercase tracking-widest block truncate ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
            {translateTerm(language, 'ANALYTICS & CONSISTENCY')}
          </span>
          <h2 className={`text-xl sm:text-2xl font-bold mt-1 tracking-tight ${isDark ? 'text-white' : 'text-neutral-900'}`}>
            {viewMode === '7days' ? translateTerm(language, 'Habits Overview') : translateTerm(language, 'Monthly Overview')}
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {/* Monthly / 7-Day Toggle Icon Button */}
          <button
            onClick={() => setViewMode(prev => prev === '7days' ? 'monthly' : '7days')}
            className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all cursor-pointer shadow-sm ${
              viewMode === 'monthly'
                ? 'bg-blue-600 text-white shadow-blue-500/30'
                : isDark ? 'bg-[#142346] border border-blue-500/30 text-blue-400 hover:text-white hover:bg-blue-500/20' : 'bg-blue-50 border border-blue-200 text-blue-600 hover:bg-blue-100'
            }`}
            title={viewMode === '7days' ? translateTerm(language, 'Switch to Monthly Matrix View') : translateTerm(language, 'Switch to 7 Days View')}
            aria-label={translateTerm(language, 'Toggle Monthly Matrix View')}
          >
            {viewMode === '7days' ? (
              <Calendar className="w-5 h-5" />
            ) : (
              <BarChart3 className="w-5 h-5" />
            )}
          </button>

          {onClose && (
            <button 
              onClick={onClose}
              className={`p-2 rounded-2xl transition-colors cursor-pointer ${
                isDark ? 'hover:bg-neutral-800 text-neutral-400 hover:text-white' : 'hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900'
              }`}
              title={translateTerm(language, 'Close')}
              aria-label={translateTerm(language, 'Close')}
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>

      {/* 3 Metric Cards */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-5 sm:mb-6">
        {/* Card 1: Day Streak */}
        <div className={`p-2.5 sm:p-4 rounded-2xl border text-center flex flex-col items-center justify-center transition-all min-w-0 ${
          isDark ? 'bg-[#121B30] border-blue-900/30 shadow-md' : 'bg-neutral-50 border-neutral-200 shadow-sm'
        }`}>
          <div className={`mb-1.5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
            <Flame className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
          </div>
          <span className={`text-xl sm:text-2xl font-black tracking-tight ${isDark ? 'text-white' : 'text-neutral-900'}`}>
            {stats.streak}
          </span>
          <span className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider mt-1 truncate max-w-full ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {translateTerm(language, 'DAY STREAK')}
          </span>
        </div>

        {/* Card 2: Today's Rate / Month's Rate */}
        <div className={`p-2.5 sm:p-4 rounded-2xl border text-center flex flex-col items-center justify-center transition-all min-w-0 ${
          isDark ? 'bg-[#121B30] border-blue-900/30 shadow-md' : 'bg-neutral-50 border-neutral-200 shadow-sm'
        }`}>
          <div className={`mb-1.5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
            <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
          </div>
          <span className={`text-xl sm:text-2xl font-black tracking-tight ${isDark ? 'text-white' : 'text-neutral-900'}`}>
            {viewMode === '7days' ? `${stats.todayRate}%` : `${stats.monthRate}%`}
          </span>
          <span className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider mt-1 truncate max-w-full ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {viewMode === '7days' ? translateTerm(language, "TODAY'S RATE") : translateTerm(language, "MONTH'S RATE")}
          </span>
        </div>

        {/* Card 3: Completed */}
        <div className={`p-2.5 sm:p-4 rounded-2xl border text-center flex flex-col items-center justify-center transition-all min-w-0 ${
          isDark ? 'bg-[#121B30] border-blue-900/30 shadow-md' : 'bg-neutral-50 border-neutral-200 shadow-sm'
        }`}>
          <div className={`mb-1.5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
            <Award className="w-5 h-5 sm:w-6 sm:h-6 stroke-[2.2]" />
          </div>
          <span className={`text-xl sm:text-2xl font-black tracking-tight ${isDark ? 'text-white' : 'text-neutral-900'}`}>
            {viewMode === '7days' 
              ? `${stats.todayCompleted}/${stats.todayTotal}` 
              : `${stats.monthCompleted}/${stats.monthTotalPossible}`}
          </span>
          <span className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider mt-1 truncate max-w-full ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {translateTerm(language, 'COMPLETED')}
          </span>
        </div>
      </div>

      {/* Main View Area */}
      {viewMode === '7days' ? (
        /* PAST 7 DAYS CONSISTENCY (Weekly Graph Style) */
        <div className="flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {translateTerm(language, 'PAST 7 DAYS CONSISTENCY')}
            </h3>
            <button
              onClick={() => setViewMode('monthly')}
              className={`text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                isDark ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'
              }`}
            >
              <span>{translateTerm(language, 'Monthly matrix view')}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* 7 Vertical Capsule Bars */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2.5 items-end justify-items-center h-44 pb-2">
            {past7Days.map(item => {
              const hasActivity = item.rate > 0;

              return (
                <div key={item.dateStr} className="flex flex-col items-center justify-end h-full w-full min-w-0">
                  {/* Percentage label on top */}
                  <span className={`text-[10px] sm:text-[11px] font-bold mb-2 transition-colors ${
                    hasActivity ? (isDark ? 'text-white' : 'text-neutral-900') : (isDark ? 'text-slate-500' : 'text-slate-400')
                  }`}>
                    {item.rate}%
                  </span>

                  {/* Capsule Track */}
                  <div className={`w-full max-w-[36px] sm:max-w-[40px] h-28 rounded-xl relative overflow-hidden flex flex-col justify-end p-0.5 transition-colors ${
                    isDark ? 'bg-[#10182C]' : 'bg-neutral-100'
                  }`}>
                    {hasActivity ? (
                      <div 
                        style={{ height: `${Math.max(16, item.rate)}%` }}
                        className="w-full rounded-lg bg-gradient-to-t from-blue-700 to-blue-500 shadow-[0_0_12px_rgba(59,130,246,0.35)] transition-all duration-500"
                        title={`${translateTerm(language, item.dayName)}: ${item.completedCount}/${item.totalCount} ${translateTerm(language, 'completed')} (${item.rate}%)`}
                      />
                    ) : (
                      /* Zero state dome capsule */
                      <div className={`w-full h-3.5 rounded-lg transition-colors ${
                        isDark ? 'bg-[#18233C]' : 'bg-neutral-200'
                      }`} />
                    )}
                  </div>

                  {/* Day label */}
                  <span className={`text-xs font-medium mt-2 capitalize ${
                    item.isToday ? (isDark ? 'text-blue-400 font-bold' : 'text-blue-600 font-bold') : (isDark ? 'text-slate-400' : 'text-slate-500')
                  }`}>
                    {translateTerm(language, item.dayName)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* MONTHLY MATRIX FORMAT (ROW BY ROW) */
        <div className="flex flex-col">
          {/* Month Navigator Header */}
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <button 
                onClick={handlePrevMonth}
                className={`p-1.5 rounded-xl border transition-colors ${
                  isDark ? 'bg-[#121B30] border-blue-900/30 text-slate-300 hover:text-white hover:bg-blue-900/20' : 'bg-neutral-100 border-neutral-200 text-slate-600 hover:bg-neutral-200'
                }`}
                title={translateTerm(language, 'Previous Month')}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <h3 className={`text-sm font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-neutral-900'}`}>
                {selectedMonth.toLocaleDateString(language, { month: 'long', year: 'numeric' })}
              </h3>
              <button 
                onClick={handleNextMonth}
                className={`p-1.5 rounded-xl border transition-colors ${
                  isDark ? 'bg-[#121B30] border-blue-900/30 text-slate-300 hover:text-white hover:bg-blue-900/20' : 'bg-neutral-100 border-neutral-200 text-slate-600 hover:bg-neutral-200'
                }`}
                title={translateTerm(language, 'Next Month')}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              onClick={() => setViewMode('7days')}
              className={`text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                isDark ? 'text-blue-400 hover:text-blue-300' : 'text-blue-600 hover:text-blue-700'
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{translateTerm(language, 'Back to 7 days')}</span>
            </button>
          </div>

          {/* Weekday Column Headers (Sun to Sat) */}
          <div className={`grid grid-cols-7 gap-2 text-center pb-2 mb-2 border-b ${isDark ? 'border-blue-900/20' : 'border-neutral-200'}`}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
              <span key={day} className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {translateTerm(language, day)}
              </span>
            ))}
          </div>

          {/* Matrix Rows (Each Row is a Week with 7-day capsule bars!) */}
          <div className="space-y-3.5 max-h-[360px] overflow-y-auto custom-scrollbar pr-1">
            {matrixWeeks.map(week => (
              <div 
                key={week.weekNumber} 
                className={`p-3 rounded-2xl border transition-all ${
                  isDark ? 'bg-[#0E1528] border-blue-900/30 shadow-sm' : 'bg-neutral-50 border-neutral-200'
                }`}
              >
                {/* Week Row Header */}
                <div className="flex items-center justify-between mb-2 px-1">
                  <span className={`text-[10px] font-bold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {translateTerm(language, 'Week')} {week.weekNumber} • {format(week.startDate, 'MMM d')} – {format(week.endDate, 'MMM d')}
                  </span>
                  <span className={`text-[10px] font-extrabold ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                    {week.weekRate}% {translateTerm(language, 'Week Avg')}
                  </span>
                </div>

                {/* 7 Days Grid Row in Capsule Bar Style */}
                <div className="grid grid-cols-7 gap-1.5 sm:gap-2 items-end justify-items-center h-28">
                  {week.days.map(item => {
                    const hasActivity = item.inCurrentMonth && !item.isFuture && item.rate > 0;
                    const isSelected = selectedDayDetail?.dateStr === item.dateStr;

                    return (
                      <div 
                        key={item.dateStr}
                        onClick={() => {
                          if (item.inCurrentMonth && !item.isFuture) {
                            setSelectedDayDetail({
                              dateStr: item.dateStr,
                              dayNum: item.dayNum,
                              dayName: item.dayName,
                              completed: item.completedCount,
                              total: item.totalCount,
                              rate: item.rate
                            });
                          }
                        }}
                        className={`flex flex-col items-center justify-end h-full w-full cursor-pointer transition-transform ${
                          !item.inCurrentMonth ? 'opacity-25' : isSelected ? 'scale-105' : 'hover:opacity-90'
                        }`}
                      >
                        {/* Percentage on Top */}
                        <span className={`text-[9px] sm:text-[10px] font-bold mb-1 transition-colors ${
                          !item.inCurrentMonth 
                            ? 'text-transparent'
                            : item.isToday 
                              ? (isDark ? 'text-blue-400 font-black' : 'text-blue-600 font-black')
                              : hasActivity ? (isDark ? 'text-white' : 'text-neutral-900') : (isDark ? 'text-slate-500' : 'text-slate-400')
                        }`}>
                          {item.inCurrentMonth ? (item.isFuture ? '-' : `${item.rate}%`) : ''}
                        </span>

                        {/* Capsule Bar Track */}
                        <div className={`w-full max-w-[34px] sm:max-w-[40px] h-16 rounded-xl relative overflow-hidden flex flex-col justify-end p-0.5 transition-all ${
                          isSelected 
                            ? 'ring-2 ring-blue-400 shadow-[0_0_12px_rgba(59,130,246,0.5)]' 
                            : item.isToday ? 'border border-blue-500/60' : ''
                        } ${isDark ? 'bg-[#141E34]' : 'bg-neutral-200'}`}>
                          {!item.inCurrentMonth ? (
                            <div className={`w-full h-1.5 rounded-lg opacity-20 ${isDark ? 'bg-slate-700' : 'bg-neutral-400'}`} />
                          ) : item.isFuture ? (
                            <div className={`w-full h-2 rounded-lg opacity-30 ${isDark ? 'bg-slate-700' : 'bg-neutral-400'}`} />
                          ) : hasActivity ? (
                            <div 
                              style={{ height: `${Math.max(18, item.rate)}%` }}
                              className="w-full rounded-lg bg-gradient-to-t from-blue-700 to-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.35)] transition-all duration-300"
                              title={`${translateTerm(language, item.dayName)} ${item.dayNum}: ${item.completedCount}/${item.totalCount} ${translateTerm(language, 'completed')} (${item.rate}%)`}
                            />
                          ) : (
                            <div className={`w-full h-2.5 rounded-lg transition-colors ${
                              isDark ? 'bg-[#1C2946]' : 'bg-neutral-300'
                            }`} />
                          )}
                        </div>

                        {/* Day Number on Bottom */}
                        <span className={`text-[10px] sm:text-[11px] font-bold mt-1.5 transition-colors ${
                          !item.inCurrentMonth
                            ? (isDark ? 'text-slate-600' : 'text-slate-400')
                            : item.isToday
                              ? (isDark ? 'text-blue-400 font-extrabold underline underline-offset-2' : 'text-blue-600 font-extrabold underline underline-offset-2')
                              : isDark ? 'text-slate-300' : 'text-slate-700'
                        }`}>
                          {item.dayNum}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Interactive Inspection Detail Card */}
          {selectedDayDetail && (
            <div className={`mt-3.5 p-2.5 rounded-xl border text-center text-xs flex items-center justify-between animate-in fade-in duration-150 ${
              isDark ? 'bg-[#121B30] border-blue-900/40 text-blue-200' : 'bg-blue-50 border-blue-200 text-blue-900'
            }`}>
              <div className="flex items-center gap-1.5">
                <span className={`font-bold ${isDark ? 'text-white' : 'text-neutral-900'}`}>{translateTerm(language, selectedDayDetail.dayName)}, {format(new Date(selectedDayDetail.dateStr), 'MMM d')}</span>
                <span className="text-slate-400">•</span>
                <span>{selectedDayDetail.completed}/{selectedDayDetail.total} {translateTerm(language, 'habits completed')}</span>
              </div>
              <span className={`font-extrabold ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>{selectedDayDetail.rate}%</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
