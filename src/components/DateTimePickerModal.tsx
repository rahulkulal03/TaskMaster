import { translateTerm } from '../translations';
import React, { useState, useEffect } from 'react';
import {
  format,
  addMonths,
  subMonths,
  addMinutes,
  startOfMonth,
  endOfMonth,
  startOfDay,
  isBefore,
  eachDayOfInterval,
  isSameDay,
  isToday,
  startOfWeek,
  endOfWeek,
} from 'date-fns';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { formatTime12Hour } from '../services/localSync';

interface DateTimePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (dateTime: string) => void;
  initialDateTime: string;
  isDark: boolean;
  language: string;
}

function parseLocalDateOnly(dateStr: string): Date | null {
  const parts = dateStr.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  const parsed = new Date(y, m - 1, d);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function DateTimePickerModal({
  isOpen,
  onClose,
  onConfirm,
  initialDateTime,
  isDark,
  language,
}: DateTimePickerModalProps) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedTime, setSelectedTime] = useState('12:00');
  const [noTime, setNoTime] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setValidationError(null);
    const now = new Date();
    const todayStart = startOfDay(now);
    const defaultFutureTime = format(addMinutes(now, 1), 'HH:mm');

    if (initialDateTime) {
      const [d, t] = initialDateTime.split('T');
      const parsedDate = d ? parseLocalDateOnly(d) : null;
      const hasExplicitTime = Boolean(t && t.trim());
      setNoTime(Boolean(d && !hasExplicitTime));
      if (parsedDate && !isBefore(startOfDay(parsedDate), todayStart)) {
        setSelectedDate(parsedDate);
        setCurrentMonth(parsedDate);
        const rawTime = hasExplicitTime ? t : defaultFutureTime;
        const currentHHmm = format(now, 'HH:mm');
        if (hasExplicitTime && isToday(parsedDate) && rawTime < currentHHmm) {
          setSelectedTime(defaultFutureTime);
        } else {
          setSelectedTime(rawTime);
        }
      } else {
        setSelectedDate(now);
        setCurrentMonth(now);
        setSelectedTime(defaultFutureTime);
      }
    } else {
      setNoTime(false);
      setSelectedDate(now);
      setSelectedTime(defaultFutureTime);
      setCurrentMonth(now);
    }
  }, [isOpen, initialDateTime]);

  if (!isOpen) return null;

  const now = new Date();
  const todayStart = startOfDay(now);
  const currentHHmm = format(now, 'HH:mm');
  const isTodaySelected = Boolean(selectedDate && isToday(selectedDate));
  const isPastDaySelected = Boolean(
    selectedDate && isBefore(startOfDay(selectedDate), todayStart)
  );
  const isPastTimeSelected = Boolean(
    isTodaySelected && !noTime && selectedTime && selectedTime < currentHHmm
  );
  const hasPastSelection = isPastDaySelected || isPastTimeSelected;

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const startDate = startOfWeek(monthStart, { weekStartsOn: 0 });
  const endDate = endOfWeek(monthEnd, { weekStartsOn: 0 });

  const days = eachDayOfInterval({ start: startDate, end: endDate });
  const canGoPrevMonth = !isBefore(
    startOfMonth(subMonths(currentMonth, 1)),
    startOfMonth(todayStart)
  );

  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const prevMonth = () => {
    if (!canGoPrevMonth) return;
    setCurrentMonth(subMonths(currentMonth, 1));
  };

  const handleSelectDay = (day: Date) => {
    if (isBefore(startOfDay(day), todayStart)) return;
    setValidationError(null);
    setSelectedDate(day);
    if (isToday(day) && !noTime) {
      const freshNow = new Date();
      const freshMin = format(freshNow, 'HH:mm');
      if (!selectedTime || selectedTime < freshMin) {
        setSelectedTime(format(addMinutes(freshNow, 1), 'HH:mm'));
      }
    }
  };

  const handleTimeChange = (nextTime: string) => {
    setNoTime(false);
    setSelectedTime(nextTime);
    const freshMin = format(new Date(), 'HH:mm');
    if (isTodaySelected && nextTime && nextTime < freshMin) {
      setValidationError('Cannot select a past time. Choose current or future time.');
    } else {
      setValidationError(null);
    }
  };

  const handleToggleNoTime = () => {
    const nextNoTime = !noTime;
    setNoTime(nextNoTime);
    setValidationError(null);
    if (!nextNoTime && isTodaySelected) {
      const freshNow = new Date();
      const freshMin = format(freshNow, 'HH:mm');
      if (!selectedTime || selectedTime < freshMin) {
        setSelectedTime(format(addMinutes(freshNow, 1), 'HH:mm'));
      }
    }
  };

  const handleConfirm = () => {
    if (!selectedDate) {
      onClose();
      return;
    }

    const freshNow = new Date();
    const freshTodayStart = startOfDay(freshNow);
    const freshMinTime = format(freshNow, 'HH:mm');

    if (isBefore(startOfDay(selectedDate), freshTodayStart)) {
      setValidationError('Cannot select a previous date. Please choose today or a future date.');
      return;
    }

    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    if (noTime) {
      onConfirm(dateStr);
      return;
    }

    const chosenTime = selectedTime || format(addMinutes(freshNow, 1), 'HH:mm');
    if (isToday(selectedDate) && chosenTime < freshMinTime) {
      setValidationError('Cannot select a past time. Please choose current or future time.');
      return;
    }

    onConfirm(`${dateStr}T${chosenTime}`);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={onClose} />
      <div
        className={`relative w-full max-w-[350px] sm:max-w-[360px] max-h-[90dvh] overflow-y-auto custom-scrollbar rounded-2xl p-5 sm:p-6 shadow-2xl border transition-all z-10 ${
          isDark
            ? 'bg-[#131D33] border-slate-700/80 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-center justify-between mb-4">
          <h3
            className={`text-base sm:text-lg font-semibold tracking-wide ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}
          >
            {translateTerm(language, 'Select Date & Time')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:text-white'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <X className="w-5 h-5 stroke-[2]" />
          </button>
        </div>

        <div>
          {/* Calendar Header */}
          <div className="flex items-center justify-between mb-3 px-1">
            <button
              type="button"
              onClick={prevMonth}
              disabled={!canGoPrevMonth}
              aria-label="Previous Month"
              className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition-colors ${
                !canGoPrevMonth
                  ? 'opacity-30 cursor-not-allowed'
                  : isDark
                  ? 'text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer'
              }`}
            >
              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <span
              className={`text-xs sm:text-sm font-bold uppercase tracking-wider truncate px-1 ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}
            >
              {currentMonth.toLocaleDateString(language, { month: 'long', year: 'numeric' })}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next Month"
              className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-white/10'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <ChevronRight className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>

          {/* Weekday Row */}
          <div
            className={`grid grid-cols-7 gap-1 mb-2 text-center text-xs font-bold ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {days.slice(0, 7).map((d, i) => (
              <div key={i} className="py-0.5 uppercase">
                {d.toLocaleDateString(language, { weekday: 'narrow' })}
              </div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1 mb-4 text-center text-xs sm:text-sm">
            {days.map((day, i) => {
              const isSelected = selectedDate && isSameDay(day, selectedDate);
              const isCurrentMonth = day.getMonth() === currentMonth.getMonth();
              const isTodayDate = isToday(day);
              const isPastDay = isBefore(startOfDay(day), todayStart);

              return (
                <button
                  key={i}
                  type="button"
                  disabled={isPastDay}
                  onClick={() => handleSelectDay(day)}
                  className={`
                    w-8 h-8 sm:w-9 sm:h-9 mx-auto flex items-center justify-center rounded-xl text-xs sm:text-sm transition-all
                    ${isPastDay ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}
                    ${!isCurrentMonth && !isPastDay ? (isDark ? 'text-slate-600' : 'text-slate-300') : ''}
                    ${isSelected && !isPastDay ? 'bg-[#2563EB] text-white font-bold shadow-md shadow-blue-500/40' : ''}
                    ${!isSelected && isTodayDate ? (isDark ? 'border border-blue-400 text-white font-semibold' : 'border border-blue-500 text-blue-600 font-semibold') : ''}
                    ${!isSelected && !isTodayDate && isCurrentMonth && !isPastDay ? (isDark ? 'text-slate-200 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100') : ''}
                  `}
                >
                  {format(day, 'd')}
                </button>
              );
            })}
          </div>

          {/* Time Picker */}
          <div className="mb-4">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                className={`block text-[11px] font-bold uppercase tracking-wider ${
                  isDark ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {translateTerm(language, 'Time') || 'Time'}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleNoTime}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${
                    noTime
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : isDark
                      ? 'bg-[#0B1120] border-slate-700 text-slate-300 hover:border-slate-500'
                      : 'bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  No time
                </button>
                <span
                  className={`text-xs font-mono font-semibold ${
                    noTime
                      ? isDark
                        ? 'text-slate-500'
                        : 'text-slate-400'
                      : isDark
                      ? 'text-blue-400'
                      : 'text-blue-600'
                  }`}
                >
                  {noTime ? 'Anytime' : formatTime12Hour(selectedTime)}
                </span>
              </div>
            </div>
            <input
              type="time"
              min={isTodaySelected ? currentHHmm : undefined}
              value={selectedTime}
              disabled={noTime}
              onChange={(e) => handleTimeChange(e.target.value)}
              className={`w-full px-3 py-2.5 rounded-xl text-sm font-mono font-bold border outline-none focus:border-blue-500 transition-colors ${
                noTime ? 'opacity-45 cursor-not-allowed' : ''
              } ${
                isDark
                  ? 'bg-[#0B1120] border-slate-700/80 text-white [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:brightness-0 [&::-webkit-calendar-picker-indicator]:invert [&::-webkit-calendar-picker-indicator]:opacity-100 [&::-webkit-calendar-picker-indicator]:cursor-pointer'
                  : 'bg-slate-50 border-slate-300 text-slate-900 [color-scheme:light] [&::-webkit-calendar-picker-indicator]:cursor-pointer'
              }`}
            />
            {(validationError || hasPastSelection) && (
              <p className="mt-1.5 text-[11px] font-medium text-rose-400">
                {validationError || 'Cannot set a previous date or time.'}
              </p>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-2 space-y-2">
          <button
            type="button"
            onClick={() => onConfirm('')}
            className={`w-full py-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              isDark
                ? 'bg-[#0B1120] border-slate-700/80 text-blue-300 hover:bg-[#1A2846] hover:border-blue-500/50'
                : 'bg-blue-50/70 border-blue-200 text-blue-700 hover:bg-blue-100'
            }`}
          >
            No Date &amp; Time (Always in All Reminders)
          </button>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className={`flex-1 py-3 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                isDark
                  ? 'bg-[#1E293B] text-slate-300 hover:bg-slate-700'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {translateTerm(language, 'Cancel')}
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!selectedDate || hasPastSelection}
              className="flex-1 py-3 rounded-xl text-xs font-bold bg-[#284A8A] hover:bg-[#3158A3] text-white transition-colors shadow-md shadow-blue-950/40 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {translateTerm(language, 'Confirm')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
