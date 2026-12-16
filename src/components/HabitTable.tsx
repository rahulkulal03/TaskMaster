import React, { useState, useRef, useEffect, useLayoutEffect } from 'react';
import { Task, Completions, BreakSettings } from '../types';
import { format, isToday, isSameMonth } from 'date-fns';
import { Plus, Pencil, Trash2, Check, LayoutGrid, Star, X, Sparkles, HelpCircle } from 'lucide-react';
import { isBreakDay } from '../utils/ranking';

import { t, translateTerm } from '../translations';

interface Props {
  tasks: Task[];
  completions: Completions;
  dates: Date[];
  onToggle: (taskId: string, dateStr: string) => void;
  onAdd: (title: string, isStarred: boolean) => string | void;
  onUpdate: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  isDark: boolean;
  language: string;
  onToggleOverview?: () => void;
  todayTrigger?: number;
  openAddTrigger?: number;
  onOpenGuide?: () => void;
  monthJumpTarget?: { month: Date; seq: number } | null;
  onVisibleMonthChange?: (visibleDate: Date) => void;
  onNeedMoreDates?: (direction: 'prev' | 'next') => void;
  breakSettings?: BreakSettings;
}

export function HabitTable({
  tasks,
  completions,
  dates,
  onToggle,
  onAdd,
  onUpdate,
  onDelete,
  isDark,
  language,
  onToggleOverview,
  todayTrigger,
  openAddTrigger,
  onOpenGuide,
  monthJumpTarget,
  onVisibleMonthChange,
  onNeedMoreDates,
  breakSettings,
}: Props) {
  const orderedTasks = React.useMemo(
    () => [...tasks].sort((a, b) => Number(Boolean(b.isStarred)) - Number(Boolean(a.isStarred))),
    [tasks]
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskStarred, setNewTaskStarred] = useState(false);
  const [pendingDeleteTask, setPendingDeleteTask] = useState<Task | null>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const addInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const dateColRefs = useRef<(HTMLTableCellElement | null)[]>([]);

  // Drag & inertia scrolling state (supports smooth up, down, left, right)
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef({
    active: false,
    hasMoved: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
    lastX: 0,
    lastY: 0,
    lastTime: 0,
    vx: 0,
    vy: 0,
  });
  const suppressClickRef = useRef(false);
  const inertiaRafRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const programmaticScrollUntilRef = useRef(0);
  const hasInitializedScrollRef = useRef(false);
  const isExtendingEdgeRef = useRef(false);
  const prevAnchorDateRef = useRef<{ dateStr: string; offsetLeft: number } | null>(null);
  const lastMonthJumpSeqRef = useRef<number | undefined>(undefined);
  const prevTodayTriggerRef = useRef<number | undefined>(todayTrigger);

  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingId]);

  useEffect(() => {
    if (isAddModalOpen && addInputRef.current) {
      setTimeout(() => {
        addInputRef.current?.focus();
      }, 40);
    }
  }, [isAddModalOpen]);

  const prevOpenAddTriggerRef = useRef(openAddTrigger || 0);
  useEffect(() => {
    if (openAddTrigger && openAddTrigger !== prevOpenAddTriggerRef.current) {
      prevOpenAddTriggerRef.current = openAddTrigger;
      setNewTaskTitle('');
      setNewTaskStarred(false);
      setIsAddModalOpen(true);
    }
  }, [openAddTrigger]);

  const stopInertia = () => {
    if (inertiaRafRef.current !== null) {
      cancelAnimationFrame(inertiaRafRef.current);
      inertiaRafRef.current = null;
    }
  };

  const scrollToDateStr = (targetDateStr: string, behavior: ScrollBehavior = 'smooth') => {
    if (!scrollRef.current || dates.length === 0) return;
    const targetEl = document.getElementById(`date-col-${targetDateStr}`);
    if (targetEl && scrollRef.current) {
      stopInertia();
      const container = scrollRef.current;
      const taskCol = container.querySelector('th:first-child') as HTMLElement | null;
      const taskColWidth = taskCol ? taskCol.offsetWidth : 120;

      const targetCenter = targetEl.offsetLeft + targetEl.offsetWidth / 2;
      const visibleCenter = (container.clientWidth + taskColWidth) / 2;
      const scrollPos = Math.max(0, targetCenter - visibleCenter);

      programmaticScrollUntilRef.current = Date.now() + (behavior === 'smooth' ? 850 : 120);
      container.scrollTo({ left: scrollPos, behavior });
    }
  };

  const scrollToDateStart = (targetDateStr: string, behavior: ScrollBehavior = 'smooth') => {
    if (!scrollRef.current || dates.length === 0) return;
    const targetEl = document.getElementById(`date-col-${targetDateStr}`);
    if (targetEl && scrollRef.current) {
      stopInertia();
      const container = scrollRef.current;
      const taskCol = container.querySelector('th:first-child') as HTMLElement | null;
      const taskColWidth = taskCol ? taskCol.offsetWidth : 120;

      const scrollPos = Math.max(0, targetEl.offsetLeft - taskColWidth);

      programmaticScrollUntilRef.current = Date.now() + (behavior === 'smooth' ? 850 : 120);
      container.scrollTo({ left: scrollPos, behavior });
    }
  };

  const scrollToToday = (behavior: ScrollBehavior = 'smooth') => {
    if (dates.length === 0) return;
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    let targetDateStr = todayStr;
    const todayIndex = dates.findIndex(d => format(d, 'yyyy-MM-dd') === todayStr);
    if (todayIndex === -1) {
      targetDateStr = format(dates[Math.floor(dates.length / 2)], 'yyyy-MM-dd');
    }
    scrollToDateStr(targetDateStr, behavior);
  };

  // Preserve exact horizontal scroll position when earlier months are prepended
  useLayoutEffect(() => {
    if (dates.length === 0) return;
    const firstDateStr = format(dates[0], 'yyyy-MM-dd');
    const prevAnchor = prevAnchorDateRef.current;

    if (prevAnchor && prevAnchor.dateStr !== firstDateStr && scrollRef.current) {
      const oldFirstEl = document.getElementById(`date-col-${prevAnchor.dateStr}`);
      if (oldFirstEl) {
        const delta = oldFirstEl.offsetLeft - prevAnchor.offsetLeft;
        if (delta !== 0) {
          scrollRef.current.scrollLeft += delta;
          dragStateRef.current.scrollLeft += delta;
        }
      }
    }

    const newFirstEl = document.getElementById(`date-col-${firstDateStr}`);
    if (newFirstEl) {
      prevAnchorDateRef.current = { dateStr: firstDateStr, offsetLeft: newFirstEl.offsetLeft };
    }
    dateColRefs.current.length = dates.length;
    isExtendingEdgeRef.current = false;
  }, [dates]);

  // Initial centering on Today once on mount
  useEffect(() => {
    if (hasInitializedScrollRef.current || dates.length === 0) return;
    hasInitializedScrollRef.current = true;
    scrollToToday('auto');
    const timer = setTimeout(() => {
      scrollToToday('auto');
    }, 80);
    return () => clearTimeout(timer);
  }, [dates]);

  // Smoothly scroll to Today when Today button / Home tab is triggered
  useEffect(() => {
    if (todayTrigger === undefined || todayTrigger === prevTodayTriggerRef.current) return;
    prevTodayTriggerRef.current = todayTrigger;
    scrollToToday('smooth');
  }, [todayTrigger]);

  // Smoothly scroll to 1st day of target month (or Today for current month) when Prev/Next arrows are clicked
  useLayoutEffect(() => {
    if (!monthJumpTarget || monthJumpTarget.seq === lastMonthJumpSeqRef.current) return;
    const targetMonth = monthJumpTarget.month;
    const now = new Date();
    const isCurrentMonth = isSameMonth(targetMonth, now);
    const targetDate = isCurrentMonth
      ? now
      : new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 1);
    const targetDateStr = format(targetDate, 'yyyy-MM-dd');
    const targetEl = document.getElementById(`date-col-${targetDateStr}`);
    if (!targetEl) return; // Wait until dates state includes the expanded month
    lastMonthJumpSeqRef.current = monthJumpTarget.seq;
    if (isCurrentMonth) {
      scrollToDateStr(targetDateStr, 'smooth');
    } else {
      scrollToDateStart(targetDateStr, 'smooth');
    }
  }, [monthJumpTarget, dates]);

  const detectVisibleMonthAndEdges = () => {
    const container = scrollRef.current;
    if (!container || dates.length === 0) return;

    // 1. Update Month & Year header to match center visible date column
    if (Date.now() >= programmaticScrollUntilRef.current && onVisibleMonthChange) {
      const taskCol = container.querySelector('th:first-child') as HTMLElement | null;
      const taskColWidth = taskCol ? taskCol.offsetWidth : 120;
      const visibleCenterX = container.scrollLeft + taskColWidth + (container.clientWidth - taskColWidth) / 2;

      let lo = 0;
      let hi = dates.length - 1;
      let matchedIdx = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const el = dateColRefs.current[mid];
        if (!el) break;
        const left = el.offsetLeft;
        const right = left + el.offsetWidth;
        if (visibleCenterX < left) {
          hi = mid - 1;
        } else if (visibleCenterX > right) {
          lo = mid + 1;
        } else {
          matchedIdx = mid;
          break;
        }
        matchedIdx = mid;
      }
      const centerDate = dates[Math.max(0, Math.min(dates.length - 1, matchedIdx))];
      if (centerDate) {
        onVisibleMonthChange(centerDate);
      }
    }

    // 2. Seamlessly load more months when approaching left or right edge
    if (!isExtendingEdgeRef.current && onNeedMoreDates) {
      if (container.scrollLeft < 420) {
        isExtendingEdgeRef.current = true;
        onNeedMoreDates('prev');
      } else if (container.scrollLeft + container.clientWidth > container.scrollWidth - 420) {
        isExtendingEdgeRef.current = true;
        onNeedMoreDates('next');
      }
    }
  };

  const handleScroll = () => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      detectVisibleMonthAndEdges();
    });
  };

  useEffect(() => {
    return () => {
      stopInertia();
      if (scrollRafRef.current !== null) cancelAnimationFrame(scrollRafRef.current);
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || !scrollRef.current) return;
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, textarea, select')) return;

    stopInertia();
    const now = performance.now();
    dragStateRef.current = {
      active: true,
      hasMoved: false,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: scrollRef.current.scrollLeft,
      scrollTop: scrollRef.current.scrollTop,
      lastX: e.clientX,
      lastY: e.clientY,
      lastTime: now,
      vx: 0,
      vy: 0,
    };
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const ds = dragStateRef.current;
      const container = scrollRef.current;
      if (!ds.active || !container) return;

      const dx = e.clientX - ds.startX;
      const dy = e.clientY - ds.startY;
      if (!ds.hasMoved && Math.hypot(dx, dy) > 4) {
        ds.hasMoved = true;
        programmaticScrollUntilRef.current = 0;
        setIsDragging(true);
      }
      if (!ds.hasMoved) return;

      e.preventDefault();
      container.scrollLeft = ds.scrollLeft - dx;
      container.scrollTop = ds.scrollTop - dy;

      const now = performance.now();
      const dt = Math.max(1, now - ds.lastTime);
      const instVx = (e.clientX - ds.lastX) / dt;
      const instVy = (e.clientY - ds.lastY) / dt;
      ds.vx = ds.vx * 0.45 + instVx * 0.55;
      ds.vy = ds.vy * 0.45 + instVy * 0.55;
      ds.lastX = e.clientX;
      ds.lastY = e.clientY;
      ds.lastTime = now;
    };

    const handleMouseUp = () => {
      const ds = dragStateRef.current;
      if (!ds.active) return;
      ds.active = false;
      setIsDragging(false);

      if (ds.hasMoved) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);

        let vx = ds.vx;
        let vy = ds.vy;
        // Only apply glide if released right after moving
        if (performance.now() - ds.lastTime < 75 && Math.hypot(vx, vy) > 0.12) {
          let prevTime = performance.now();
          const glide = (now: number) => {
            const container = scrollRef.current;
            if (!container) return;
            const dt = Math.min(32, now - prevTime);
            prevTime = now;

            container.scrollLeft -= vx * dt;
            container.scrollTop -= vy * dt;

            const friction = Math.pow(0.93, dt / 16);
            vx *= friction;
            vy *= friction;

            if (Math.hypot(vx, vy) > 0.03) {
              inertiaRafRef.current = requestAnimationFrame(glide);
            } else {
              inertiaRafRef.current = null;
            }
          };
          inertiaRafRef.current = requestAnimationFrame(glide);
        }
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', handleMouseUp);
    };
  }, []);

  const openAddModal = () => {
    setNewTaskTitle('');
    setNewTaskStarred(false);
    setIsAddModalOpen(true);
  };

  const handleConfirmAdd = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;
    onAdd(trimmed, newTaskStarred);
    setIsAddModalOpen(false);
    setNewTaskTitle('');
    setNewTaskStarred(false);
    setTimeout(() => {
      if (scrollRef.current) {
        scrollRef.current.scrollTo({
          top: scrollRef.current.scrollHeight,
          left: scrollRef.current.scrollLeft,
          behavior: 'smooth'
        });
      }
    }, 100);
  };

  return (
    <div className="relative w-full overflow-visible flex flex-col flex-1 min-h-0 bg-transparent select-none">
      {/* Add Task Popup Modal */}
      {isAddModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm animate-in fade-in duration-150"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="absolute inset-0" onClick={() => setIsAddModalOpen(false)} />
          <form
            onSubmit={handleConfirmAdd}
            className={`relative w-full max-w-sm max-h-[90dvh] overflow-y-auto custom-scrollbar rounded-2xl border p-4 sm:p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-150 ${
              isDark ? 'bg-[#131D33] border-blue-900/50 text-white' : 'bg-white border-neutral-200 text-neutral-900'
            }`}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold tracking-tight">
                Add Daily Task
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Close"
                className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  isDark ? 'text-neutral-400 hover:text-white hover:bg-white/10' : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className={`block text-xs font-bold uppercase tracking-wider mb-1.5 ${
                  isDark ? 'text-blue-200/80' : 'text-neutral-600'
                }`}>
                  {t(language, 'home.task_name') || 'Task Name'}
                </label>
                <input
                  ref={addInputRef}
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Enter task name..."
                  className={`w-full rounded-xl border px-3 py-2.5 text-sm outline-none transition-colors ${
                    isDark
                      ? 'bg-[#0B1120] border-blue-900/50 text-white placeholder:text-neutral-500 focus:border-blue-400'
                      : 'bg-neutral-50 border-neutral-300 text-neutral-900 placeholder:text-neutral-400 focus:border-blue-500'
                  }`}
                />
              </div>

              <button
                type="button"
                onClick={() => setNewTaskStarred(prev => !prev)}
                className={`w-full rounded-xl border p-3 text-left flex items-start gap-3 transition-all cursor-pointer ${
                  newTaskStarred
                    ? isDark
                      ? 'bg-amber-500/15 border-amber-400/60'
                      : 'bg-amber-50 border-amber-400'
                    : isDark
                    ? 'bg-[#0B1120]/70 border-blue-900/40 hover:border-blue-700/60'
                    : 'bg-neutral-50 border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                  newTaskStarred
                    ? 'bg-amber-400/20 text-amber-400'
                    : isDark
                    ? 'bg-[#131D33] text-neutral-500'
                    : 'bg-white border border-neutral-200 text-neutral-400'
                }`}>
                  <Star className={`w-4 h-4 ${newTaskStarred ? 'fill-amber-400 text-amber-400' : ''}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-bold ${isDark ? 'text-white' : 'text-neutral-900'}`}>
                      Star Mark
                    </span>
                    <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                      newTaskStarred
                        ? 'bg-amber-500/25 text-amber-400'
                        : isDark
                        ? 'bg-slate-800 text-slate-400'
                        : 'bg-neutral-200 text-neutral-600'
                    }`}>
                      {newTaskStarred ? 'Selected' : 'Optional'}
                    </span>
                  </div>
                  <p className={`text-[11px] leading-snug mt-1 ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
                    Must be completed every day—skipping a starred task resets both your streak and rank to 0. Cannot be edited after adding unless you delete the task.
                  </p>
                </div>
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-[#0B1120] text-neutral-300 hover:bg-blue-950/60'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                {t(language, 'profile.cancel') || 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={!newTaskTitle.trim()}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 disabled:opacity-45 disabled:cursor-not-allowed text-white shadow-md transition-all cursor-pointer"
              >
                Add Task
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Task Modal */}
      {pendingDeleteTask && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm animate-in fade-in duration-150"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="absolute inset-0" onClick={() => setPendingDeleteTask(null)} />
          <div
            className={`relative w-full max-w-sm max-h-[90dvh] overflow-y-auto custom-scrollbar rounded-2xl border p-4 sm:p-5 shadow-2xl z-10 animate-in zoom-in-95 duration-150 ${
              isDark ? 'bg-[#131D33] border-rose-500/35 text-white' : 'bg-white border-neutral-200 text-neutral-900'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                  isDark ? 'bg-rose-500/15 text-rose-400' : 'bg-rose-50 text-rose-600'
                }`}>
                  <Trash2 className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold tracking-tight">Delete Daily Task?</h3>
              </div>
              <button
                type="button"
                onClick={() => setPendingDeleteTask(null)}
                aria-label="Close"
                className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                  isDark ? 'text-neutral-400 hover:text-white hover:bg-white/10' : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className={`text-xs leading-relaxed ${isDark ? 'text-neutral-300' : 'text-neutral-600'}`}>
              Daily tasks stay stored in your cloud account unless you delete them. Deleting{' '}
              <span className="font-bold">{pendingDeleteTask.title}</span> removes it from your active list while preserving your past completion history and streaks.
            </p>
            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setPendingDeleteTask(null)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-[#0B1120] text-neutral-300 hover:bg-blue-950/60'
                    : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                }`}
              >
                {t(language, 'profile.cancel') || 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete(pendingDeleteTask.id);
                  setPendingDeleteTask(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-md transition-all cursor-pointer"
              >
                {t(language, 'delete') || 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div 
        className={`ht-header w-full py-3 px-4 flex items-center justify-between border-b transition-colors duration-300 select-none shrink-0 ${isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-neutral-50 border-neutral-200'}`}
      >
        <div className="flex items-center gap-3">
          <LayoutGrid className={`w-5 h-5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
          <h2 className={`text-base font-bold tracking-wide transition-colors ${isDark ? 'text-white' : 'text-neutral-900'}`}>{t(language, 'home.daily_tasks')}</h2>
        </div>
        <button
          data-tour="add-task-btn"
          onClick={(e) => { e.stopPropagation(); openAddModal(); }}
          onMouseDown={(e) => e.stopPropagation()}
          className="w-10 h-10 rounded-full flex items-center justify-center shadow-md transition-all z-50 shrink-0 bg-blue-500 text-white hover:bg-blue-600 cursor-pointer"
          title={t(language, 'home.add_task')}
        >
          <Plus className="w-5 h-5" strokeWidth={2.5} />
        </button>
      </div>

      <div 
        ref={scrollRef}
        onScroll={handleScroll}
        onWheel={() => {
          stopInertia();
          programmaticScrollUntilRef.current = 0;
        }}
        onTouchStart={() => {
          stopInertia();
          programmaticScrollUntilRef.current = 0;
        }}
        onMouseDown={handleMouseDown}
        onClickCapture={(e) => {
          if (suppressClickRef.current) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        className={`ht-scroll-area overflow-auto flex-1 min-h-0 custom-scrollbar will-change-scroll ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
      >
        <table className="w-full text-sm text-left border-collapse select-none mb-1">
          <thead className={`ht-thead text-xs border-b sticky top-0 z-30 transition-colors duration-300 ${isDark ? 'text-blue-200/70 border-blue-900/30 bg-[#0B1120]' : 'text-neutral-500 border-neutral-200 bg-neutral-50'}`}>
            <tr>
              <th className={`ht-sticky px-2.5 sm:px-4 py-3 font-medium min-w-[132px] max-w-[162px] sm:max-w-[230px] sticky left-0 z-40 border-r shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)] transition-colors duration-300 ${isDark ? 'bg-[#0B1120] border-blue-900/30 text-white' : 'bg-neutral-50 border-neutral-200'}`}>{t(language, 'home.task_name')}</th>
              {dates.map((date, dateIdx) => {
                const isCurrent = isToday(date);
                const dateStr = format(date, 'yyyy-MM-dd');
                const dateIsBreak = isBreakDay(dateStr, breakSettings);
                const isSundayBreak = Boolean(breakSettings?.sundayBreakEnabled && date.getDay() === 0);
                return (
                  <th 
                    key={dateStr} 
                    id={`date-col-${dateStr}`}
                    ref={(el) => { dateColRefs.current[dateIdx] = el; }}
                    onClick={() => isCurrent && scrollToToday('smooth')}
                    title={dateIsBreak ? (isSundayBreak ? 'Sunday Break (X)' : 'Monthly Break Day (X)') : undefined}
                    className={`ht-th px-1 py-3 text-center min-w-[46px] border-r last:border-0 transition-colors duration-300 ${
                      isDark ? 'bg-[#0B1120] border-blue-900/30' : 'bg-neutral-50 border-neutral-200'
                    } ${isCurrent ? 'cursor-pointer' : ''}`}
                  >
                    <div className="flex flex-col items-center gap-1">
                      <span className={`text-sm ${
                        isCurrent 
                          ? (isDark ? 'text-white font-bold' : 'text-neutral-900 font-bold') 
                          : dateIsBreak
                          ? 'text-rose-400 font-semibold'
                          : (isDark ? 'text-neutral-500 font-medium' : 'text-neutral-400 font-medium')
                      }`}>
                        {format(date, 'dd')}
                      </span>
                      <span className={`text-[10px] uppercase flex items-center gap-0.5 ${
                        isCurrent 
                          ? (isDark ? 'text-white font-bold' : 'text-neutral-900 font-bold') 
                          : dateIsBreak
                          ? 'text-rose-400 font-bold'
                          : (isDark ? 'text-neutral-500 font-medium' : 'text-neutral-400 font-medium')
                      }`}>
                        {date.toLocaleDateString(language, { weekday: 'narrow' })}
                        {dateIsBreak && <X className="w-2.5 h-2.5 text-rose-400" strokeWidth={3} />}
                      </span>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className={`divide-y transition-colors duration-300 ${isDark ? 'divide-blue-900/25' : 'divide-neutral-200'}`}>
            {orderedTasks.map(task => (
              <tr key={task.id} id={`task-${task.id}`} className={`transition-colors group ${isDark ? 'hover:bg-blue-950/20' : 'hover:bg-neutral-100'}`}>
                <td className={`ht-sticky px-2.5 sm:px-4 py-2.5 sm:py-3 min-w-[132px] max-w-[162px] sm:max-w-[230px] border-r sticky left-0 z-10 transition-colors shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)] ${isDark ? 'bg-[#0B1120] group-hover:bg-[#111A2E] border-blue-900/30' : 'bg-white group-hover:bg-neutral-100 border-neutral-200'}`}>
                  {task.isStarred && (
                    <span
                      title="Starred mandatory task (cannot be edited once added)"
                      className="absolute top-1 left-1 inline-flex items-center justify-center pointer-events-none"
                    >
                      <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                    </span>
                  )}
                  <div className="flex items-center justify-between gap-1 sm:gap-2">
                    {editingId === task.id ? (
                      <input
                        ref={editInputRef}
                        type="text"
                        value={task.title}
                        onChange={(e) => onUpdate(task.id, e.target.value)}
                        onBlur={() => setEditingId(null)}
                        onKeyDown={(e) => e.key === 'Enter' && setEditingId(null)}
                        className={`border rounded px-2 py-1 text-sm w-full outline-none focus:border-blue-400 transition-colors ${isDark ? 'bg-[#131D33] border-blue-900 text-white' : 'bg-white border-neutral-300 text-neutral-900'}`}
                      />
                    ) : (
                      <span className={`font-medium truncate flex-1 min-w-0 transition-colors ${isDark ? 'text-neutral-200' : 'text-neutral-800'}`} title={translateTerm(language, task.title)}>
                        {translateTerm(language, task.title)}
                      </span>
                    )}
                    <div className="flex items-center gap-0.5 sm:gap-1 transition-opacity shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditingId(task.id)}
                        className={`min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-neutral-500 cursor-pointer transition-colors ${isDark ? 'hover:text-blue-300 hover:bg-white/5' : 'hover:text-blue-600 hover:bg-neutral-200/70'}`}
                        title={t(language, 'profile.edit') || 'Edit'}
                        aria-label={t(language, 'profile.edit') || 'Edit'}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteTask(task)}
                        className={`min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-neutral-500 hover:text-red-400 cursor-pointer transition-colors ${isDark ? 'hover:bg-white/5' : 'hover:bg-rose-50'}`}
                        title={t(language, 'delete') || 'Delete'}
                        aria-label={t(language, 'delete') || 'Delete'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </td>
                {dates.map(date => {
                  const dateStr = format(date, 'yyyy-MM-dd');
                  const isCurrentDay = isToday(date);
                  const isCompleted = completions[task.id]?.[dateStr] || false;
                  const dateIsBreak = isBreakDay(dateStr, breakSettings);
                  const isLockedDay = !isCurrentDay || dateIsBreak;
                  return (
                    <td 
                      key={dateStr}
                      title={
                        dateIsBreak
                          ? 'Break active — cancel break in Profile Settings to tick tasks'
                          : !isCurrentDay
                          ? "Only today's tasks can be ticked"
                          : undefined
                      }
                      className={`px-1 py-2.5 sm:py-3 text-center border-r last:border-0 transition-colors duration-300 ${
                        isDark ? 'border-blue-900/25' : 'border-neutral-200'
                      } ${!isDragging && isLockedDay ? 'cursor-not-allowed' : ''}`}
                    >
                      <button
                        type="button"
                        aria-disabled={isLockedDay}
                        tabIndex={isLockedDay ? -1 : 0}
                        onClick={() => {
                          if (!isLockedDay) onToggle(task.id, dateStr);
                        }}
                        className={`w-9 h-9 sm:w-8 sm:h-8 rounded-lg sm:rounded-md flex items-center justify-center mx-auto transition-all duration-300 ${
                          isLockedDay ? 'pointer-events-none' : 'cursor-pointer'
                        } ${
                          dateIsBreak
                            ? `${isDark ? 'bg-rose-500/10 border-rose-500/40 text-rose-400' : 'bg-rose-50 border-rose-300 text-rose-500'} border`
                            : !isCurrentDay
                            ? isCompleted
                              ? `bg-[#10B981]/85 text-white shadow-[0_0_8px_rgba(16,185,129,0.3)] opacity-85`
                              : `${isDark ? 'bg-[#131D33]/45 border-blue-900/25' : 'bg-neutral-100/70 border-neutral-200'} border opacity-60`
                            : isCompleted
                            ? `bg-[#10B981] text-white shadow-[0_0_10px_rgba(16,185,129,0.5)]`
                            : `${isDark ? 'bg-[#131D33] border-blue-900/50 hover:border-blue-500' : 'bg-neutral-100 border-neutral-300 hover:border-neutral-400 hover:bg-neutral-200'} border`
                        }`}
                      >
                        {dateIsBreak ? (
                          <X className="w-4 h-4" strokeWidth={2.75} />
                        ) : isCompleted ? (
                          <Check className="w-4 h-4" strokeWidth={3} />
                        ) : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        {/* First-Time Empty State: Show how to add & use when no tasks exist */}
        {orderedTasks.length === 0 && (
          <div className="sticky left-0 w-full px-4 py-3 flex justify-center">
            <div
              onMouseDown={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-2xl border p-5 shadow-lg transition-colors ${
                isDark
                  ? 'bg-[#131D33]/90 border-blue-900/50 text-white'
                  : 'bg-white border-neutral-200 text-neutral-900'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4 text-blue-400" />
                  </div>
                  <div>
                    <h3 className={`text-sm sm:text-base font-bold ${isDark ? 'text-white' : 'text-neutral-900'}`}>
                      Start Your First Daily Task
                    </h3>
                    <p className={`text-xs ${isDark ? 'text-neutral-400' : 'text-neutral-500'}`}>
                      Quick guide on how to add & use TaskMaster
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-2">
                <div className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 ${isDark ? 'bg-[#0B1120]/70 border-blue-900/40' : 'bg-neutral-50 border-neutral-200'}`}>
                  <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">1</span>
                  <div className="text-xs leading-relaxed">
                    <span className="font-semibold">Tap + (top right) or below:</span>{' '}
                    <span className={isDark ? 'text-neutral-400' : 'text-neutral-600'}>
                      Enter a task name and optionally mark <Star className="w-3 h-3 text-amber-400 fill-amber-400 inline -mt-0.5" /> Star for must-do habits.
                    </span>
                  </div>
                </div>

                <div className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 ${isDark ? 'bg-[#0B1120]/70 border-blue-900/40' : 'bg-neutral-50 border-neutral-200'}`}>
                  <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">2</span>
                  <div className="text-xs leading-relaxed">
                    <span className="font-semibold">Tick Today’s column:</span>{' '}
                    <span className={isDark ? 'text-neutral-400' : 'text-neutral-600'}>
                      Only today’s box can be checked. Slide left or right to view other dates & months.
                    </span>
                  </div>
                </div>

                <div className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 ${isDark ? 'bg-[#0B1120]/70 border-blue-900/40' : 'bg-neutral-50 border-neutral-200'}`}>
                  <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">3</span>
                  <div className="text-xs leading-relaxed">
                    <span className="font-semibold">Analytics, Reminders, Workout & Ranks:</span>{' '}
                    <span className={isDark ? 'text-neutral-400' : 'text-neutral-600'}>
                      Use the bottom tabs and top Analytics icon to track progress & unlock ranks.
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-4">
                <button
                  type="button"
                  onClick={openAddModal}
                  className="flex-1 min-w-[150px] py-2.5 px-4 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white shadow-md flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" strokeWidth={2.5} />
                  Add Your First Task
                </button>
                {onOpenGuide && (
                  <button
                    type="button"
                    onClick={onOpenGuide}
                    className={`py-2.5 px-3.5 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                      isDark
                        ? 'bg-[#0B1120] border-blue-900/50 text-blue-300 hover:bg-blue-950/60'
                        : 'bg-neutral-100 border-neutral-200 text-neutral-700 hover:bg-neutral-200'
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    How to Use
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Developed by RK at the end of task list, moves down as new tasks are added, centered in home page */}
        <div className="sticky left-0 w-full flex items-center justify-center py-2 select-none pointer-events-none">
          <p className="text-xs text-slate-500 tracking-wide transition-colors">
            {t(language, 'app.developed_by') || 'Developed by RK'}
          </p>
        </div>
      </div>
    </div>
  );
}
