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
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function normalizeTimeStr(raw) {
  const s = String(raw || '').trim();
  return TIME_RE.test(s) ? s : '';
}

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

async function getCompletionData(userId) {
  const rows = await db.queryAll(
    'SELECT habit_id, date, completion_type, logged_time FROM habit_completions WHERE user_id = $1 AND completed = 1',
    [userId]
  );
  const compMap = new Map();
  const typeMap = new Map();
  const timeMap = new Map();
  for (const r of rows) {
    if (!compMap.has(r.habit_id)) compMap.set(r.habit_id, new Set());
    compMap.get(r.habit_id).add(r.date);

    if (!typeMap.has(r.habit_id)) typeMap.set(r.habit_id, new Map());
    typeMap.get(r.habit_id).set(r.date, r.completion_type === 'atomic' ? 'atomic' : 'full');

    if (r.logged_time) {
      if (!timeMap.has(r.habit_id)) timeMap.set(r.habit_id, new Map());
      timeMap.get(r.habit_id).set(r.date, r.logged_time);
    }
  }
  return { compMap, typeMap, timeMap };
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

function enrichHabit(
  habit,
  completedSet,
  refDate,
  swapInfo = null,
  typeMapForHabit = null,
  timeMapForHabit = null
) {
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
    completionTypeToday: typeMapForHabit ? typeMapForHabit.get(refDate) || null : null,
    loggedTimeToday: timeMapForHabit ? timeMapForHabit.get(refDate) || null : null,
    hasAtomicConfig: Boolean(habit.atomic_version || habit.anchor_cue),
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
         WHERE h.user_id = $1 ORDER BY h.status ASC, h.sort_order ASC, h.id DESC`
      : `SELECT h.*, g.title AS goal_title FROM habits h
         LEFT JOIN goals g ON g.id = h.goal_id
         WHERE h.user_id = $1 AND h.status = 'active' ORDER BY h.sort_order ASC, h.id DESC`;

    const [habits, { compMap, typeMap, timeMap }, swapMap] = await Promise.all([
      db.queryAll(sql, [req.userId]),
      getCompletionData(req.userId),
      getSwapsForDate(req.userId, refDate),
    ]);

    const enriched = habits.map((h) =>
      enrichHabit(
        h,
        compMap.get(h.id),
        refDate,
        swapMap.get(h.id) || null,
        typeMap.get(h.id),
        timeMap.get(h.id)
      )
    );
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
    const atomicVersion = String(req.body.atomic_version || '').trim();
    const anchorCue = String(req.body.anchor_cue || '').trim();
    const halfLifeDays = Math.min(14, Math.max(1, parseInt(req.body.half_life_days, 10) || 3));
    const anytime = Boolean(req.body.anytime);
    const trackTime = Boolean(req.body.track_time);
    const targetTime = anytime ? '' : normalizeTimeStr(req.body.target_time);
    const targetEndTime = anytime ? '' : normalizeTimeStr(req.body.target_end_time);

    if (!anytime) {
      if (!targetTime || !targetEndTime) {
        return res.status(400).json({ error: 'Start time and end time are required (or check Anytime)' });
      }
      if (targetEndTime <= targetTime) {
        return res.status(400).json({ error: 'End time must be after start time' });
      }
    }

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
      `INSERT INTO habits (user_id, name, description, category, frequency_type, frequency_days, weekly_target, interval_days, monthly_target, goal_id, atomic_version, anchor_cue, half_life_days, track_time, target_time, target_end_time, start_date, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, 'active')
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
        atomicVersion,
        anchorCue,
        halfLifeDays,
        trackTime,
        targetTime,
        targetEndTime,
        startDate,
      ]
    );

    res.status(201).json({ habit: enrichHabit(created, new Set(), startDate) });
  } catch (err) {
    console.error('Create habit error:', err);
    res.status(500).json({ error: 'Failed to create habit' });
  }
});

router.post('/habits/reorder', async (req, res) => {
  try {
    const ids = Array.isArray(req.body.ids)
      ? req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : [];
    if (ids.length === 0) {
      return res.status(400).json({ error: 'ids array is required' });
    }

    const orders = ids.map((_, idx) => idx);
    await db.query(
      `UPDATE habits AS h
       SET sort_order = v.ord, updated_at = NOW()
       FROM UNNEST($1::int[], $2::int[]) AS v(id, ord)
       WHERE h.id = v.id AND h.user_id = $3`,
      [ids, orders, req.userId]
    );

    res.json({ ok: true });
  } catch (err) {
    console.error('Reorder habits error:', err);
    res.status(500).json({ error: 'Failed to reorder habits' });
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

    const atomicVersion =
      req.body.atomic_version !== undefined
        ? String(req.body.atomic_version || '').trim()
        : habit.atomic_version || '';
    const anchorCue =
      req.body.anchor_cue !== undefined
        ? String(req.body.anchor_cue || '').trim()
        : habit.anchor_cue || '';
    const halfLifeDays =
      req.body.half_life_days !== undefined
        ? Math.min(14, Math.max(1, parseInt(req.body.half_life_days, 10) || 3))
        : habit.half_life_days || 3;
    const trackTime =
      req.body.track_time !== undefined ? Boolean(req.body.track_time) : Boolean(habit.track_time);
    const anytime = req.body.anytime !== undefined ? Boolean(req.body.anytime) : false;
    const targetTime = anytime
      ? ''
      : req.body.target_time !== undefined
      ? normalizeTimeStr(req.body.target_time)
      : habit.target_time || '';
    const targetEndTime = anytime
      ? ''
      : req.body.target_end_time !== undefined
      ? normalizeTimeStr(req.body.target_end_time)
      : habit.target_end_time || '';

    if (!anytime && (req.body.target_time !== undefined || req.body.target_end_time !== undefined || req.body.anytime === false)) {
      if (!targetTime || !targetEndTime) {
        return res.status(400).json({ error: 'Start time and end time are required (or check Anytime)' });
      }
      if (targetEndTime <= targetTime) {
        return res.status(400).json({ error: 'End time must be after start time' });
      }
    }

    const updated = await db.queryOne(
      `UPDATE habits
       SET name = $1, description = $2, category = $3, frequency_type = $4, frequency_days = $5,
           weekly_target = $6, interval_days = $7, monthly_target = $8, goal_id = $9,
           atomic_version = $10, anchor_cue = $11, half_life_days = $12,
           track_time = $13, target_time = $14, target_end_time = $15,
           start_date = $16, status = $17, updated_at = NOW()
       WHERE id = $18 AND user_id = $19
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
        atomicVersion,
        anchorCue,
        halfLifeDays,
        trackTime,
        targetTime,
        targetEndTime,
        startDate,
        status,
        habit.id,
        req.userId,
      ]
    );

    const { compMap, typeMap, timeMap } = await getCompletionData(req.userId);
    const refDate = isValidDateStr(req.query.date) ? req.query.date : todayUTC();
    res.json({
      habit: enrichHabit(
        updated,
        compMap.get(habit.id),
        refDate,
        null,
        typeMap.get(habit.id),
        timeMap.get(habit.id)
      ),
    });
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

    const reqType = req.body.completion_type === 'atomic' ? 'atomic' : 'full';
    const hasExplicitType = req.body.completion_type === 'atomic' || req.body.completion_type === 'full';

    let nextCompleted;
    let nextType = reqType;

    if (typeof req.body.completed === 'boolean') {
      nextCompleted = req.body.completed ? 1 : 0;
    } else if (existing && existing.completed === 1) {
      if (hasExplicitType && existing.completion_type !== reqType) {
        // Switching between full and atomic without uncompleting
        nextCompleted = 1;
        nextType = reqType;
      } else {
        nextCompleted = 0;
      }
    } else {
      nextCompleted = 1;
    }

    const loggedTime =
      nextCompleted === 1 && habit.track_time
        ? normalizeTimeStr(req.body.logged_time) || new Date().toISOString().slice(11, 16)
        : null;

    if (existing) {
      await db.query(
        'UPDATE habit_completions SET completed = $1, completion_type = $2, logged_time = $3, completed_at = NOW() WHERE id = $4',
        [nextCompleted, nextType, loggedTime, existing.id]
      );
    } else {
      await db.query(
        'INSERT INTO habit_completions (habit_id, user_id, date, completed, completion_type, logged_time) VALUES ($1, $2, $3, $4, $5, $6)',
        [habit.id, req.userId, dateStr, nextCompleted, nextType, loggedTime]
      );
    }

    const { compMap, typeMap, timeMap } = await getCompletionData(req.userId);
    res.json({
      date: dateStr,
      completed: nextCompleted === 1,
      completion_type: nextCompleted === 1 ? nextType : null,
      logged_time: loggedTime,
      habit: enrichHabit(
        habit,
        compMap.get(habit.id),
        dateStr,
        null,
        typeMap.get(habit.id),
        timeMap.get(habit.id)
      ),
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
    const [rows, { compMap, typeMap, timeMap }] = await Promise.all([
      db.queryAll(
        'SELECT date, completed, completion_type, logged_time FROM habit_completions WHERE habit_id = $1 AND completed = 1 AND date >= $2 ORDER BY date DESC',
        [habit.id, fromDate]
      ),
      getCompletionData(req.userId),
    ]);

    const streaks = computeHabitStreaks(habit, compMap.get(habit.id) || new Set(), refDate);

    res.json({
      habit: enrichHabit(
        habit,
        compMap.get(habit.id),
        refDate,
        null,
        typeMap.get(habit.id),
        timeMap.get(habit.id)
      ),
      streaks,
      completedDates: rows.map((r) => r.date),
    });
  } catch (err) {
    console.error('Habit history error:', err);
    res.status(500).json({ error: 'Failed to load habit history' });
  }
});

module.exports = router;
