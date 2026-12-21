const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');
const {
  isValidDateStr,
  isValidMonthStr,
  todayUTC,
  addDays,
  diffDays,
  getWeekRange,
  getMonthRange,
  getDateRangeArray,
} = require('../utils/dates');
const {
  parseFrequencyDays,
  isHabitScheduledOnDate,
  isHabitScheduledStrictly,
  computeHabitStreaks,
  computeHabitRate,
  computeOverallStreak,
} = require('../services/habitStats');
const { evaluateHabitSystem } = require('../services/habitEvaluation');

const router = express.Router();
router.use(authMiddleware);

function isTaskCompletedOnTime(task) {
  if (task.status !== 'completed') return false;
  if (!task.completed_date) return true;
  return task.completed_date <= task.due_date;
}

async function loadUserHabitsAndCompletions(userId) {
  const [allHabits, compRows, allTasks] = await Promise.all([
    db.queryAll('SELECT * FROM habits WHERE user_id = $1 ORDER BY sort_order ASC, id DESC', [
      userId,
    ]),
    db.queryAll(
      'SELECT habit_id, date, completion_type, logged_time FROM habit_completions WHERE user_id = $1 AND completed = 1',
      [userId]
    ),
    db.queryAll('SELECT * FROM tasks WHERE user_id = $1', [userId]),
  ]);

  const compMap = new Map();
  const typeMap = new Map();
  const timeMap = new Map();
  for (const r of compRows) {
    if (!compMap.has(r.habit_id)) mapSet(compMap, r.habit_id, r.date);
    else compMap.get(r.habit_id).add(r.date);

    if (!typeMap.has(r.habit_id)) typeMap.set(r.habit_id, new Map());
    typeMap.get(r.habit_id).set(r.date, r.completion_type === 'atomic' ? 'atomic' : 'full');

    if (r.logged_time) {
      if (!timeMap.has(r.habit_id)) timeMap.set(r.habit_id, new Map());
      timeMap.get(r.habit_id).set(r.date, r.logged_time);
    }
  }

  const tasksByDueDate = new Map();
  for (const t of allTasks) {
    if (!t.due_date) continue;
    if (!tasksByDueDate.has(t.due_date)) tasksByDueDate.set(t.due_date, []);
    tasksByDueDate.get(t.due_date).push(t);
  }

  return { allHabits, compMap, typeMap, timeMap, tasksByDueDate, allTasks };
}

function mapSet(map, key, val) {
  const s = new Set();
  s.add(val);
  map.set(key, s);
}

function getDayHabitSummary(habits, compMap, dateStr, includeArchivedIfCompleted = false) {
  const items = [];
  for (const h of habits) {
    if (h.start_date > dateStr) continue;
    const set = compMap.get(h.id) || new Set();
    const completed = set.has(dateStr);
    if (h.status === 'archived' && !(includeArchivedIfCompleted && completed)) {
      continue;
    }
    const scheduled = isHabitScheduledOnDate(h, dateStr);
    if (!scheduled && !completed) continue;

    items.push({
      id: h.id,
      name: h.name,
      category: h.category,
      frequency_type: h.frequency_type,
      status: h.status,
      scheduled,
      completed,
    });
  }

  const strictScheduled = items.filter((i) =>
    i.frequency_type === 'custom_weekly' || i.frequency_type === 'custom_monthly'
      ? i.completed
      : i.scheduled
  );
  const denom = strictScheduled.length;
  const num = strictScheduled.filter((i) => i.completed).length;
  const percentage = denom > 0 ? Math.round((num / denom) * 100) : null;

  return { items, completedCount: num, totalCount: denom, percentage };
}

function getDayExecutionSummary(
  habits,
  compMap,
  tasksByDueDate,
  dateStr,
  includeArchivedIfCompleted = false
) {
  const habitSummary = getDayHabitSummary(habits, compMap, dateStr, includeArchivedIfCompleted);
  const dayTasks = tasksByDueDate.get(dateStr) || [];
  const todoTotal = dayTasks.length;
  const todoCompleted = dayTasks.filter(isTaskCompletedOnTime).length;

  const totalCount = habitSummary.totalCount + todoTotal;
  const completedCount = habitSummary.completedCount + todoCompleted;
  const percentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : null;

  return {
    ...habitSummary,
    todoCompleted,
    todoTotal,
    completedCount,
    totalCount,
    percentage,
  };
}

router.get('/dashboard', async (req, res) => {
  try {
    const refDate = isValidDateStr(req.query.date) ? req.query.date : todayUTC();
    const [{ allHabits, compMap, typeMap, timeMap, tasksByDueDate }, tasks, rawGoals, allMilestones, swapRows] = await Promise.all([
      loadUserHabitsAndCompletions(req.userId),
      db.queryAll(
        `SELECT * FROM tasks
         WHERE user_id = $1 AND (due_date = $2 OR (due_date < $3 AND status = 'pending'))
         ORDER BY CASE WHEN due_date < $4 AND status = 'pending' THEN 0 ELSE 1 END,
                  status ASC,
                  CASE priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
                  id DESC`,
        [req.userId, refDate, refDate, refDate]
      ),
      db.queryAll(
        "SELECT * FROM goals WHERE user_id = $1 AND status = 'active' ORDER BY id DESC LIMIT 5",
        [req.userId]
      ),
      db.queryAll('SELECT goal_id, completed FROM goal_milestones WHERE user_id = $1', [
        req.userId,
      ]),
      db.queryAll(
        `SELECT hs.habit_id, hs.task_id, t.title, t.status
         FROM habit_swaps hs
         JOIN tasks t ON t.id = hs.task_id
         WHERE hs.user_id = $1 AND hs.date = $2`,
        [req.userId, refDate]
      ),
    ]);

    const swapMap = new Map();
    for (const r of swapRows) {
      swapMap.set(r.habit_id, { id: r.task_id, title: r.title, status: r.status });
    }

    const activeHabits = allHabits.filter((h) => h.status === 'active');

    const todayHabits = activeHabits
      .filter((h) => h.start_date <= refDate && isHabitScheduledOnDate(h, refDate))
      .map((h) => {
        const set = compMap.get(h.id) || new Set();
        const streaks = computeHabitStreaks(h, set, refDate);
        return {
          id: h.id,
          name: h.name,
          description: h.description,
          category: h.category,
          frequency_type: h.frequency_type,
          frequency_days: parseFrequencyDays(h),
          weekly_target: h.weekly_target,
          completed: set.has(refDate),
          completionTypeToday: typeMap.get(h.id)?.get(refDate) || null,
          loggedTimeToday: timeMap.get(h.id)?.get(refDate) || null,
          track_time: Boolean(h.track_time),
          target_time: h.target_time || '',
          hasAtomicConfig: Boolean(h.atomic_version || h.anchor_cue),
          currentStreak: streaks.currentStreak,
          swappedTask: swapMap.get(h.id) || null,
        };
      });

    const completedToday = todayHabits.filter((h) => h.completed).length;
    const todayDueTasks = tasksByDueDate.get(refDate) || [];
    const completedTodayTodos = todayDueTasks.filter(isTaskCompletedOnTime).length;
    const totalTodayTodos = todayDueTasks.length;

    const totalTodayAll = todayHabits.length + totalTodayTodos;
    const completedTodayAll = completedToday + completedTodayTodos;
    const dailyCompletionPct =
      totalTodayAll > 0 ? Math.round((completedTodayAll / totalTodayAll) * 100) : 0;

    const overallStreak = computeOverallStreak(activeHabits, compMap, refDate);

    const week = getWeekRange(refDate);
    const weekDays = getDateRangeArray(week.start, week.end).map((d) => {
      const summary = getDayExecutionSummary(activeHabits, compMap, tasksByDueDate, d, false);
      return {
        date: d,
        completed: summary.completedCount,
        total: summary.totalCount,
        percentage: summary.percentage ?? 0,
        isFuture: d > refDate,
      };
    });

    const pastOrTodayWeekDays = weekDays.filter((d) => !d.isFuture && d.total > 0);
    const weeklyScore =
      pastOrTodayWeekDays.length > 0
        ? Math.round(
            pastOrTodayWeekDays.reduce((acc, d) => acc + d.percentage, 0) /
              pastOrTodayWeekDays.length
          )
        : 0;

    const msByGoal = new Map();
    for (const m of allMilestones) {
      if (!msByGoal.has(m.goal_id)) msByGoal.set(m.goal_id, []);
      msByGoal.get(m.goal_id).push(m);
    }

    const goals = rawGoals.map((g) => {
      const ms = msByGoal.get(g.id) || [];
      const total = ms.length;
      const done = ms.filter((m) => m.completed === 1).length;
      return {
        id: g.id,
        title: g.title,
        category: g.category,
        target_date: g.target_date,
        completedMilestones: done,
        totalMilestones: total,
        progress: total > 0 ? Math.round((done / total) * 100) : 0,
      };
    });

    res.json({
      date: refDate,
      dailyCompletionPct,
      completedToday,
      totalTodayHabits: todayHabits.length,
      completedTodayTodos,
      totalTodayTodos,
      habits: todayHabits,
      currentStreak: overallStreak.currentStreak,
      longestStreak: overallStreak.longestStreak,
      weeklyScore,
      weekDays,
      tasks,
      goals,
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Failed to load dashboard' });
  }
});

router.get('/calendar', async (req, res) => {
  try {
    const month = isValidMonthStr(req.query.month) ? req.query.month : todayUTC().slice(0, 7);
    const { start, end } = getMonthRange(month);
    const { allHabits, compMap, tasksByDueDate } = await loadUserHabitsAndCompletions(req.userId);

    const days = getDateRangeArray(start, end).map((dateStr) => {
      const relevantHabits = allHabits.filter((h) => {
        if (h.start_date > dateStr) return false;
        if (h.status === 'active') return isHabitScheduledStrictly(h, dateStr);
        const set = compMap.get(h.id);
        return set && set.has(dateStr);
      });

      const customCompleted = allHabits.filter(
        (h) =>
          (h.frequency_type === 'custom_weekly' || h.frequency_type === 'custom_monthly') &&
          h.start_date <= dateStr &&
          compMap.get(h.id)?.has(dateStr)
      );

      const habitTotal =
        relevantHabits.length + (relevantHabits.length === 0 ? customCompleted.length : 0);
      const habitCompleted =
        relevantHabits.filter((h) => compMap.get(h.id)?.has(dateStr)).length +
        (relevantHabits.length === 0 ? customCompleted.length : 0);

      const dayTasks = tasksByDueDate.get(dateStr) || [];
      const todoTotal = dayTasks.length;
      const todoCompleted = dayTasks.filter(isTaskCompletedOnTime).length;

      const total = habitTotal + todoTotal;
      const completed = habitCompleted + todoCompleted;

      let indicator = 'unscheduled';
      if (total > 0) {
        if (completed === total) indicator = 'all';
        else if (completed > 0) indicator = 'partial';
        else indicator = 'none';
      }

      return {
        date: dateStr,
        completed,
        total,
        percentage: total > 0 ? Math.round((completed / total) * 100) : null,
        indicator,
      };
    });

    res.json({ month, days });
  } catch (err) {
    console.error('Calendar error:', err);
    res.status(500).json({ error: 'Failed to load calendar' });
  }
});

router.get('/calendar/day', async (req, res) => {
  try {
    const dateStr = isValidDateStr(req.query.date) ? req.query.date : todayUTC();
    const [{ allHabits, compMap }, tasks] = await Promise.all([
      loadUserHabitsAndCompletions(req.userId),
      db.queryAll(
        'SELECT * FROM tasks WHERE user_id = $1 AND due_date = $2 ORDER BY status ASC, priority ASC',
        [req.userId, dateStr]
      ),
    ]);

    const habitsForDay = [];
    for (const h of allHabits) {
      if (h.start_date > dateStr) continue;
      const completed = compMap.get(h.id)?.has(dateStr) || false;
      const strictlyScheduled = isHabitScheduledStrictly(h, dateStr);

      if (h.status === 'archived' && !completed) continue;
      if (!strictlyScheduled && !completed) continue;

      habitsForDay.push({
        id: h.id,
        name: h.name,
        category: h.category,
        status: h.status,
        completed,
      });
    }

    const completedHabits = habitsForDay.filter((h) => h.completed);
    const missedHabits = habitsForDay.filter((h) => !h.completed);
    const tasksOnTime = tasks.filter(isTaskCompletedOnTime);
    const tasksMissedOnDay = tasks.filter((t) => !isTaskCompletedOnTime(t));

    const totalItems = habitsForDay.length + tasks.length;
    const completedItems = completedHabits.length + tasksOnTime.length;
    const pct = totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : null;

    res.json({
      date: dateStr,
      completionPercentage: pct,
      habitsCompleted: completedHabits,
      habitsMissed: missedHabits,
      tasksCompleted: tasksOnTime,
      tasksPending: tasksMissedOnDay,
    });
  } catch (err) {
    console.error('Calendar day error:', err);
    res.status(500).json({ error: 'Failed to load day history' });
  }
});

router.get('/analytics', async (req, res) => {
  try {
    const refDate = isValidDateStr(req.query.date) ? req.query.date : todayUTC();
    const week = getWeekRange(refDate);

    const [{ allHabits, compMap, typeMap, timeMap, tasksByDueDate, allTasks }, weeklyTasksRow, rawGoals] = await Promise.all([
      loadUserHabitsAndCompletions(req.userId),
      db.queryOne(
        `SELECT COUNT(*)::int AS cnt FROM tasks
         WHERE user_id = $1 AND status = 'completed' AND due_date BETWEEN $2 AND $3`,
        [req.userId, week.start, week.end]
      ),
      db.queryAll("SELECT * FROM goals WHERE user_id = $1 AND status != 'on_hold' ORDER BY id DESC", [
        req.userId,
      ]),
    ]);

    const activeHabits = allHabits.filter((h) => h.status === 'active');
    const thirtyDaysAgo = addDays(refDate, -29);
    const overallStreak = computeOverallStreak(activeHabits, compMap, refDate);

    const habitPerformance = activeHabits.map((h) => {
      const set = compMap.get(h.id) || new Set();
      const rate30 = computeHabitRate(h, set, thirtyDaysAgo, refDate);
      const streaks = computeHabitStreaks(h, set, refDate);
      return {
        id: h.id,
        name: h.name,
        category: h.category,
        frequency_type: h.frequency_type,
        rate: rate30.rate ?? 0,
        completed: rate30.completed,
        scheduled: rate30.scheduled,
        currentStreak: streaks.currentStreak,
        longestStreak: streaks.longestStreak,
      };
    });

    const withSchedule = habitPerformance.filter((h) => h.scheduled > 0);
    const overallConsistency =
      withSchedule.length > 0
        ? Math.round(withSchedule.reduce((acc, h) => acc + h.rate, 0) / withSchedule.length)
        : 0;

    const sortedByRate = [...withSchedule].sort((a, b) => b.rate - a.rate);
    const bestHabit = sortedByRate[0] || null;
    const weakestHabit = sortedByRate.length > 0 ? sortedByRate[sortedByRate.length - 1] : null;

    const weeklyChart = getDateRangeArray(week.start, week.end).map((d) => {
      const s = getDayExecutionSummary(activeHabits, compMap, tasksByDueDate, d, false);
      return {
        date: d,
        completed: s.completedCount,
        total: s.totalCount,
        percentage: s.percentage ?? 0,
      };
    });

    const monthlyWeeksChart = [];
    for (let i = 3; i >= 0; i--) {
      const wEnd = addDays(week.end, -i * 7);
      const wStart = addDays(wEnd, -6);
      const effectiveEnd = wEnd > refDate ? refDate : wEnd;
      let sumPct = 0;
      let countDays = 0;
      for (const d of getDateRangeArray(wStart, effectiveEnd)) {
        const s = getDayExecutionSummary(activeHabits, compMap, tasksByDueDate, d, false);
        if (s.percentage !== null) {
          sumPct += s.percentage;
          countDays++;
        }
      }
      monthlyWeeksChart.push({
        label: `${wStart.slice(5)}`,
        percentage: countDays > 0 ? Math.round(sumPct / countDays) : 0,
      });
    }

    const heatmapStart = addDays(refDate, -83);
    const heatmap = getDateRangeArray(heatmapStart, refDate).map((d) => {
      const s = getDayExecutionSummary(allHabits, compMap, tasksByDueDate, d, true);
      return {
        date: d,
        percentage: s.percentage ?? 0,
        hasSchedule: s.totalCount > 0,
      };
    });

    const tasksLast30 = allTasks.filter(
      (t) => t.due_date && t.due_date >= thirtyDaysAgo && t.due_date <= refDate
    );
    const todoOnTimeRate =
      tasksLast30.length > 0
        ? Math.round((tasksLast30.filter(isTaskCompletedOnTime).length / tasksLast30.length) * 100)
        : null;

    // 30-day daily execution trend + 7-day rolling average + consistency breakdown
    const rawTrend30 = getDateRangeArray(thirtyDaysAgo, refDate).map((d) => {
      const s = getDayExecutionSummary(allHabits, compMap, tasksByDueDate, d, true);
      return {
        date: d,
        percentage: s.percentage ?? 0,
        hasSchedule: s.totalCount > 0,
      };
    });

    const dailyTrend30 = rawTrend30.map((item, idx) => {
      const windowSlice = rawTrend30.slice(Math.max(0, idx - 6), idx + 1).filter((x) => x.hasSchedule);
      const rollingAvg =
        windowSlice.length > 0
          ? Math.round(windowSlice.reduce((sum, x) => sum + x.percentage, 0) / windowSlice.length)
          : 0;
      return { ...item, rollingAvg };
    });

    const scheduled30 = rawTrend30.filter((d) => d.hasSchedule);
    const consistencyBreakdown = {
      totalDays: scheduled30.length,
      perfectDays: scheduled30.filter((d) => d.percentage === 100).length,
      partialDays: scheduled30.filter((d) => d.percentage > 0 && d.percentage < 100).length,
      missedDays: scheduled30.filter((d) => d.percentage === 0).length,
    };

    const allGoalMilestones = await db.queryAll(
      'SELECT goal_id, completed FROM goal_milestones WHERE user_id = $1',
      [req.userId]
    );
    const analyticsMsByGoal = new Map();
    for (const m of allGoalMilestones) {
      if (!analyticsMsByGoal.has(m.goal_id)) analyticsMsByGoal.set(m.goal_id, []);
      analyticsMsByGoal.get(m.goal_id).push(m);
    }

    const fourteenAgo = addDays(refDate, -13);
    const last14Dates = getDateRangeArray(fourteenAgo, refDate);

    const goals = rawGoals.map((g) => {
      const ms = analyticsMsByGoal.get(g.id) || [];
      const total = ms.length;
      const done = ms.filter((m) => m.completed === 1).length;
      const milestoneProgress =
        total > 0 ? Math.round((done / total) * 100) : g.status === 'completed' ? 100 : 0;

      const linked = activeHabits.filter((h) => Number(h.goal_id) === Number(g.id));
      let totalHabitReps = 0;
      const habitRates = [];
      for (const h of linked) {
        const set = compMap.get(h.id) || new Set();
        totalHabitReps += set.size;
        const r = computeHabitRate(h, set, thirtyDaysAgo, refDate);
        if (r.rate !== null) habitRates.push(r.rate);
      }
      const habitConsistency =
        habitRates.length > 0
          ? Math.round(habitRates.reduce((a, b) => a + b, 0) / habitRates.length)
          : 0;

      const last14Days = last14Dates.map((d) => {
        if (linked.length === 0) return { date: d, state: 'none' };
        const s = getDayHabitSummary(linked, compMap, d, false);
        if (s.totalCount === 0) return { date: d, state: 'unscheduled' };
        if (s.percentage === 100) return { date: d, state: 'all' };
        if (s.percentage > 0) return { date: d, state: 'partial' };
        return { date: d, state: 'miss' };
      });

      const daysLeft = g.target_date ? diffDays(refDate, g.target_date) : null;
      const displayScore = total > 0 ? milestoneProgress : habitConsistency;

      return {
        id: g.id,
        title: g.title,
        status: g.status,
        target_date: g.target_date,
        daysLeft,
        progress: milestoneProgress,
        completedMilestones: done,
        totalMilestones: total,
        linkedHabitsCount: linked.length,
        linkedHabitNames: linked.map((h) => h.name),
        habitConsistency,
        totalHabitReps,
        displayScore,
        last14Days,
      };
    });

    const habitEvaluations = activeHabits
      .filter((h) => h.atomic_version || h.anchor_cue)
      .map((h) => evaluateHabitSystem(h, typeMap.get(h.id) || new Map(), refDate));

    const toMinutes = (hhmm) => {
      const [hh, mm] = String(hhmm).split(':').map(Number);
      return Number.isFinite(hh) && Number.isFinite(mm) ? hh * 60 + mm : null;
    };
    const toHHMM = (mins) => {
      const h = Math.floor(mins / 60);
      const m = Math.round(mins % 60);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    };

    const timeTrackedHabits = activeHabits
      .filter((h) => h.track_time)
      .map((h) => {
        const hTimes = timeMap.get(h.id) || new Map();
        const logs = [];
        for (const d of getDateRangeArray(thirtyDaysAgo, refDate)) {
          const t = hTimes.get(d);
          if (t) {
            const mins = toMinutes(t);
            if (mins !== null) logs.push({ date: d, time: t, minutes: mins });
          }
        }
        const minsList = logs.map((l) => l.minutes);
        const avgTime =
          minsList.length > 0
            ? toHHMM(Math.round(minsList.reduce((a, b) => a + b, 0) / minsList.length))
            : null;
        const earliestTime = minsList.length > 0 ? toHHMM(Math.min(...minsList)) : null;
        const latestTime = minsList.length > 0 ? toHHMM(Math.max(...minsList)) : null;
        const targetMins = h.target_time ? toMinutes(h.target_time) : null;
        const onTimeRate =
          targetMins !== null && logs.length > 0
            ? Math.round((logs.filter((l) => l.minutes <= targetMins).length / logs.length) * 100)
            : null;

        return {
          id: h.id,
          name: h.name,
          target_time: h.target_time || '',
          targetMinutes: targetMins,
          avgTime,
          earliestTime,
          latestTime,
          onTimeRate,
          logs,
        };
      });

    res.json({
      date: refDate,
      overallConsistency,
      todoOnTimeRate,
      bestHabit,
      weakestHabit,
      currentStreak: overallStreak.currentStreak,
      longestStreak: overallStreak.longestStreak,
      tasksCompletedThisWeek: weeklyTasksRow ? weeklyTasksRow.cnt : 0,
      weeklyChart,
      monthlyWeeksChart,
      dailyTrend30,
      consistencyBreakdown,
      habitPerformance,
      habitEvaluations,
      timeTrackedHabits,
      heatmap,
      goals,
    });
  } catch (err) {
    console.error('Analytics error:', err);
    res.status(500).json({ error: 'Failed to load analytics' });
  }
});

module.exports = router;
