import React from 'react';
import { BarChart2, Target, Trophy } from 'lucide-react';
import { AchievementRecord, DashboardSection } from '../types';
import { t } from '../translations';
import { ActivityDashboardMetrics } from '../utils/activityAnalytics';
import { GoalUserMeta } from '../utils/firestoreGoals';
import { RankTier } from '../utils/ranking';
import { Goals } from './Goals';
import { ActivityDashboard } from './ActivityDashboard';
import { Achievements } from './Achievements';

interface DashboardHubProps {
  uid: string;
  userMeta?: GoalUserMeta;
  activeSection: DashboardSection;
  onChangeSection: (section: DashboardSection) => void;
  metrics: ActivityDashboardMetrics;
  achievementRecords: Record<string, AchievementRecord>;
  achievementsLoading: boolean;
  isDark: boolean;
  language: string;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
  onCelebrateTier: (tier: RankTier, unlockedDate?: string) => void;
}

export function DashboardHub({
  uid,
  userMeta,
  activeSection,
  onChangeSection,
  metrics,
  achievementRecords,
  achievementsLoading,
  isDark,
  language,
  onToast,
  onCelebrateTier,
}: DashboardHubProps) {
  const sections: {
    id: DashboardSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'goals', label: t(language, 'dashboard.goals'), icon: Target },
    { id: 'activity', label: t(language, 'dashboard.activity'), icon: BarChart2 },
    { id: 'achievements', label: t(language, 'dashboard.achievements'), icon: Trophy },
  ];

  return (
    <div
      className={`w-full max-w-5xl mx-auto flex-1 min-h-0 overflow-y-auto custom-scrollbar px-3 sm:px-6 pt-2 pb-6 ${
        isDark ? 'text-white' : 'text-neutral-900'
      }`}
    >
      {/* Header & Section Switcher */}
      <div className="mb-4 space-y-3">
        <div
          className={`grid grid-cols-3 gap-1.5 p-1 rounded-2xl border ${
            isDark
              ? 'bg-[#131D33] border-blue-900/30'
              : 'bg-neutral-100 border-neutral-200'
          }`}
        >
          {sections.map((sec) => {
            const IconComp = sec.icon;
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => onChangeSection(sec.id)}
                className={`flex items-center justify-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white shadow-md'
                    : isDark
                    ? 'text-slate-300 hover:text-white hover:bg-white/5'
                    : 'text-neutral-600 hover:text-neutral-900 hover:bg-white/70'
                }`}
              >
                <IconComp className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span className="truncate">{sec.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Section */}
      {activeSection === 'goals' && (
        <Goals
          uid={uid}
          userMeta={userMeta}
          isDark={isDark}
          language={language}
          onToast={onToast}
        />
      )}

      {activeSection === 'activity' && (
        <ActivityDashboard
          uid={uid}
          metrics={metrics}
          isDark={isDark}
          language={language}
        />
      )}

      {activeSection === 'achievements' && (
        <Achievements
          metrics={metrics}
          records={achievementRecords}
          isLoading={achievementsLoading}
          isDark={isDark}
          language={language}
          onCelebrateTier={onCelebrateTier}
        />
      )}
    </div>
  );
}
