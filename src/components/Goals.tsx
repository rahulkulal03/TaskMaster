import React, { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  Calendar,
  Check,
  CheckCircle2,
  Circle,
  Loader2,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { GoalCategory, GoalItem, GoalPriority } from '../types';
import { t } from '../translations';
import {
  createUserGoal,
  deleteUserGoal,
  fetchUserGoals,
  getCachedGoals,
  GoalUserMeta,
  updateUserGoal,
} from '../utils/firestoreGoals';

interface GoalsProps {
  uid: string;
  userMeta?: GoalUserMeta;
  isDark: boolean;
  language: string;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

type GoalFilter = 'all' | 'active' | 'completed';

const CATEGORIES: { value: GoalCategory; labelKey: string }[] = [
  { value: 'Fitness', labelKey: 'goals.cat_fitness' },
  { value: 'Education', labelKey: 'goals.cat_education' },
  { value: 'Career', labelKey: 'goals.cat_career' },
  { value: 'Personal Development', labelKey: 'goals.cat_personal_development' },
  { value: 'Health', labelKey: 'goals.cat_health' },
  { value: 'Other', labelKey: 'goals.cat_other' },
];

const PRIORITIES: { value: GoalPriority; labelKey: string }[] = [
  { value: 'Low', labelKey: 'goals.pri_low' },
  { value: 'Medium', labelKey: 'goals.pri_medium' },
  { value: 'High', labelKey: 'goals.pri_high' },
];

function getCategoryLabel(category: GoalCategory, language: string): string {
  const match = CATEGORIES.find((c) => c.value === category);
  return match ? t(language, match.labelKey) : category;
}

function getPriorityLabel(priority: GoalPriority, language: string): string {
  const match = PRIORITIES.find((p) => p.value === priority);
  return match ? t(language, match.labelKey) : priority;
}

export function Goals({ uid, userMeta, isDark, language, onToast }: GoalsProps) {
  const [goals, setGoals] = useState<GoalItem[]>(() => getCachedGoals(uid));
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [filter, setFilter] = useState<GoalFilter>('all');

  // Create / Edit modal state
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalItem | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [descInput, setDescInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<GoalCategory>('Personal Development');
  const [targetDateInput, setTargetDateInput] = useState(() =>
    format(new Date(Date.now() + 14 * 86400000), 'yyyy-MM-dd')
  );
  const [priorityInput, setPriorityInput] = useState<GoalPriority>('Medium');
  const [progressInput, setProgressInput] = useState<number>(0);
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Delete confirmation modal state
  const [goalToDelete, setGoalToDelete] = useState<GoalItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Per-card async action guard
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    fetchUserGoals(uid)
      .then((res) => {
        if (!active) return;
        setGoals(res.goals);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [uid]);

  const counts = useMemo(() => {
    const total = goals.length;
    const completed = goals.filter((g) => g.completed).length;
    const active = total - completed;
    return { total, active, completed };
  }, [goals]);

  const filteredGoals = useMemo(() => {
    if (filter === 'active') return goals.filter((g) => !g.completed);
    if (filter === 'completed') return goals.filter((g) => g.completed);
    return goals;
  }, [goals, filter]);

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const openCreateModal = () => {
    setEditingGoal(null);
    setTitleInput('');
    setDescInput('');
    setCategoryInput('Personal Development');
    setTargetDateInput(format(new Date(Date.now() + 14 * 86400000), 'yyyy-MM-dd'));
    setPriorityInput('Medium');
    setProgressInput(0);
    setFormError('');
    setShowFormModal(true);
  };

  const openEditModal = (goal: GoalItem) => {
    setEditingGoal(goal);
    setTitleInput(goal.title);
    setDescInput(goal.description);
    setCategoryInput(goal.category);
    setTargetDateInput(goal.targetDate || todayStr);
    setPriorityInput(goal.priority);
    setProgressInput(goal.progress);
    setFormError('');
    setShowFormModal(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleInput.trim()) {
      setFormError(t(language, 'goals.err_title_required'));
      return;
    }
    if (!targetDateInput) {
      setFormError(t(language, 'goals.err_date_required'));
      return;
    }

    setFormError('');
    setIsSubmitting(true);
    try {
      if (editingGoal) {
        const res = await updateUserGoal(
          uid,
          editingGoal,
          {
            title: titleInput,
            description: descInput,
            category: categoryInput,
            targetDate: targetDateInput,
            priority: priorityInput,
            progress: progressInput,
            completed: progressInput >= 100,
          },
          userMeta
        );
        setGoals((prev) => prev.map((g) => (g.id === editingGoal.id ? res.goal : g)));
        onToast('success', t(language, 'goals.toast_updated'));
      } else {
        const res = await createUserGoal(
          uid,
          {
            title: titleInput,
            description: descInput,
            category: categoryInput,
            targetDate: targetDateInput,
            priority: priorityInput,
          },
          userMeta
        );
        setGoals((prev) => [res.goal, ...prev]);
        onToast('success', t(language, 'goals.toast_created'));
      }
      setShowFormModal(false);
    } catch {
      // Refresh from local cache fallback kept inside firestoreGoals
      setGoals(getCachedGoals(uid));
      onToast('error', t(language, 'goals.toast_error'));
      setShowFormModal(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleCompleted = async (goal: GoalItem) => {
    if (busyGoalId === goal.id) return;
    setBusyGoalId(goal.id);
    const nextCompleted = !goal.completed;
    try {
      const res = await updateUserGoal(
        uid,
        goal,
        {
          completed: nextCompleted,
          progress: nextCompleted ? 100 : goal.progress === 100 ? 50 : goal.progress,
        },
        userMeta
      );
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? res.goal : g)));
      onToast(
        'success',
        nextCompleted ? t(language, 'goals.toast_completed') : t(language, 'goals.toast_updated')
      );
    } catch {
      setGoals(getCachedGoals(uid));
      onToast('error', t(language, 'goals.toast_error'));
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleAdjustProgress = async (goal: GoalItem, nextProgress: number) => {
    const clamped = Math.max(0, Math.min(100, nextProgress));
    if (clamped === goal.progress && goal.completed === (clamped >= 100)) return;
    setBusyGoalId(goal.id);
    try {
      const res = await updateUserGoal(
        uid,
        goal,
        {
          progress: clamped,
          completed: clamped >= 100,
        },
        userMeta
      );
      setGoals((prev) => prev.map((g) => (g.id === goal.id ? res.goal : g)));
      if (clamped >= 100 && !goal.completed) {
        onToast('success', t(language, 'goals.toast_completed'));
      }
    } catch {
      setGoals(getCachedGoals(uid));
      onToast('error', t(language, 'goals.toast_error'));
    } finally {
      setBusyGoalId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!goalToDelete) return;
    setIsDeleting(true);
    const deletingId = goalToDelete.id;
    try {
      await deleteUserGoal(uid, deletingId);
      setGoals((prev) => prev.filter((g) => g.id !== deletingId));
      onToast('success', t(language, 'goals.toast_deleted'));
      setGoalToDelete(null);
    } catch {
      setGoals(getCachedGoals(uid));
      onToast('error', t(language, 'goals.toast_error'));
      setGoalToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const priorityAccent = (p: GoalPriority) => {
    if (p === 'High') {
      return isDark
        ? 'text-rose-400 bg-rose-500/10 border-rose-500/30'
        : 'text-rose-700 bg-rose-50 border-rose-200';
    }
    if (p === 'Medium') {
      return isDark
        ? 'text-amber-300 bg-amber-500/10 border-amber-500/30'
        : 'text-amber-700 bg-amber-50 border-amber-200';
    }
    return isDark
      ? 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
      : 'text-emerald-700 bg-emerald-50 border-emerald-200';
  };

  return (
    <div className="space-y-4">
      {/* Top Action & Summary Counters */}
      <div
        className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
          isDark
            ? 'bg-[#131D33] border-blue-900/30 shadow-lg'
            : 'bg-white border-neutral-200 shadow-sm'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center border shrink-0 ${
                isDark
                  ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                  : 'bg-blue-50 border-blue-200 text-blue-600'
              }`}
            >
              <Target className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                className={`text-base sm:text-lg font-bold tracking-tight ${
                  isDark ? 'text-white' : 'text-neutral-900'
                }`}
              >
                {t(language, 'dashboard.goals')}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold shadow-md transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{t(language, 'goals.add_new')}</span>
          </button>
        </div>

        {/* 3 Summary Metric Cards */}
        <div className="grid grid-cols-3 gap-2.5">
          <div
            className={`rounded-xl p-3 border ${
              isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-neutral-50 border-neutral-200'
            }`}
          >
            <div
              className={`text-[10px] sm:text-xs font-semibold uppercase tracking-wider ${
                isDark ? 'text-slate-400' : 'text-neutral-500'
              }`}
            >
              {t(language, 'goals.total')}
            </div>
            <div
              className={`text-xl sm:text-2xl font-extrabold mt-0.5 tabular-nums ${
                isDark ? 'text-white' : 'text-neutral-900'
              }`}
            >
              {counts.total}
            </div>
          </div>

          <div
            className={`rounded-xl p-3 border ${
              isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-neutral-50 border-neutral-200'
            }`}
          >
            <div
              className={`text-[10px] sm:text-xs font-semibold uppercase tracking-wider ${
                isDark ? 'text-blue-400' : 'text-blue-600'
              }`}
            >
              {t(language, 'goals.active')}
            </div>
            <div
              className={`text-xl sm:text-2xl font-extrabold mt-0.5 tabular-nums ${
                isDark ? 'text-white' : 'text-neutral-900'
              }`}
            >
              {counts.active}
            </div>
          </div>

          <div
            className={`rounded-xl p-3 border ${
              isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-neutral-50 border-neutral-200'
            }`}
          >
            <div
              className={`text-[10px] sm:text-xs font-semibold uppercase tracking-wider ${
                isDark ? 'text-emerald-400' : 'text-emerald-600'
              }`}
            >
              {t(language, 'goals.completed')}
            </div>
            <div
              className={`text-xl sm:text-2xl font-extrabold mt-0.5 tabular-nums ${
                isDark ? 'text-white' : 'text-neutral-900'
              }`}
            >
              {counts.completed}
            </div>
          </div>
        </div>

        {/* Filter Segmented Control */}
        <div
          className={`mt-4 inline-flex w-full sm:w-auto p-1 rounded-xl border ${
            isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-neutral-100 border-neutral-200'
          }`}
        >
          {(
            [
              { id: 'all', label: t(language, 'goals.filter_all'), count: counts.total },
              { id: 'active', label: t(language, 'goals.filter_active'), count: counts.active },
              {
                id: 'completed',
                label: t(language, 'goals.filter_completed'),
                count: counts.completed,
              },
            ] as const
          ).map((item) => {
            const active = filter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`flex-1 sm:flex-initial px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                <span>{item.label}</span>
                <span className="opacity-75 tabular-nums">({item.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading Skeletons */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`rounded-2xl border p-4 space-y-3 animate-pulse ${
                isDark ? 'bg-[#131D33] border-blue-900/30' : 'bg-white border-neutral-200'
              }`}
            >
              <div className="flex justify-between gap-3">
                <div className={`h-5 w-2/3 rounded-lg ${isDark ? 'bg-slate-800' : 'bg-neutral-200'}`} />
                <div className={`h-5 w-16 rounded-lg ${isDark ? 'bg-slate-800' : 'bg-neutral-200'}`} />
              </div>
              <div className={`h-3 w-full rounded ${isDark ? 'bg-slate-800/80' : 'bg-neutral-100'}`} />
              <div className={`h-2.5 w-full rounded-full ${isDark ? 'bg-slate-800' : 'bg-neutral-200'}`} />
            </div>
          ))}
        </div>
      ) : filteredGoals.length === 0 ? (
        /* Empty State */
        <div
          className={`rounded-2xl border p-8 text-center flex flex-col items-center justify-center gap-3 ${
            isDark ? 'bg-[#131D33] border-blue-900/30' : 'bg-white border-neutral-200'
          }`}
        >
          <div
            className={`w-14 h-14 rounded-2xl border flex items-center justify-center ${
              isDark
                ? 'bg-blue-500/15 border-blue-500/30 text-blue-400'
                : 'bg-blue-50 border-blue-200 text-blue-600'
            }`}
          >
            <Target className="w-7 h-7" />
          </div>
          <h3 className={`text-base font-bold ${isDark ? 'text-white' : 'text-neutral-900'}`}>
            {goals.length === 0 ? t(language, 'goals.empty_title') : t(language, 'goals.empty_filtered')}
          </h3>
          <p className={`text-xs max-w-xs ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
            {t(language, 'goals.empty_desc')}
          </p>
          {goals.length === 0 && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t(language, 'goals.add_new')}</span>
            </button>
          )}
        </div>
      ) : (
        /* Goal Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredGoals.map((goal) => {
            const isOverdue = !goal.completed && Boolean(goal.targetDate) && goal.targetDate < todayStr;
            const isBusy = busyGoalId === goal.id;

            return (
              <div
                key={goal.id}
                className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-all hover:translate-y-[-1px] ${
                  isDark
                    ? 'bg-[#131D33] border-blue-900/30 hover:border-blue-500/40 shadow-md'
                    : 'bg-white border-neutral-200 hover:border-blue-300 shadow-sm'
                }`}
              >
                {/* Header row */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleToggleCompleted(goal)}
                        title={
                          goal.completed
                            ? t(language, 'goals.mark_active')
                            : t(language, 'goals.mark_complete')
                        }
                        className={`mt-0.5 shrink-0 transition-transform active:scale-90 cursor-pointer ${
                          goal.completed
                            ? 'text-emerald-400'
                            : isDark
                            ? 'text-slate-500 hover:text-blue-400'
                            : 'text-neutral-400 hover:text-blue-600'
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : goal.completed ? (
                          <CheckCircle2 className="w-5 h-5" />
                        ) : (
                          <Circle className="w-5 h-5" />
                        )}
                      </button>

                      <div className="min-w-0">
                        <h3
                          className={`text-sm sm:text-base font-bold leading-snug break-words ${
                            goal.completed
                              ? isDark
                                ? 'line-through text-slate-400'
                                : 'line-through text-neutral-400'
                              : isDark
                              ? 'text-white'
                              : 'text-neutral-900'
                          }`}
                        >
                          {goal.title}
                        </h3>
                        {goal.description && (
                          <p
                            className={`text-xs mt-1 leading-relaxed line-clamp-2 ${
                              isDark ? 'text-slate-400' : 'text-neutral-600'
                            }`}
                          >
                            {goal.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(goal)}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          isDark
                            ? 'text-slate-400 hover:text-white hover:bg-white/10'
                            : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100'
                        }`}
                        title={t(language, 'goals.edit_goal')}
                        aria-label={t(language, 'goals.edit_goal')}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setGoalToDelete(goal)}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          isDark
                            ? 'text-slate-400 hover:text-rose-400 hover:bg-rose-500/10'
                            : 'text-neutral-500 hover:text-rose-600 hover:bg-rose-50'
                        }`}
                        title={t(language, 'goals.delete_title')}
                        aria-label={t(language, 'goals.delete_title')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Metadata row (Category, Priority, Date) */}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-semibold">
                    <span
                      className={`px-2 py-0.5 rounded-md border ${
                        isDark
                          ? 'bg-[#0B1120] border-blue-900/40 text-blue-300'
                          : 'bg-blue-50 border-blue-200 text-blue-700'
                      }`}
                    >
                      {getCategoryLabel(goal.category, language)}
                    </span>

                    <span className={`px-2 py-0.5 rounded-md border ${priorityAccent(goal.priority)}`}>
                      {getPriorityLabel(goal.priority, language)}
                    </span>

                    {goal.targetDate && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${
                          isOverdue
                            ? 'text-rose-400 bg-rose-500/10 border-rose-500/30'
                            : isDark
                            ? 'bg-[#0B1120] border-slate-800 text-slate-400'
                            : 'bg-neutral-100 border-neutral-200 text-neutral-600'
                        }`}
                      >
                        <Calendar className="w-3 h-3" />
                        <span>{goal.targetDate}</span>
                        {isOverdue && <span className="font-bold">• {t(language, 'goals.overdue')}</span>}
                      </span>
                    )}
                  </div>
                </div>

                {/* Progress Bar & Controls */}
                <div
                  className={`rounded-xl p-2.5 border ${
                    isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-neutral-50 border-neutral-200'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                    <span className={isDark ? 'text-slate-300' : 'text-neutral-700'}>
                      {t(language, 'goals.progress_label')}
                    </span>
                    <span
                      className={`tabular-nums font-bold ${
                        goal.completed
                          ? 'text-emerald-400'
                          : isDark
                          ? 'text-blue-400'
                          : 'text-blue-600'
                      }`}
                    >
                      {goal.progress}%
                    </span>
                  </div>

                  <div
                    className={`w-full h-2 rounded-full overflow-hidden ${
                      isDark ? 'bg-[#18233C]' : 'bg-neutral-200'
                    }`}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        goal.completed
                          ? 'bg-emerald-500'
                          : 'bg-gradient-to-r from-blue-700 to-blue-500'
                      }`}
                      style={{ width: `${goal.progress}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy || goal.progress <= 0}
                        onClick={() => handleAdjustProgress(goal, goal.progress - 10)}
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                          isDark
                            ? 'bg-[#131D33] border-blue-900/40 text-slate-300 hover:text-white'
                            : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-100'
                        }`}
                      >
                        -10%
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || goal.progress >= 100}
                        onClick={() => handleAdjustProgress(goal, goal.progress + 10)}
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer disabled:opacity-40 ${
                          isDark
                            ? 'bg-[#131D33] border-blue-900/40 text-slate-300 hover:text-white'
                            : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-100'
                        }`}
                      >
                        +10%
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleCompleted(goal)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                        goal.completed
                          ? isDark
                            ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                            : 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
                          : 'bg-blue-600/20 text-blue-400 hover:bg-blue-600/30'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                      <span>
                        {goal.completed
                          ? t(language, 'goals.mark_active')
                          : t(language, 'goals.mark_complete')}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Goal In-App Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/45 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto">
          <div
            className="absolute inset-0"
            onClick={() => !isSubmitting && setShowFormModal(false)}
          />
          <div
            className={`relative w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl z-10 animate-in zoom-in-95 duration-200 my-auto max-h-[90vh] overflow-y-auto custom-scrollbar ${
              isDark
                ? 'bg-[#131D33] border-blue-900/40 text-white'
                : 'bg-white border-neutral-200 text-neutral-900'
            }`}
          >
            <div
              className={`flex items-center justify-between pb-3 mb-4 border-b ${
                isDark ? 'border-slate-800' : 'border-neutral-200'
              }`}
            >
              <h3 className="text-base sm:text-lg font-bold">
                {editingGoal ? t(language, 'goals.edit_goal') : t(language, 'goals.add_new')}
              </h3>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setShowFormModal(false)}
                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                  isDark ? 'text-slate-400 hover:text-white' : 'text-neutral-500 hover:text-neutral-900'
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="mb-3 p-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs font-medium">
                {formError}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label
                  className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${
                    isDark ? 'text-slate-400' : 'text-neutral-500'
                  }`}
                >
                  {t(language, 'goals.title_label')} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder={t(language, 'goals.title_placeholder')}
                  className={`w-full border rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 transition-colors ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/40 text-white placeholder-slate-500'
                      : 'bg-neutral-50 border-neutral-300 text-neutral-900 placeholder-neutral-400'
                  }`}
                />
              </div>

              <div>
                <label
                  className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${
                    isDark ? 'text-slate-400' : 'text-neutral-500'
                  }`}
                >
                  {t(language, 'goals.desc_label')}
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={descInput}
                  onChange={(e) => setDescInput(e.target.value)}
                  placeholder={t(language, 'goals.desc_placeholder')}
                  className={`w-full border rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-blue-500 transition-colors resize-none ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/40 text-white placeholder-slate-500'
                      : 'bg-neutral-50 border-neutral-300 text-neutral-900 placeholder-neutral-400'
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${
                      isDark ? 'text-slate-400' : 'text-neutral-500'
                    }`}
                  >
                    {t(language, 'goals.category_label')}
                  </label>
                  <select
                    value={categoryInput}
                    onChange={(e) => setCategoryInput(e.target.value as GoalCategory)}
                    className={`w-full border rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 transition-colors ${
                      isDark
                        ? 'bg-[#0B1120] border-blue-900/40 text-white'
                        : 'bg-neutral-50 border-neutral-300 text-neutral-900'
                    }`}
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat.value} value={cat.value}>
                        {t(language, cat.labelKey)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    className={`text-[11px] font-bold uppercase tracking-wider block mb-1 ${
                      isDark ? 'text-slate-400' : 'text-neutral-500'
                    }`}
                  >
                    {t(language, 'goals.target_date')} <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="date"
                    value={targetDateInput}
                    onChange={(e) => setTargetDateInput(e.target.value)}
                    className={`w-full border rounded-xl px-3 py-2.5 text-sm outline-none focus:border-blue-500 font-mono transition-colors ${
                      isDark
                        ? 'bg-[#0B1120] border-blue-900/40 text-white'
                        : 'bg-neutral-50 border-neutral-300 text-neutral-900'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label
                  className={`text-[11px] font-bold uppercase tracking-wider block mb-1.5 ${
                    isDark ? 'text-slate-400' : 'text-neutral-500'
                  }`}
                >
                  {t(language, 'goals.priority_label')}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {PRIORITIES.map((p) => {
                    const selected = priorityInput === p.value;
                    return (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => setPriorityInput(p.value)}
                        className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                          selected
                            ? 'bg-blue-600 border-blue-500 text-white shadow-sm'
                            : isDark
                            ? 'bg-[#0B1120] border-blue-900/40 text-slate-300 hover:border-blue-500/50'
                            : 'bg-neutral-50 border-neutral-300 text-neutral-700 hover:border-neutral-400'
                        }`}
                      >
                        {t(language, p.labelKey)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {editingGoal && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        isDark ? 'text-slate-400' : 'text-neutral-500'
                      }`}
                    >
                      {t(language, 'goals.progress_label')}
                    </label>
                    <span className="text-xs font-bold text-blue-400 tabular-nums">
                      {progressInput}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={progressInput}
                    onChange={(e) => setProgressInput(Number(e.target.value))}
                    className="w-full accent-blue-600 cursor-pointer"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setShowFormModal(false)}
                  className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/40 text-slate-300 hover:text-white'
                      : 'bg-neutral-100 border-neutral-300 text-neutral-700 hover:bg-neutral-200'
                  }`}
                >
                  {t(language, 'goals.cancel')}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold shadow-md transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {editingGoal ? t(language, 'goals.save_btn') : t(language, 'goals.create_btn')}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {goalToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-md animate-in fade-in duration-200">
          <div
            className="absolute inset-0"
            onClick={() => !isDeleting && setGoalToDelete(null)}
          />
          <div
            className={`relative w-full max-w-sm rounded-2xl border p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-200 ${
              isDark
                ? 'bg-[#131D33] border-rose-500/30 text-white'
                : 'bg-white border-neutral-200 text-neutral-900'
            }`}
          >
            <div className="flex items-center gap-2.5 mb-2">
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-4 h-4" />
              </div>
              <h3 className="text-base font-bold">{t(language, 'goals.delete_title')}</h3>
            </div>

            <p className={`text-xs leading-relaxed mb-2 ${isDark ? 'text-slate-300' : 'text-neutral-600'}`}>
              {t(language, 'goals.delete_confirm_msg')}
            </p>
            <p className="text-xs font-bold mb-4 truncate">“{goalToDelete.title}”</p>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setGoalToDelete(null)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                  isDark
                    ? 'bg-[#0B1120] border-blue-900/40 text-slate-300 hover:text-white'
                    : 'bg-neutral-100 border-neutral-300 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                {t(language, 'goals.cancel')}
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-60"
              >
                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{t(language, 'goals.delete_btn')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
