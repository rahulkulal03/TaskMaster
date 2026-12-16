import React, { useMemo } from 'react';
import {
  Award,
  CheckCircle2,
  Dumbbell,
  Flame,
  Lock,
  Sparkles,
  Star,
  Trophy,
  Zap,
} from 'lucide-react';
import { AchievementRecord, MilestoneDefinition } from '../types';
import { t } from '../translations';
import { ActivityDashboardMetrics } from '../utils/activityAnalytics';
import {
  evaluateMilestoneProgress,
  MILESTONE_DEFINITIONS,
  milestoneToRankTier,
} from '../utils/localAchievements';
import { RANK_TIERS, RankTier } from '../utils/ranking';
import { AnimatedBadge } from './AnimatedBadge';

interface AchievementsProps {
  metrics: ActivityDashboardMetrics;
  records: Record<string, AchievementRecord>;
  isLoading: boolean;
  isDark: boolean;
  language: string;
  onCelebrateTier: (tier: RankTier, unlockedDate?: string) => void;
}

function getMilestoneIcon(icon: MilestoneDefinition['icon']) {
  switch (icon) {
    case 'check':
      return CheckCircle2;
    case 'flame':
      return Flame;
    case 'zap':
      return Zap;
    case 'award':
      return Award;
    case 'dumbbell':
      return Dumbbell;
    case 'trophy':
      return Trophy;
    case 'star':
      return Star;
    case 'sparkles':
    default:
      return Sparkles;
  }
}

export function Achievements({
  metrics,
  records,
  isLoading,
  isDark,
  language,
  onCelebrateTier,
}: AchievementsProps) {
  const { ranking } = metrics;
  const milestoneProgress = useMemo(() => evaluateMilestoneProgress(metrics), [metrics]);

  const cardSurface = isDark
    ? 'bg-[#131D33] border-blue-900/30 shadow-lg'
    : 'bg-white border-neutral-200 shadow-sm';
  const insetSurface = isDark
    ? 'bg-[#0B1120] border-blue-900/30'
    : 'bg-neutral-50 border-neutral-200';

  const displayTier = ranking.currentRank || RANK_TIERS[0];
  const isRankActive = Boolean(ranking.currentRank);

  const unlockedMilestonesCount = MILESTONE_DEFINITIONS.filter(
    (def) => milestoneProgress[def.id]?.unlocked || records[def.id]?.unlocked
  ).length;

  return (
    <div className="space-y-4">
      {/* Current Rank & Next Rank Progress Banner */}
      <div className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (isRankActive) {
                  onCelebrateTier(
                    displayTier,
                    ranking.unlockedBadges[displayTier.id]
                  );
                }
              }}
              className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border flex items-center justify-center shrink-0 transition-transform hover:scale-105 cursor-pointer ${
                isDark ? 'bg-[#0B1120] border-blue-500/30' : 'bg-neutral-50 border-neutral-200'
              }`}
              style={isRankActive ? { boxShadow: `0 0 22px ${displayTier.glowRgba}` } : undefined}
              title={isRankActive ? t(language, 'achievements.replay_badge') : undefined}
            >
              <AnimatedBadge
                tier={displayTier}
                variant="card"
                active={isRankActive}
                grayscale={!isRankActive}
              />
            </button>

            <div className="min-w-0">
              <div
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  isDark ? 'text-blue-400' : 'text-blue-600'
                }`}
              >
                {t(language, 'achievements.current_rank')}
              </div>
              <h2
                className={`text-xl sm:text-2xl font-extrabold tracking-tight truncate ${
                  isDark ? 'text-white' : 'text-neutral-900'
                }`}
              >
                {ranking.currentRank
                  ? `${ranking.currentRank.emoji} ${t(language, ranking.currentRank.name)}`
                  : t(language, 'achievements.no_rank')}
              </h2>
              <p className={`text-xs mt-0.5 tabular-nums ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
                {t(language, 'achievements.total_points')}:{' '}
                <span className={`font-bold ${isDark ? 'text-white' : 'text-neutral-900'}`}>
                  {ranking.rankPoints} {t(language, 'activity.pts_unit')}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className={`rounded-xl border px-3.5 py-2 text-center ${insetSurface}`}>
              <div className={`text-[10px] font-bold uppercase ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
                Ranks
              </div>
              <div className={`text-base font-extrabold tabular-nums ${isDark ? 'text-white' : 'text-neutral-900'}`}>
                {ranking.unlockedBadgeCount}/10
              </div>
            </div>
            <div className={`rounded-xl border px-3.5 py-2 text-center ${insetSurface}`}>
              <div className={`text-[10px] font-bold uppercase ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
                Milestones
              </div>
              <div className={`text-base font-extrabold tabular-nums ${isDark ? 'text-white' : 'text-neutral-900'}`}>
                {unlockedMilestonesCount}/{MILESTONE_DEFINITIONS.length}
              </div>
            </div>
          </div>
        </div>

        {/* Next Rank Progress Bar */}
        <div className={`mt-4 rounded-xl border p-3 ${insetSurface}`}>
          <div className="flex items-center justify-between text-xs font-bold mb-1.5">
            <span className={isDark ? 'text-slate-200' : 'text-neutral-800'}>
              {ranking.isElite || !ranking.nextRank
                ? t(language, 'achievements.elite_achieved')
                : `${t(language, 'achievements.next_rank_progress')} (${ranking.nextRank.name})`}
            </span>
            <span className={`tabular-nums ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
              {ranking.isElite || !ranking.nextRank
                ? `${ranking.rankPoints} ${t(language, 'activity.pts_unit')}`
                : `${ranking.rankPoints} / ${ranking.targetDays} (${ranking.progressPercent}%)`}
            </span>
          </div>
          <div className={`w-full h-2.5 rounded-full overflow-hidden ${isDark ? 'bg-[#18233C]' : 'bg-neutral-200'}`}>
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-700 to-blue-400 transition-all duration-500"
              style={{ width: `${ranking.progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* All 10 TaskMaster Rank Badges */}
      <div className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2">
            <Award className={`w-4 h-4 ${isDark ? 'text-blue-400' : 'text-blue-600'}`} />
            <h3 className={`text-sm sm:text-base font-bold ${isDark ? 'text-white' : 'text-neutral-900'}`}>
              {t(language, 'achievements.rank_badges_title')}
            </h3>
          </div>
          <span className={`text-xs font-semibold tabular-nums ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
            {ranking.unlockedBadgeCount} / 10
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
          {RANK_TIERS.map((tier) => {
            const rankUnlockedDate = ranking.unlockedBadges[tier.id];
            const achievementRecord = records[`rank_${tier.id}`];
            const unlocked = Boolean(rankUnlockedDate || achievementRecord?.unlocked);
            const displayDate =
              rankUnlockedDate ||
              (achievementRecord?.unlockedAt ? achievementRecord.unlockedAt.slice(0, 10) : undefined);

            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => {
                  if (unlocked) {
                    onCelebrateTier(tier, displayDate);
                  }
                }}
                className={`rounded-2xl border p-3 flex flex-col items-center text-center gap-2 transition-all ${
                  unlocked
                    ? isDark
                      ? 'bg-[#0B1120] border-blue-500/40 hover:border-blue-400 hover:-translate-y-0.5 cursor-pointer'
                      : 'bg-blue-50/50 border-blue-300 hover:border-blue-400 hover:-translate-y-0.5 cursor-pointer'
                    : isDark
                    ? 'bg-[#0B1120]/60 border-slate-800 opacity-70 cursor-default'
                    : 'bg-neutral-50 border-neutral-200 opacity-75 cursor-default'
                }`}
                style={unlocked ? { boxShadow: `0 0 18px ${tier.glowRgba}` } : undefined}
              >
                <div className="relative w-14 h-14 flex items-center justify-center">
                  <AnimatedBadge
                    tier={tier}
                    variant="card"
                    active={unlocked}
                    grayscale={!unlocked}
                  />
                  {!unlocked && (
                    <span
                      className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border flex items-center justify-center ${
                        isDark ? 'bg-[#131D33] border-slate-700 text-slate-400' : 'bg-white border-neutral-300 text-neutral-500'
                      }`}
                    >
                      <Lock className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>

                <div className="min-w-0 w-full">
                  <div
                    className={`text-xs font-bold truncate ${
                      isDark ? 'text-white' : 'text-neutral-900'
                    }`}
                  >
                    {tier.emoji} {t(language, tier.name)}
                  </div>
                  <div
                    className={`text-[10px] font-semibold mt-0.5 tabular-nums ${
                      unlocked
                        ? 'text-emerald-400'
                        : isDark
                        ? 'text-slate-400'
                        : 'text-neutral-500'
                    }`}
                  >
                    {unlocked
                      ? displayDate
                        ? `${t(language, 'achievements.unlocked_on')} ${displayDate}`
                        : t(language, 'achievements.unlocked')
                      : `${tier.badgeUnlockDay} ${t(language, 'activity.pts_unit')}`}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Milestone Achievements Grid */}
      <div className={`rounded-2xl border p-4 sm:p-5 ${cardSurface}`}>
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2">
            <Trophy className={`w-4 h-4 ${isDark ? 'text-amber-400' : 'text-amber-600'}`} />
            <h3 className={`text-sm sm:text-base font-bold ${isDark ? 'text-white' : 'text-neutral-900'}`}>
              {t(language, 'achievements.milestones_title')}
            </h3>
          </div>
          <span className={`text-xs font-semibold tabular-nums ${isDark ? 'text-slate-400' : 'text-neutral-500'}`}>
            {unlockedMilestonesCount} / {MILESTONE_DEFINITIONS.length}
          </span>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 animate-pulse">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={`h-24 rounded-2xl ${isDark ? 'bg-[#0B1120]' : 'bg-neutral-100'}`}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {MILESTONE_DEFINITIONS.map((def) => {
              const IconComp = getMilestoneIcon(def.icon);
              const progressInfo = milestoneProgress[def.id];
              const record = records[def.id];
              const unlocked = Boolean(progressInfo?.unlocked || record?.unlocked);
              const current = unlocked ? def.targetCount : progressInfo?.current ?? 0;
              const pct = Math.min(100, Math.round((current / def.targetCount) * 100));
              const unlockDate = record?.unlockedAt ? record.unlockedAt.slice(0, 10) : undefined;
              const title = t(language, def.titleKey);
              const desc = t(language, def.descKey);

              return (
                <div
                  key={def.id}
                  onClick={() => {
                    if (unlocked) {
                      onCelebrateTier(milestoneToRankTier(def, title, desc), unlockDate);
                    }
                  }}
                  className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                    unlocked
                      ? isDark
                        ? 'bg-[#0B1120] border-emerald-500/35 hover:border-emerald-400/60 cursor-pointer'
                        : 'bg-emerald-50/40 border-emerald-300 hover:border-emerald-400 cursor-pointer'
                      : isDark
                      ? 'bg-[#0B1120]/70 border-blue-900/30 opacity-85'
                      : 'bg-neutral-50 border-neutral-200 opacity-90'
                  }`}
                  style={unlocked ? { boxShadow: `0 0 14px ${def.glowRgba}` } : undefined}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        unlocked
                          ? isDark
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                            : 'bg-emerald-100 border-emerald-200 text-emerald-700'
                          : isDark
                          ? 'bg-[#131D33] border-slate-800 text-slate-400'
                          : 'bg-white border-neutral-200 text-neutral-500'
                      }`}
                    >
                      {unlocked ? <IconComp className="w-5 h-5" /> : <Lock className="w-4 h-4" />}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4
                          className={`text-sm font-bold truncate ${
                            isDark ? 'text-white' : 'text-neutral-900'
                          }`}
                        >
                          {title}
                        </h4>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 ${
                            unlocked
                              ? isDark
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                : 'bg-emerald-100 border-emerald-300 text-emerald-700'
                              : isDark
                              ? 'bg-slate-800 border-slate-700 text-slate-400'
                              : 'bg-neutral-200 border-neutral-300 text-neutral-600'
                          }`}
                        >
                          {unlocked
                            ? t(language, 'achievements.unlocked')
                            : t(language, 'achievements.locked')}
                        </span>
                      </div>
                      <p className={`text-xs mt-0.5 leading-snug ${isDark ? 'text-slate-400' : 'text-neutral-600'}`}>
                        {desc}
                      </p>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
                      <span className={isDark ? 'text-slate-400' : 'text-neutral-500'}>
                        {unlocked && unlockDate
                          ? `${t(language, 'achievements.unlocked_on')} ${unlockDate}`
                          : unlocked
                          ? t(language, 'achievements.replay_badge')
                          : `${current} / ${def.targetCount}`}
                      </span>
                      <span className="tabular-nums font-bold text-blue-400">{pct}%</span>
                    </div>
                    <div
                      className={`w-full h-1.5 rounded-full overflow-hidden ${
                        isDark ? 'bg-[#18233C]' : 'bg-neutral-200'
                      }`}
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          unlocked ? 'bg-emerald-500' : 'bg-blue-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
