import { format, parseISO, subDays, addDays, isValid } from 'date-fns';
import { Task, Completions, BreakSettings } from '../types';

export interface RankTier {
  id: string;
  name: string;
  emoji: string;
  minDays: number;
  maxDays: number | null;
  rangeLabel: string;
  badgeUnlockDay: number;
  motivation: string;
  badgeImage: string;
  accentColor: string;
  glowRgba: string;
}

export const RANK_TIERS: RankTier[] = [
  {
    id: 'awakening',
    name: 'Awakening',
    emoji: '🌱',
    minDays: 14,
    maxDays: 29,
    rangeLabel: '14 - 29 Pts',
    badgeUnlockDay: 14,
    motivation: 'Every great journey starts with one step.',
    badgeImage: '/assets/aistudio/Design_achievement_badge_Awakening_f8fb7b11_2K-removebg-preview_12d319c9.png',
    accentColor: '#10B981',
    glowRgba: 'rgba(16, 185, 129, 0.35)',
  },
  {
    id: 'warrior',
    name: 'Warrior',
    emoji: '⚡',
    minDays: 30,
    maxDays: 59,
    rangeLabel: '30 - 59 Pts',
    badgeUnlockDay: 30,
    motivation: 'Consistency beats motivation.',
    badgeImage: '/assets/aistudio/Warrior_achievement_badge_design_e8deeadf_2K-removebg-preview_5ff57a8c.png',
    accentColor: '#38BDF8',
    glowRgba: 'rgba(56, 189, 248, 0.35)',
  },
  {
    id: 'champion',
    name: 'Champion',
    emoji: '🏅',
    minDays: 60,
    maxDays: 119,
    rangeLabel: '60 - 119 Pts',
    badgeUnlockDay: 60,
    motivation: 'You are becoming unstoppable.',
    badgeImage: '/assets/aistudio/Creating_champion_achievement_badge_89fdd1fa_2K-removebg-preview_bb4ed499.png',
    accentColor: '#F59E0B',
    glowRgba: 'rgba(245, 158, 11, 0.35)',
  },
  {
    id: 'hunter',
    name: 'Hunter',
    emoji: '🦅',
    minDays: 120,
    maxDays: 179,
    rangeLabel: '120 - 179 Pts',
    badgeUnlockDay: 120,
    motivation: 'Goals are getting closer.',
    badgeImage: '/assets/aistudio/Create_minimalist_achievement_ba__a111d81e_2K-removebg-preview_9e12183b.png',
    accentColor: '#2DD4BF',
    glowRgba: 'rgba(45, 212, 191, 0.35)',
  },
  {
    id: 'titan',
    name: 'Titan',
    emoji: '⚔️',
    minDays: 180,
    maxDays: 239,
    rangeLabel: '180 - 239 Pts',
    badgeUnlockDay: 180,
    motivation: 'Strength is built daily.',
    badgeImage: '/assets/aistudio/Titan_achievement_badge_design_90d841fa_2K-removebg-preview_723c24fc.png',
    accentColor: '#A855F7',
    glowRgba: 'rgba(168, 85, 247, 0.35)',
  },
  {
    id: 'master',
    name: 'Master',
    emoji: '👑',
    minDays: 240,
    maxDays: 359,
    rangeLabel: '240 - 359 Pts',
    badgeUnlockDay: 240,
    motivation: 'You have mastered discipline.',
    badgeImage: '/assets/aistudio/Create_Master_achievement_badge_90e6ee0d_2K-removebg-preview_4e55de62.png',
    accentColor: '#FBBF24',
    glowRgba: 'rgba(251, 191, 36, 0.35)',
  },
  {
    id: 'dominator',
    name: 'Dominator',
    emoji: '🔥',
    minDays: 360,
    maxDays: 479,
    rangeLabel: '360 - 479 Pts',
    badgeUnlockDay: 360,
    motivation: 'You control your habits.',
    badgeImage: '/assets/aistudio/Create_Dominator_achievement_badge_6e1962ab_2K-removebg-preview_b18d7b70.png',
    accentColor: '#EF4444',
    glowRgba: 'rgba(239, 68, 68, 0.35)',
  },
  {
    id: 'conqueror',
    name: 'Conqueror',
    emoji: '🏆',
    minDays: 480,
    maxDays: 599,
    rangeLabel: '480 - 599 Pts',
    badgeUnlockDay: 480,
    motivation: 'You conquer every challenge.',
    badgeImage: '/assets/aistudio/Create_achievement_badge_Conqueror_b20ba56c_2K-removebg-preview_3a8ad065.png',
    accentColor: '#60A5FA',
    glowRgba: 'rgba(96, 165, 250, 0.35)',
  },
  {
    id: 'legend',
    name: 'Legend',
    emoji: '🌟',
    minDays: 600,
    maxDays: 727,
    rangeLabel: '600 - 727 Pts',
    badgeUnlockDay: 600,
    motivation: 'You inspire others.',
    badgeImage: '/assets/aistudio/Create_celestial_achievement_bad__cf34e5c8_2K-removebg-preview_6bd3297e.png',
    accentColor: '#C084FC',
    glowRgba: 'rgba(192, 132, 252, 0.40)',
  },
  {
    id: 'elite',
    name: 'Elite',
    emoji: '💎',
    minDays: 728,
    maxDays: null,
    rangeLabel: '728+ Pts',
    badgeUnlockDay: 728,
    motivation: 'You are among the best of the best.',
    badgeImage: '/assets/aistudio/Designing_elite_achievement_badge_78ba549b_2K-removebg-preview_b0f14c1d.png',
    accentColor: '#7DD3FC',
    glowRgba: 'rgba(125, 211, 252, 0.45)',
  },
];

export interface PersistedRankingStats {
  longestStreak: number;
  unlockedBadges: Record<string, string>; // rankId -> YYYY-MM-DD unlocked
  eliteAchievedDate?: string;
}

export interface RankingSummary {
  currentStreak: number;
  longestStreak: number;
  rankPoints: number;
  currentRank: RankTier | null;
  nextRank: RankTier | null;
  targetDays: number;
  progressPercent: number;
  isElite: boolean;
  eliteAchieved: boolean;
  unlockedBadges: Record<string, string>;
  unlockedBadgeCount: number;
  todayCompletedCount: number;
  todayTotalCount: number;
  todayAllCompleted: boolean;
}

const RANKING_STORAGE_KEY = 'habit_ranking_stats';
const BREAK_SETTINGS_STORAGE_KEY = 'habit_break_settings';
export const MAX_MONTHLY_BREAK_DAYS = 3;

export function sanitizeBreakDates(dates: string[]): string[] {
  const seen = new Set<string>();
  const monthCounts: Record<string, number> = {};
  const result: string[] = [];

  for (const raw of dates) {
    if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) continue;
    if (seen.has(raw)) continue;
    const monthKey = raw.slice(0, 7);
    const count = monthCounts[monthKey] || 0;
    if (count >= MAX_MONTHLY_BREAK_DAYS) continue;
    seen.add(raw);
    monthCounts[monthKey] = count + 1;
    result.push(raw);
  }
  return result.sort();
}

export function getStoredBreakSettings(): BreakSettings {
  try {
    const raw = localStorage.getItem(BREAK_SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        sundayBreakEnabled: Boolean(parsed.sundayBreakEnabled),
        breakDates: Array.isArray(parsed.breakDates) ? sanitizeBreakDates(parsed.breakDates) : [],
      };
    }
  } catch {
    // ignore malformed storage
  }
  return { sundayBreakEnabled: false, breakDates: [] };
}

export function saveBreakSettings(settings: BreakSettings): BreakSettings {
  const clean: BreakSettings = {
    sundayBreakEnabled: Boolean(settings.sundayBreakEnabled),
    breakDates: sanitizeBreakDates(settings.breakDates || []),
  };
  try {
    localStorage.setItem(BREAK_SETTINGS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
  return clean;
}

export function isBreakDay(dateStr: string, breakSettings?: BreakSettings): boolean {
  const settings = breakSettings ?? getStoredBreakSettings();
  if (settings.sundayBreakEnabled) {
    const parsed = parseISO(dateStr);
    if (isValid(parsed) && parsed.getDay() === 0) {
      return true;
    }
  }
  const monthPrefix = dateStr.slice(0, 7);
  const monthBreaks = (settings.breakDates || [])
    .filter(d => typeof d === 'string' && d.startsWith(monthPrefix))
    .slice(0, MAX_MONTHLY_BREAK_DAYS);
  return monthBreaks.includes(dateStr);
}

export function getStoredRankingStats(): PersistedRankingStats {
  try {
    const raw = localStorage.getItem(RANKING_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        longestStreak: typeof parsed.longestStreak === 'number' ? parsed.longestStreak : 0,
        unlockedBadges: parsed.unlockedBadges && typeof parsed.unlockedBadges === 'object' ? parsed.unlockedBadges : {},
        eliteAchievedDate: typeof parsed.eliteAchievedDate === 'string' ? parsed.eliteAchievedDate : undefined,
      };
    }
  } catch {
    // ignore malformed storage
  }
  return { longestStreak: 0, unlockedBadges: {} };
}

function getTaskCreatedDateStr(task: Task): string | null {
  if (!task.createdAt) return null;
  const parsed = new Date(task.createdAt);
  if (!isValid(parsed)) return null;
  return format(parsed, 'yyyy-MM-dd');
}

export function getDayCompletionCount(tasks: Task[], completions: Completions, dateStr: string): number {
  if (tasks.length === 0) return 0;
  return tasks.reduce((acc, task) => (completions[task.id]?.[dateStr] ? acc + 1 : acc), 0);
}

export function getDayRankPoints(tasks: Task[], completions: Completions, dateStr: string): number {
  if (tasks.length === 0) return 0;
  const starredTasks = tasks.filter(task => Boolean(task.isStarred));
  const unstarredTasks = tasks.filter(task => !task.isStarred);

  let points = 0;
  if (
    starredTasks.length > 0 &&
    starredTasks.every(task => Boolean(completions[task.id]?.[dateStr]))
  ) {
    points += 1;
  }
  if (
    unstarredTasks.length > 0 &&
    unstarredTasks.some(task => Boolean(completions[task.id]?.[dateStr]))
  ) {
    points += 1;
  }
  return points;
}

export function isDayValidForStreak(tasks: Task[], completions: Completions, dateStr: string): boolean {
  if (tasks.length === 0) return false;
  const completedCount = getDayCompletionCount(tasks, completions, dateStr);
  if (completedCount < 1) return false;
  const starredTasks = tasks.filter(task => Boolean(task.isStarred));
  return starredTasks.every(task => Boolean(completions[task.id]?.[dateStr]));
}

export function isDayFullyCompleted(tasks: Task[], completions: Completions, dateStr: string): boolean {
  return isDayValidForStreak(tasks, completions, dateStr);
}

export function getRankForStreak(points: number): RankTier | null {
  if (points < 14) return null;
  for (let i = RANK_TIERS.length - 1; i >= 0; i--) {
    const tier = RANK_TIERS[i];
    if (points >= tier.minDays) {
      return tier;
    }
  }
  return null;
}

export function calculateRankingState(
  tasks: Task[],
  completions: Completions,
  storedStats?: PersistedRankingStats,
  breakSettings?: BreakSettings
): RankingSummary {
  const activeBreakSettings = breakSettings ?? getStoredBreakSettings();
  const today = new Date();
  const todayStr = format(today, 'yyyy-MM-dd');
  const yesterdayStr = format(subDays(today, 1), 'yyyy-MM-dd');

  const todayTotalCount = tasks.length;
  const todayCompletedCount = getDayCompletionCount(tasks, completions, todayStr);
  const todayAllCompleted = todayTotalCount > 0 && todayCompletedCount === todayTotalCount;
  const todayValidForStreak = isDayValidForStreak(tasks, completions, todayStr);

  // Determine earliest & latest dates to bound chronological scan
  let earliestStr = todayStr;
  let latestStr = todayStr;
  Object.values(completions).forEach(dateMap => {
    if (!dateMap) return;
    Object.keys(dateMap).forEach(dStr => {
      if (dateMap[dStr]) {
        if (dStr < earliestStr) earliestStr = dStr;
        if (dStr > latestStr) latestStr = dStr;
      }
    });
  });
  tasks.forEach(t => {
    const cStr = getTaskCreatedDateStr(t);
    if (cStr && cStr < earliestStr) {
      earliestStr = cStr;
    }
  });

  // Cap scan window reasonably at 10 years (3650 days)
  const earliestAllowedStr = format(subDays(today, 3650), 'yyyy-MM-dd');
  if (earliestStr < earliestAllowedStr) {
    earliestStr = earliestAllowedStr;
  }
  const latestAllowedStr = format(addDays(today, 3650), 'yyyy-MM-dd');
  if (latestStr > latestAllowedStr) {
    latestStr = latestAllowedStr;
  }

  // Chronological rules:
  // 1. Completing at least 1 task in a day AND all starred tasks increments currentStreak by +1.
  //    Skipping any starred task (or completing 0 tasks) resets currentStreak to 0.
  // 2. Rank depends strictly on task completion points (+1 point per completed task, whether starred or unstarred).
  //    Completing both starred and unstarred tasks adds +2 points, etc.
  // 3. Missing ALL tasks on an evaluated day (0 tasks completed) resets BOTH rank (rankPoints = 0) AND currentStreak = 0.
  let currentStreak = 0;
  let historicalLongest = 0;
  let rankPoints = 0;
  let maxRankPointsReached = 0;
  let currentRankIdx = -1;
  const historicalUnlockedBadges: Record<string, string> = {};

  if (tasks.length > 0 && earliestStr <= latestStr) {
    let firstCompletedStr: string | null = null;
    let lastCompletedStr: string | null = null;
    let runningLongest = 0;

    let preScan = parseISO(earliestStr);
    if (isValid(preScan)) {
      while (true) {
        const dStr = format(preScan, 'yyyy-MM-dd');
        if (dStr > latestStr) break;
        const dayCompleted = getDayCompletionCount(tasks, completions, dStr);
        if (dayCompleted > 0) {
          if (!firstCompletedStr) firstCompletedStr = dStr;
          lastCompletedStr = dStr;
        }
        if (isBreakDay(dStr, activeBreakSettings)) {
          // Break day preserves longest streak unchanged
        } else if (isDayValidForStreak(tasks, completions, dStr)) {
          runningLongest += 1;
          if (runningLongest > historicalLongest) historicalLongest = runningLongest;
        } else {
          runningLongest = 0;
        }
        preScan = addDays(preScan, 1);
      }
    }

    if (firstCompletedStr && lastCompletedStr) {
      // Evaluate through today once today satisfies >=1 task & all starred tasks (otherwise holds through yesterday until today ends).
      const evalEndStr =
        lastCompletedStr > todayStr
          ? lastCompletedStr
          : todayValidForStreak
          ? todayStr
          : yesterdayStr;

      let simDate = parseISO(firstCompletedStr);
      if (isValid(simDate)) {
        while (true) {
          const dStr = format(simDate, 'yyyy-MM-dd');
          if (dStr > evalEndStr) break;

          const dayPoints = getDayRankPoints(tasks, completions, dStr);
          const dayStreakValid = isDayValidForStreak(tasks, completions, dStr);
          const dayIsBreak = isBreakDay(dStr, activeBreakSettings);

          if (dayIsBreak) {
            // Break day (Sunday Break or monthly break): streak and rank remain unchanged.
          } else if (dayStreakValid) {
            currentStreak += 1;
            rankPoints += dayPoints;
            if (rankPoints > maxRankPointsReached) {
              maxRankPointsReached = rankPoints;
            }
            while (
              currentRankIdx + 1 < RANK_TIERS.length &&
              rankPoints >= RANK_TIERS[currentRankIdx + 1].badgeUnlockDay
            ) {
              currentRankIdx += 1;
              const unlockedTier = RANK_TIERS[currentRankIdx];
              if (!historicalUnlockedBadges[unlockedTier.id]) {
                historicalUnlockedBadges[unlockedTier.id] = dStr;
              }
            }
          } else {
            currentStreak = 0;
            rankPoints = 0;
            currentRankIdx = -1;
          }

          simDate = addDays(simDate, 1);
        }
      }
    }
  }

  const persisted = storedStats ?? getStoredRankingStats();
  const longestStreak = Math.max(persisted.longestStreak || 0, historicalLongest, currentStreak);

  // Merge permanently unlocked ranks
  const unlockedBadges: Record<string, string> = {
    ...persisted.unlockedBadges,
    ...historicalUnlockedBadges,
  };
  for (const tier of RANK_TIERS) {
    if (maxRankPointsReached >= tier.badgeUnlockDay || rankPoints >= tier.badgeUnlockDay) {
      if (!unlockedBadges[tier.id]) {
        unlockedBadges[tier.id] = todayStr;
      }
    }
  }

  const currentRank = currentRankIdx >= 0 ? RANK_TIERS[currentRankIdx] : null;
  const nextRank =
    currentRankIdx < 0
      ? RANK_TIERS[0]
      : currentRankIdx < RANK_TIERS.length - 1
      ? RANK_TIERS[currentRankIdx + 1]
      : null;

  const targetDays = nextRank ? nextRank.minDays : 728;
  const progressPercent = nextRank
    ? Math.min(100, Math.round((rankPoints / targetDays) * 100))
    : 100;

  const isElite = currentRank?.id === 'elite';
  const eliteAchieved =
    maxRankPointsReached >= 728 ||
    rankPoints >= 728 ||
    Boolean(unlockedBadges['elite']) ||
    Boolean(persisted.eliteAchievedDate);

  return {
    currentStreak,
    longestStreak,
    rankPoints,
    currentRank,
    nextRank,
    targetDays,
    progressPercent,
    isElite,
    eliteAchieved,
    unlockedBadges,
    unlockedBadgeCount: Object.keys(unlockedBadges).length,
    todayCompletedCount,
    todayTotalCount,
    todayAllCompleted,
  };
}

export function syncRankingStatsToStorage(summary: RankingSummary): PersistedRankingStats {
  const existing = getStoredRankingStats();
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const nextStats: PersistedRankingStats = {
    longestStreak: Math.max(existing.longestStreak || 0, summary.longestStreak),
    unlockedBadges: { ...existing.unlockedBadges, ...summary.unlockedBadges },
    eliteAchievedDate:
      existing.eliteAchievedDate || (summary.eliteAchieved ? todayStr : undefined),
  };

  try {
    localStorage.setItem(RANKING_STORAGE_KEY, JSON.stringify(nextStats));
  } catch {
    // ignore storage quota errors
  }
  return nextStats;
}
