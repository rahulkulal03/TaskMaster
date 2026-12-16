export interface Task {
  id: string;
  title: string;
  name?: string;
  uid?: string;
  category?: string;
  reminderTime?: string;
  reminderEnabled?: boolean;
  time?: string;
  icon?: string;
  priority?: string;
  createdAt?: string;
  color?: string;
  isStarred?: boolean;
}

export interface BreakSettings {
  sundayBreakEnabled: boolean;
  breakDates: string[]; // YYYY-MM-DD (max 3 per calendar month YYYY-MM)
}

export type Completions = {
  [taskId: string]: {
    [dateStr: string]: boolean;
  };
};

export type TaskCompletionMap = Completions;

export interface Reminder {
  id: string;
  uid?: string;
  taskId?: string;
  taskName?: string;
  text?: string;
  date?: string;
  time: string;
  completed?: boolean;
  notified?: boolean;
  repeatDays?: string[];
  enabled?: boolean;
}

export type ReminderItem = Reminder;

export type TabType = 'home' | 'overview' | 'reminders' | 'workout' | 'profile';

export interface WorkoutExercise {
  id: string;
  name: string;
  category: string;
  sets: number;
  reps: number;
  weight?: number;
  completed: boolean;
  image?: string;
  targetMuscles?: string[];
}

export interface Workout {
  id: string;
  name?: string;
  date: string;
  exercises: WorkoutExercise[];
  completed?: boolean;
}

export interface ExercisePR {
  exerciseId: string;
  exerciseName: string;
  weight: number;
  reps: number;
  updatedAt: string;
}

export interface BodyMeasurementEntry {
  id: string;
  date: string; // YYYY-MM-DD
  unit: 'in' | 'cm';
  measurements: Record<string, number>;
  previousMeasurements?: Record<string, number>;
  notes?: string;
  createdAt?: string;
}

export type DashboardSection = 'goals' | 'activity' | 'achievements';

export type GoalCategory =
  | 'Fitness'
  | 'Education'
  | 'Career'
  | 'Personal Development'
  | 'Health'
  | 'Other';

export type GoalPriority = 'Low' | 'Medium' | 'High';

export interface GoalItem {
  id: string;
  uid: string;
  title: string;
  description: string;
  category: GoalCategory;
  targetDate: string; // YYYY-MM-DD
  priority: GoalPriority;
  progress: number; // 0..100
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AchievementRecord {
  id: string;
  uid: string;
  achievementType: 'milestone' | 'rank';
  title: string;
  description: string;
  unlocked: boolean;
  unlockedAt: string | null;
  createdAt: string;
}

export interface MilestoneDefinition {
  id: string;
  titleKey: string;
  descKey: string;
  icon: 'check' | 'flame' | 'zap' | 'award' | 'dumbbell' | 'trophy' | 'star' | 'sparkles';
  accentColor: string;
  glowRgba: string;
  targetCount: number;
}

export interface ActivityLogItem {
  id: string;
  uid: string;
  activityType: string;
  description: string;
  date: string; // YYYY-MM-DD
  metadata?: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface LeaderboardEntry {
  uid: string;
  username: string;
  currentRank: string;
  rankPoints: number;
  currentStreak: number;
  longestStreak: number;
  unlockedBadgeCount: number;
  updatedAt?: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
