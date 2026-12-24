export type DateString = string;
export type CompletionType = 'atomic' | 'full';
export type Priority = 'high' | 'medium' | 'low';
export type TaskStatus = 'pending' | 'completed' | 'skipped';
export type GoalStatus = 'active' | 'completed' | 'on_hold';
export type Frequency = 'daily' | 'weekdays' | 'every_n_days' | 'custom_weekly' | 'custom_monthly';

export interface User {
  id: number;
  name: string;
  email: string;
  timezone: string;
}

export interface Task {
  id: number;
  title: string;
  description: string;
  priority: Priority;
  status: TaskStatus;
  due_date: DateString | null;
  completed_date: DateString | null;
}

export interface Streaks {
  currentStreak: number;
  longestStreak: number;
}

export interface DailyHabit {
  id: number;
  name: string;
  description: string;
  category: string;
  frequency_type: Frequency;
  frequency_days: number[];
  weekly_target: number;
  target_time: string;
  target_end_time: string;
  hasAtomicConfig: boolean;
  completionTypeToday: CompletionType | null;
  loggedTimeToday: string | null;
  currentStreak: number;
  swappedTask: Pick<Task, 'id' | 'title' | 'status'> | null;
}

export interface Habit extends DailyHabit, Streaks {
  goal_id: number | null;
  goal_title?: string | null;
  status: 'active' | 'archived';
  start_date: DateString;
  scheduledToday: boolean;
  completedToday: boolean;
  weeklyRate: number | null;
  monthlyRate: number | null;
  track_time: boolean;
  atomic_version: string;
  anchor_cue: string;
  half_life_days: number;
  interval_days: number;
  monthly_target: number;
}

export interface ExecutionDay {
  date: DateString;
  total: number;
  completed: number;
  percentage: number;
}

export interface GoalProgress {
  id: number;
  title: string;
  progress: number;
  linkedHabitsCount: number;
}

export interface Dashboard extends Streaks {
  date: DateString;
  dailyCompletionPct: number;
  completedToday: number;
  totalTodayHabits: number;
  completedTodayTodos: number;
  totalTodayTodos: number;
  weeklyScore: number;
  weekDays: (ExecutionDay & { isFuture: boolean })[];
  habits: (DailyHabit & { completed: boolean })[];
  tasks: Task[];
  goals: GoalProgress[];
}

export interface Goal {
  id: number;
  title: string;
  category: string;
  description: string;
  status: GoalStatus;
  start_date: DateString;
  target_date: DateString | null;
  daysRemaining: number | null;
  totalReps: number;
  progress: number;
  linkedHabits: (Pick<Habit, 'id' | 'name' | 'frequency_type' | 'weekly_target' | 'interval_days' | 'monthly_target' | 'currentStreak'> & {
    frequency_days: number[] | string;
    rate30: number;
    last7: { date: DateString; scheduled: boolean; completed: boolean }[];
  })[];
  heatmap14: { date: DateString; scheduled: number; completed: number; pct: number | null }[];
}

export interface CalendarDay extends Omit<ExecutionDay, 'percentage'> {
  percentage: number | null;
  indicator: 'all' | 'partial' | 'none' | 'unscheduled';
}

export interface DayBreakdown {
  date: DateString;
  completionPercentage: number | null;
  habitsCompleted: Pick<Habit, 'id' | 'name'>[];
  habitsMissed: Pick<Habit, 'id' | 'name'>[];
  tasksCompleted: Task[];
  tasksPending: Task[];
}

interface TrendDay {
  date: DateString;
  percentage: number;
  hasSchedule: boolean;
}

interface HabitPerformance extends Streaks {
  id: number;
  name: string;
  rate: number;
  completed: number;
  scheduled: number;
}

export interface Analytics extends Streaks {
  date: DateString;
  overallConsistency: number;
  todoOnTimeRate: number | null;
  bestHabit: HabitPerformance | null;
  weakestHabit: HabitPerformance | null;
  tasksCompletedThisWeek: number;
  weeklyChart: ExecutionDay[];
  monthlyWeeksChart: { label: string; percentage: number }[];
  dailyTrend30: (TrendDay & { rollingAvg: number })[];
  heatmap: TrendDay[];
  consistencyBreakdown: { totalDays: number; perfectDays: number; partialDays: number; missedDays: number };
  habitPerformance: HabitPerformance[];
  timeTrackedHabits: {
    id: number;
    name: string;
    target_time: string;
    targetMinutes: number | null;
    avgTime: string | null;
    earliestTime: string | null;
    latestTime: string | null;
    onTimeRate: number | null;
    logs: { date: DateString; time: string; minutes: number }[];
  }[];
  habitEvaluations: {
    habit_id: number;
    habit_name: string;
    anchor_cue: string;
    half_life_days: number;
    systemHealthState: string;
    momentum: number;
    consistency: number | null;
    initiationRate: number;
    fullRate: number;
    identitySignal: { totalVotes: number; trend: string };
    diagnosis: string;
    recoveryAction: string;
  }[];
  goals: GoalProgress[];
}
