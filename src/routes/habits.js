const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');
const {
  isValidDateStr,
  todayUTC,
  getWeekRange,
  getMonthRange,
  addDays,
} = require('../utils/dates');
const {
  parseFrequencyDays,
  isHabitScheduledOnDate,
  computeHabitStreaks,
  computeHabitRate,
} = require('../services/habitStats');

const router = express.Router();
router.use(authMiddleware);

const VALID_FREQ = ['daily', 'weekdays', 'custom_weekly', 'every_n_days', 'custom_monthly'];

function normalizeCategory(raw) {
  const s = String(raw || '').trim();
  return s ? s.slice(0, 50) : 'General';
}

async function resolveGoalId(rawGoalId, userId) {
  if (rawGoalId === null || rawGoalId === undefined || rawGoalId === '') return null;
  const gid = parseInt(rawGoalId, 10);
  if (!Number.isInteger(gid) || gid <= 0) return null;
  const goal = await db.queryOne('SELECT id FROM goals WHERE id = $1 AND user_id = $2', [gid, userId]);
  return goal ? goal.id : null;
}

async function getCompletionsMap(userId) {
  const rows = await db.queryAll(
    'SELECT habit_id, date FROM habit_completions WHERE user_id = $1 AND completed = 1',
    [userId]
  );
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.habit_id)) map.set(r.habit_id, new Set());
    map.get(r.habit_id).add(r.date);
  }
  return map;
}

async function getSwapsForDate(userId, dateStr) {
  const rows = await db.queryAll(
    `SELECT hs.habit_id, hs.task_id, t.title, t.status
     FROM habit_swaps hs
     JOIN tasks t ON t.id = hs.task_id
     WHERE hs.user_id = $1 AND hs.date = $2`,
    [userId, dateStr]
  );
  const map = new Map();
  for (const r of rows) {
    map.set(r.habit_id, { id: r.task_id, title: r.title, status: r.status });
  }
  return map;
}

function enrichHabit(habit, completedSet, refDate, swapInfo = null) {
  const set = completedSet || new Set();
  const streaks = computeHabitStreaks(habit, set, refDate);
  const week = getWeekRange(refDate);
  const month = getMonthRange(refDate.slice(0, 7));

  const weekly = computeHabitRate(habit, set, week.start, refDate);
  const monthly = computeHabitRate(habit, set, month.start, refDate);

  return {
    ...habit,
    frequency_days: parseFrequencyDays(habit),
    scheduledToday: isHabitScheduledOnDate(habit, refDate),
    completedToday: set.has(refDate),
    currentStreak: streaks.currentStreak,
    longestStreak: streaks.longestStreak,
    weeklyRate: weekly.rate,
    weeklyCompleted: weekly.completed,
    weeklyScheduled: weekly.scheduled,
    monthlyRate: monthly.rate,
    swappedTask: swapInfo,
  };
}

router.get('/habits', async (req, res) => {
  try {
    const refDate = isValidDateStr(req.query.date) ? req.query.date : todayUTC();
    const includeArchived = req.query.includeArchived === 'true';

    const sql = includeArchived
      ? `SELECT h.*, g.title AS goal_title FROM habits h
         LEFT JOIN goals g ON g.id = h.goal_id
         WHERE h.user_id = $1 ORDER BY h.status ASC, h.id DESC`
      : `SELECT h.*, g.title AS goal_title FROM habits h
         LEFT JOIN goals g ON g.id = h.goal_id
         WHERE h.user_id = $1 AND h.status = 'active' ORDER BY h.id DESC`;

    const [habits, compMap, swapMap] = await Promise.all([
      db.queryAll(sql, [req.userId]),
      getCompletionsMap(req.userId),
      getSwapsForDate(req.userId, refDate),
    ]);

    const enriched = habits.map((h) => enrichHabit(h, compMap.get(h.id), refDate, swapMap.get(h.id) || null));
    res.json({ date: refDate, habits: enriched });
  } catch (err) {
    console.error('Get habits error:', err);
    res.status(500).json({ error: 'Failed to load habits' });
  }
});

router.post('/habits', async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const category = normalizeCategory(req.body.category);
    const frequencyType = VALID_FREQ.includes(req.body.frequency_type)
      ? req.body.frequency_type
      : 'daily';
    const startDate = isValidDateStr(req.body.start_date) ? req.body.start_date : todayUTC();
    const goalId = await resolveGoalId(req.body.goal_id, req.userId);

    if (!name) {
      return res.status(400).json({ error: 'Habit name is required' });
    }

    let frequencyDays = [];
    let weeklyTarget = 7;
    let intervalDays = 2;
    let monthlyTarget = 10;

    if (frequencyType === 'weekdays') {
      const raw = Array.isArray(req.body.frequency_days) ? req.body.frequency_days : [1, 2, 3, 4, 5];
      frequencyDays = [
        ...new Set(raw.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)),
      ].sort();
      if (frequencyDays.length === 0) {
        return res.status(400).json({ error: 'Select at least one weekday' });
      }
      weeklyTarget = frequencyDays.length;
    } else if (frequencyType === 'custom_weekly') {
      weeklyTarget = Math.min(7, Math.max(1, parseInt(req.body.weekly_target, 10) || 3));
    } else if (frequencyType === 'every_n_days') {
      intervalDays = Math.min(30, Math.max(2, parseInt(req.body.interval_days, 10) || 2));
    } else if (frequencyType === 'custom_monthly') {
      monthlyTarget = Math.min(31, Math.max(1, parseInt(req.body.monthly_target, 10) || 10));
    }

    const created = await db.queryOne(
      `INSERT INTO habits (user_id, name, description, category, frequency_type, frequency_days, weekly_target, interval_days, monthly_target, goal_id, start_date, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'active')
       RETURNING *`,
      [
        req.userId,
        name,
        description,
        category,
        frequencyType,
        JSON.stringify(frequencyDays),
        weeklyTarget,
        intervalDays,
        monthlyTarget,
        goalId,
        startDate,
      ]
    );

    res.status(201).json({ habit: enrichHabit(created, new Set(), startDate) });
  } catch (err) {
    console.error('Create habit error:', err);
    res.status(500).json({ error: 'Failed to create habit' });
  }
});

router.patch('/habits/:id', async (req, res) => {
  try {
    const habit = await db.queryOne('SELECT * FROM habits WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!habit) return res.status(404).json({ error: 'Habit not found' });

    const name = req.body.name !== undefined ? String(req.body.name).trim() : habit.name;
    if (!name) return res.status(400).json({ error: 'Habit name cannot be empty' });

    const description =
      req.body.description !== undefined ? String(req.body.description).trim() : habit.description;
    const category =
      req.body.category !== undefined ? normalizeCategory(req.body.category) : habit.category;
    const frequencyType = VALID_FREQ.includes(req.body.frequency_type)
      ? req.body.frequency_type
      : habit.frequency_type;
    const startDate = isValidDateStr(req.body.start_date) ? req.body.start_date : habit.start_date;
    const status =
      req.body.status === 'active' || req.body.status === 'archived'
        ? req.body.status
        : habit.status;
    const goalId =
      req.body.goal_id !== undefined
        ? await resolveGoalId(req.body.goal_id, req.userId)
        : habit.goal_id;

    let frequencyDays = parseFrequencyDays(habit);
    let weeklyTarget = habit.weekly_target;
    let intervalDays = habit.interval_days || 2;
    let monthlyTarget = habit.monthly_target || 10;

    if (frequencyType === 'weekdays') {
      if (Array.isArray(req.body.frequency_days)) {
        frequencyDays = [
          ...new Set(
            req.body.frequency_days
              .map(Number)
              .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
          ),
        ].sort();
      }
      if (frequencyDays.length === 0) {
        return res.status(400).json({ error: 'Select at least one weekday' });
      }
      weeklyTarget = frequencyDays.length;
    } else if (frequencyType === 'custom_weekly') {
      frequencyDays = [];
      weeklyTarget = Math.min(
        7,
        Math.max(1, parseInt(req.body.weekly_target, 10) || habit.weekly_target || 3)
      );
    } else if (frequencyType === 'every_n_days') {
      frequencyDays = [];
      intervalDays = Math.min(
        30,
        Math.max(2, parseInt(req.body.interval_days, 10) || habit.interval_days || 2)
      );
    } else if (frequencyType === 'custom_monthly') {
      frequencyDays = [];
      monthlyTarget = Math.min(
        31,
        Math.max(1, parseInt(req.body.monthly_target, 10) || habit.monthly_target || 10)
      );
    } else {
      frequencyDays = [];
      weeklyTarget = 7;
    }

    const updated = await db.queryOne(
      `UPDATE habits
       SET name = $1, description = $2, category = $3, frequency_type = $4, frequency_days = $5,
           weekly_target = $6, interval_days = $7, monthly_target = $8, goal_id = $9,
           start_date = $10, status = $11, updated_at = NOW()
       WHERE id = $12 AND user_id = $13
       RETURNING *`,
      [
        name,
        description,
        category,
        frequencyType,
        JSON.stringify(frequencyDays),
        weeklyTarget,
        intervalDays,
        monthlyTarget,
        goalId,
        startDate,
        status,
        habit.id,
        req.userId,
      ]
    );

    const compMap = await getCompletionsMap(req.userId);
    const refDate = isValidDateStr(req.query.date) ? req.query.date : todayUTC();
    res.json({ habit: enrichHabit(updated, compMap.get(habit.id), refDate) });
  } catch (err) {
    console.error('Update habit error:', err);
    res.status(500).json({ error: 'Failed to update habit' });
  }
});

router.delete('/habits/:id', async (req, res) => {
  try {
    const result = await db.query('DELETE FROM habits WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Habit not found' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete habit error:', err);
    res.status(500).json({ error: 'Failed to delete habit' });
  }
});

router.post('/habits/:id/toggle', async (req, res) => {
  try {
    const habit = await db.queryOne('SELECT * FROM habits WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!habit) return res.status(404).json({ error: 'Habit not found' });

    const dateStr = isValidDateStr(req.body.date) ? req.body.date : todayUTC();
    if (dateStr < habit.start_date) {
      return res.status(400).json({ error: 'Cannot complete a habit before its start date' });
    }

    const existing = await db.queryOne(
      'SELECT * FROM habit_completions WHERE habit_id = $1 AND date = $2',
      [habit.id, dateStr]
    );

    const nextCompleted =
      typeof req.body.completed === 'boolean'
        ? req.body.completed
          ? 1
          : 0
        : existing && existing.completed === 1
        ? 0
        : 1;

    if (existing) {
      await db.query(
        'UPDATE habit_completions SET completed = $1, completed_at = NOW() WHERE id = $2',
        [nextCompleted, existing.id]
      );
    } else {
      await db.query(
        'INSERT INTO habit_completions (habit_id, user_id, date, completed) VALUES ($1, $2, $3, $4)',
        [habit.id, req.userId, dateStr, nextCompleted]
      );
    }

    const compMap = await getCompletionsMap(req.userId);
    res.json({
      date: dateStr,
      completed: nextCompleted === 1,
      habit: enrichHabit(habit, compMap.get(habit.id), dateStr),
    });
  } catch (err) {
    console.error('Toggle habit error:', err);
    res.status(500).json({ error: 'Failed to toggle habit' });
  }
});

router.post('/habits/:id/swap', async (req, res) => {
  try {
    const habit = await db.queryOne('SELECT * FROM habits WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!habit) return res.status(404).json({ error: 'Habit not found' });

    const dateStr = isValidDateStr(req.body.date) ? req.body.date : todayUTC();
    const taskId = req.body.task_id ? parseInt(req.body.task_id, 10) : null;

    if (!taskId) {
      await db.query('DELETE FROM habit_swaps WHERE habit_id = $1 AND date = $2 AND user_id = $3', [
        habit.id,
        dateStr,
        req.userId,
      ]);
      return res.json({ date: dateStr, swappedTask: null });
    }

    const task = await db.queryOne('SELECT * FROM tasks WHERE id = $1 AND user_id = $2', [
      taskId,
      req.userId,
    ]);
    if (!task) return res.status(404).json({ error: 'ToDo item not found' });

    await db.query(
      `INSERT INTO habit_swaps (user_id, habit_id, task_id, date)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (habit_id, date)
       DO UPDATE SET task_id = EXCLUDED.task_id`,
      [req.userId, habit.id, task.id, dateStr]
    );

    if (task.status === 'completed') {
      await db.query(
        `INSERT INTO habit_completions (habit_id, user_id, date, completed)
         VALUES ($1, $2, $3, 1)
         ON CONFLICT (habit_id, date)
         DO UPDATE SET completed = 1, completed_at = NOW()`,
        [habit.id, req.userId, dateStr]
      );
    }

    res.json({
      date: dateStr,
      swappedTask: { id: task.id, title: task.title, status: task.status },
    });
  } catch (err) {
    console.error('Swap habit error:', err);
    res.status(500).json({ error: 'Failed to swap habit' });
  }
});

router.get('/habits/:id/history', async (req, res) => {
  try {
    const habit = await db.queryOne('SELECT * FROM habits WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!habit) return res.status(404).json({ error: 'Habit not found' });

    const refDate = isValidDateStr(req.query.date) ? req.query.date : todayUTC();
    const fromDate = addDays(refDate, -59);
    const [rows, compMap] = await Promise.all([
      db.queryAll(
        'SELECT date, completed FROM habit_completions WHERE habit_id = $1 AND completed = 1 AND date >= $2 ORDER BY date DESC',
        [habit.id, fromDate]
      ),
      getCompletionsMap(req.userId),
    ]);

    const streaks = computeHabitStreaks(habit, compMap.get(habit.id) || new Set(), refDate);

    res.json({
      habit: enrichHabit(habit, compMap.get(habit.id), refDate),
      streaks,
      completedDates: rows.map((r) => r.date),
    });
  } catch (err) {
    console.error('Habit history error:', err);
    res.status(500).json({ error: 'Failed to load habit history' });
  }
});

module.exports = router;
