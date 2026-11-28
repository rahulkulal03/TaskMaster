import React, { useState, useMemo } from 'react';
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
  Layers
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

interface RemindersProps {
  reminders?: Reminder[];
  onAdd?: (text: string, date: string, time: string) => void;
  onToggle?: (id: string) => void;
  onDelete?: (id: string) => void;
  onUpdate?: (id: string, text: string, date: string, time: string) => void;
  isDark: boolean;
  language: string;
  tasks?: Task[];
}

export function Reminders({
  reminders = [],
  onAdd,
  onToggle,
  onDelete,
  onUpdate,
  isDark,
  language
}: RemindersProps) {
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

  // Displayed reminders: all reminders one by one by default, sorted chronologically
  const displayedReminders = useMemo(() => {
    const list = filterMode === 'selected' ? dateReminders : reminders;
    return [...list].sort((a, b) => {
      // Incomplete tasks first, completed tasks at the bottom
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      const dateA = a.date ? `${a.date}T${a.time || '00:00'}` : '';
      const dateB = b.date ? `${b.date}T${b.time || '00:00'}` : '';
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
    setShowModal(true);
  };

  const handleOpenEdit = (reminder: Reminder) => {
    setEditingReminder(reminder);
    setTaskName(reminder.text || reminder.taskName || '');
    setReminderDate(reminder.date || '');
    setReminderTime(reminder.time || '');
    setShowModal(true);
  };

  const handleDateTimeConfirmed = (dateTimeStr: string) => {
    if (dateTimeStr) {
      const [d, t] = dateTimeStr.split('T');
      const finalDate = d;
      const finalTime = t || '12:00';
      if (d) setReminderDate(d);
      if (t) setReminderTime(t);

      // If task name is already entered, pressing Confirm in the Date & Time picker directly adds the reminder!
      // "first we enter the task name and after set date and time press the confirm icon add the new remainder dont show again '+ add remainder '"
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
        return;
      }
    }
    setShowPickerModal(false);
  };

  const handleSaveReminder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskName.trim()) return;

    // If date has not been set yet, prompt the user to pick date & time
    if (!reminderDate) {
      setShowPickerModal(true);
      return;
    }

    const finalDate = reminderDate;
    const finalTime = reminderTime || '12:00';

    if (editingReminder && onUpdate) {
      onUpdate(editingReminder.id, taskName.trim(), finalDate, finalTime);
    } else if (onAdd) {
      onAdd(taskName.trim(), finalDate, finalTime);
      // Switch selected date to the newly added reminder date and keep all reminders visible
      try {
        const addedDate = new Date(finalDate + 'T00:00:00');
        if (!isNaN(addedDate.getTime())) {
          setSelectedDate(addedDate);
          setCurrentMonth(addedDate);
        }
      } catch (err) {
        // Fallback
      }
      setFilterMode('all');
    }

    setShowModal(false);
    setEditingReminder(null);
    setTaskName('');
    setReminderDate('');
    setReminderTime('');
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
      return reminderTime ? `${datePart} · ${reminderTime}` : datePart;
    } catch {
      return '';
    }
  }, [reminderDate, reminderTime]);

  return (
    <div className={`relative w-full max-w-md sm:max-w-xl mx-auto flex-1 flex flex-col min-h-0 px-3 sm:px-4 py-2 select-none overflow-y-auto custom-scrollbar ${
      isDark ? 'text-white' : 'text-slate-800'
    }`}>

      {/* Calendar Card (Matches Screenshot 1) */}
      <div className={`rounded-2xl sm:rounded-3xl border p-4 sm:p-5 shadow-xl shrink-0 transition-colors ${
        isDark 
          ? 'bg-[#131D33] border-slate-800/80 text-white' 
          : 'bg-white border-slate-200 text-slate-900 shadow-sm'
      }`}>
        {/* Calendar Header Row */}
        <div className="flex items-center justify-between">
          {/* Month Pill Navigation: < MONTH YEAR > (Home page icon style) */}
          <div className={`flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-full shrink-0 ${
            isDark ? 'bg-[#131D33] border border-blue-900/40 text-white' : 'bg-neutral-200 text-neutral-900'
          }`}>
            <button
              type="button"
              onClick={handlePrevMonth}
              className={`p-1 rounded-full transition-colors cursor-pointer ${
                isDark ? 'hover:bg-blue-900/40' : 'hover:bg-neutral-300'
              }`}
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleGoToday}
              className="text-[10px] sm:text-xs font-bold px-2 sm:px-4 uppercase tracking-wider whitespace-nowrap cursor-pointer hover:text-blue-400 transition-colors"
              title="Current Month"
            >
              {currentMonth.toLocaleDateString(language, { month: 'long', year: 'numeric' })}
            </button>
            <button
              type="button"
              onClick={handleNextMonth}
              className={`p-1 rounded-full transition-colors cursor-pointer ${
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
            className={`px-3 py-1.5 sm:px-4 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold uppercase tracking-wider transition-colors shrink-0 cursor-pointer ${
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

      {/* Reminders List - displays all reminders one by one */}
      <div className="flex-1 flex flex-col min-h-0 pb-20">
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
          <div className="space-y-2.5 pr-1">
            {displayedReminders.map(reminder => {
              const isCompleted = reminder.completed;
              const title = reminder.text || reminder.taskName || 'Untitled Reminder';

              return (
                <div
                  key={reminder.id}
                  className={`p-3.5 sm:p-4 rounded-xl border flex items-center justify-between gap-3 transition-all ${
                    isDark 
                      ? isCompleted 
                        ? 'bg-[#0E1524]/60 border-slate-800 opacity-60' 
                        : 'bg-[#131D33] border-slate-700/60 hover:border-slate-600'
                      : isCompleted 
                        ? 'bg-slate-100 border-slate-200 opacity-60' 
                        : 'bg-white border-slate-200 shadow-sm'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {/* Checkbox toggle */}
                    <button
                      type="button"
                      onClick={() => onToggle && onToggle(reminder.id)}
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                        isCompleted
                          ? 'bg-emerald-500 text-white'
                          : isDark
                          ? 'border border-slate-600 bg-slate-800/80 hover:border-blue-400'
                          : 'border border-slate-300 bg-slate-100 hover:border-blue-500'
                      }`}
                    >
                      {isCompleted && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </button>

                    {/* Title, Date and Time */}
                    <div className="min-w-0 flex-1">
                      <h4 className={`text-sm font-semibold truncate ${
                        isCompleted 
                          ? 'line-through text-slate-500' 
                          : isDark ? 'text-white' : 'text-slate-900'
                      }`}>
                        {title}
                      </h4>
                      <div className={`flex items-center gap-2 mt-1 text-xs flex-wrap ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                        <div className="flex items-center gap-1 font-mono font-medium">
                          <Clock className={`w-3 h-3 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                          <span>{reminder.time || '--:--'}</span>
                        </div>
                        {reminder.date && (
                          <div className={`flex items-center gap-1 font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            <span>•</span>
                            <Calendar className="w-3 h-3 shrink-0" />
                            <span>{formatBadgeDate(reminder.date)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions: Edit & Delete */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(reminder)}
                      className={`p-1.5 rounded-lg text-slate-400 transition-colors cursor-pointer ${isDark ? 'hover:text-white' : 'hover:text-slate-900'}`}
                      title="Edit"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete && onDelete(reminder.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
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
        dragMomentum={false}
        className="fixed z-40 touch-none"
        style={{ right: '20px', bottom: '80px' }}
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
      >
        <button
          type="button"
          data-tour="add-reminder-btn"
          onClick={handleOpenNewReminder}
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
          <div className={`relative w-full max-w-[340px] sm:max-w-[350px] rounded-2xl border p-5 sm:p-6 shadow-2xl z-10 animate-in zoom-in-95 duration-200 ${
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
                className={`p-1 rounded-lg transition-colors cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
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
                  className={`w-full border focus-within:border-blue-500 rounded-xl px-4 py-3.5 text-[15px] flex items-center justify-between transition-colors cursor-pointer select-none ${
                    isDark ? 'bg-[#0B1120] border-slate-700/60 hover:border-slate-500 text-white' : 'bg-slate-50 border-slate-300 hover:border-slate-400 text-slate-900'
                  }`}
                >
                  <span className={displayDateTime ? (isDark ? 'text-slate-100 font-medium' : 'text-slate-900 font-medium') : 'text-slate-400'}>
                    {displayDateTime || translateTerm(language, 'Select Date & Time')}
                  </span>
                  <Calendar className={`w-5 h-5 shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
                </div>
              </div>

              {/* Add Reminder Primary Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full py-3.5 rounded-xl bg-[#284A8A] hover:bg-[#3158A3] active:scale-[0.99] text-white font-medium text-[15px] flex items-center justify-center gap-2 transition-all shadow-md shadow-blue-950/40 cursor-pointer"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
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
        initialDateTime={reminderDate ? `${reminderDate}T${reminderTime || '12:00'}` : ''}
        isDark={isDark}
        language={language}
      />
    </div>
  );
}
