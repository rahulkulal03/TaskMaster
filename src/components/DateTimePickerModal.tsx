import { translateTerm } from '../translations';
import React, { useState, useEffect } from 'react';
import { format, addMonths, subMonths, startOfMonth, endOfMonth, eachDayOfInterval, isSameDay, isToday, startOfWeek, endOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';

interface DateTimePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (dateTime: string) => void;
  initialDateTime: string;
  isDark: boolean;
  language: string;
}

export function DateTimePickerModal({ isOpen, onClose, onConfirm, initialDateTime, isDark, language }: DateTimePickerModalProps) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedTime, setSelectedTime] = useState('12:00');

  useEffect(() => {
    if (isOpen) {
      if (initialDateTime) {
        const [d, t] = initialDateTime.split('T');
        const date = new Date(d);
        if (!isNaN(date.getTime())) {
          setSelectedDate(date);
          setCurrentMonth(date);
        }
        setSelectedTime(t || '12:00');
      } else {
        const now = new Date();
        setSelectedDate(now);
        setSelectedTime(format(now, 'HH:mm'));
        setCurrentMonth(now);
      }
    }
  }, [isOpen, initialDateTime]);

  if (!isOpen) return null;

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const startDate = startOfWeek(monthStart, { weekStartsOn: 0 });
  const endDate = endOfWeek(monthEnd, { weekStartsOn: 0 });

  const days = eachDayOfInterval({ start: startDate, end: endDate });
  const dayNames = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

  const nextMonth = () => setCurrentMonth(addMonths(currentMonth, 1));
  const prevMonth = () => setCurrentMonth(subMonths(currentMonth, 1));

  const handleConfirm = () => {
    if (selectedDate && selectedTime) {
      const dateStr = format(selectedDate, 'yyyy-MM-dd');
      onConfirm(`${dateStr}T${selectedTime}`);
    } else if (selectedDate) {
      const dateStr = format(selectedDate, 'yyyy-MM-dd');
      onConfirm(`${dateStr}T12:00`);
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200">
      <div className="absolute inset-0" onClick={onClose} />
      <div className={`relative w-full max-w-[340px] sm:max-w-[360px] rounded-2xl p-5 sm:p-6 shadow-2xl border transition-all z-10 ${
        isDark ? 'bg-[#131D33] border-slate-700/80 text-white' : 'bg-white border-slate-200 text-slate-900'
      }`}>
        <div className="flex items-center justify-between mb-4">
          <h3 className={`text-base sm:text-lg font-semibold tracking-wide ${isDark ? 'text-white' : 'text-slate-900'}`}>
            {translateTerm(language, 'Select Date & Time')}
          </h3>
          <button 
            type="button"
            onClick={onClose} 
            className={`p-1 rounded-lg transition-colors ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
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
              className={`p-1 rounded-lg transition-colors ${isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'}`}
            >
              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            </button>
            <span className={`text-xs sm:text-sm font-bold uppercase tracking-wider ${isDark ? 'text-white' : 'text-slate-900'}`}>
              {currentMonth.toLocaleDateString(language, { month: 'long', year: 'numeric' })}
            </span>
            <button 
              type="button"
              onClick={nextMonth} 
              className={`p-1 rounded-lg transition-colors ${isDark ? 'text-slate-400 hover:text-white hover:bg-white/10' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'}`}
            >
              <ChevronRight className="w-4 h-4 stroke-[2.5]" />
            </button>
          </div>

          {/* Weekday Row */}
          <div className={`grid grid-cols-7 gap-1 mb-2 text-center text-xs font-bold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {days.slice(0, 7).map((d, i) => (
              <div key={i} className="py-0.5 uppercase">{d.toLocaleDateString(language, { weekday: 'narrow' })}</div>
            ))}
          </div>

          {/* Calendar Grid */}
          <div className="grid grid-cols-7 gap-1 mb-4 text-center text-xs sm:text-sm">
            {days.map((day, i) => {
              const isSelected = selectedDate && isSameDay(day, selectedDate);
              const isCurrentMonth = day.getMonth() === currentMonth.getMonth();
              const isTodayDate = isToday(day);

              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setSelectedDate(day)}
                  className={`
                    w-8 h-8 sm:w-9 sm:h-9 mx-auto flex items-center justify-center rounded-xl text-xs sm:text-sm transition-all
                    ${!isCurrentMonth ? (isDark ? 'text-slate-600' : 'text-slate-300') : ''}
                    ${isSelected ? 'bg-[#2563EB] text-white font-bold shadow-md shadow-blue-500/40' : ''}
                    ${!isSelected && isTodayDate ? (isDark ? 'border border-blue-400 text-white font-semibold' : 'border border-blue-500 text-blue-600 font-semibold') : ''}
                    ${!isSelected && !isTodayDate && isCurrentMonth ? (isDark ? 'text-slate-200 hover:bg-white/10' : 'text-slate-700 hover:bg-slate-100') : ''}
                  `}
                >
                  {format(day, 'd')}
                </button>
              );
            })}
          </div>

          {/* Time Picker */}
          <div className="mb-4">
            <label className={`block text-[11px] font-bold uppercase tracking-wider mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
              {translateTerm(language, 'Time') || 'Time'}
            </label>
            <input
              type="time"
              value={selectedTime}
              onChange={(e) => setSelectedTime(e.target.value)}
              className={`w-full px-3 py-2.5 rounded-xl text-sm font-mono font-bold border outline-none focus:border-blue-500 transition-colors ${
                isDark ? 'bg-[#0B1120] border-slate-700/80 text-white' : 'bg-slate-50 border-slate-300 text-slate-900'
              }`}
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="pt-2 flex gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className={`flex-1 py-3 rounded-xl text-xs font-semibold transition-colors ${
              isDark ? 'bg-[#1E293B] text-slate-300 hover:bg-slate-700' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {translateTerm(language, 'Cancel')}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!selectedDate}
            className="flex-1 py-3 rounded-xl text-xs font-bold bg-[#284A8A] hover:bg-[#3158A3] text-white transition-colors shadow-md shadow-blue-950/40 disabled:opacity-50"
          >
            {translateTerm(language, 'Confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
