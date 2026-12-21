const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { isValidDateStr, todayUTC, addDays, diffDays, getDateRangeArray } = require('../utils/dates');
const {
  isHabitScheduledOnDate,
  computeHabitStreaks,
  computeHabitRate,
} = require('../services/habitStats');

const router = express.Router();
router.use(authMiddleware);

const VALID_CATEGORIES = [
  'Career',
  'Technical Skills',
  'Education',
  'Fitness',
  'Financial',
  'Personal Development',
];
const VALID_STATUSES = ['active', 'completed', 'on_hold'];

async function attachMilestones(goal) {
  const [milestones, linkedHabits] = await Promise.all([
    db.queryAll(
      'SELECT * FROM goal_milestones WHERE goal_id = $1 ORDER BY sort_order ASC, id ASC',
      [goal.id]
    ),
    db.queryAll(
      "SELECT id, name, category, frequency_type, frequency_days, weekly_target, interval_days, monthly_target, start_date FROM habits WHERE goal_id = $1 AND status = 'active' ORDER BY id ASC",
      [goal.id]
    ),
  ]);

  const total = milestones.length;
  const completedCount = milestones.filter((m) => m.completed === 1).length;
  const progress =
    total > 0
      ? Math.round((completedCount / total) * 100)
      : goal.status === 'completed'
      ? 100
      : 0;

  return {
    ...goal,
    milestones: milestones.map((m) => ({ ...m, completed: m.completed === 1 })),
    linkedHabits,
    completedMilestones: completedCount,
    totalMilestones: total,
    progress,
  };
}

router.get('/goals', async (req, res) => {
  try {
    const refDate = isValidDateStr(req.query.date) ? req.query.date : todayUTC();
    const thirtyAgo = addDays(refDate, -29);
    const fourteenAgo = addDays(refDate, -13);
    const sevenAgo = addDays(refDate, -6);

    const [goals, allLinkedHabits, compRows] = await Promise.all([
      db.queryAll(
        `SELECT * FROM goals WHERE user_id = $1
         ORDER BY CASE status WHEN 'active' THEN 1 WHEN 'on_hold' THEN 2 ELSE 3 END, id DESC`,
        [req.userId]
      ),
      db.queryAll(
        "SELECT * FROM habits WHERE user_id = $1 AND goal_id IS NOT NULL AND status = 'active' ORDER BY sort_order ASC, id ASC",
        [req.userId]
      ),
      db.queryAll(
        'SELECT habit_id, date FROM habit_completions WHERE user_id = $1 AND completed = 1',
        [req.userId]
      ),
    ]);

    const compByHabit = new Map();
    for (const r of compRows) {
      if (!compByHabit.has(r.habit_id)) compByHabit.set(r.habit_id, new Set());
      compByHabit.get(r.habit_id).add(r.date);
    }

    const habitsByGoal = new Map();
    for (const h of allLinkedHabits) {
      if (!habitsByGoal.has(h.goal_id)) habitsByGoal.set(h.goal_id, []);
      habitsByGoal.get(h.goal_id).push(h);
    }

    const days14 = getDateRangeArray(fourteenAgo, refDate);
    const days7 = getDateRangeArray(sevenAgo, refDate);

    const enriched = goals.map((g) => {
      const rawHabits = habitsByGoal.get(g.id) || [];
      let totalReps = 0;

      const linkedHabits = rawHabits.map((h) => {
        const set = compByHabit.get(h.id) || new Set();
        totalReps += set.size;
        const rate30 = computeHabitRate(h, set, thirtyAgo, refDate);
        const streaks = computeHabitStreaks(h, set, refDate);
        const last7 = days7.map((d) => ({
          date: d,
          scheduled: isHabitScheduledOnDate(h, d),
          completed: set.has(d),
        }));
        return {
          id: h.id,
          name: h.name,
          frequency_type: h.frequency_type,
          frequency_days: h.frequency_days,
          weekly_target: h.weekly_target,
          interval_days: h.interval_days,
          monthly_target: h.monthly_target,
          rate30: rate30.rate ?? 0,
          currentStreak: streaks.currentStreak,
          last7,
        };
      });

      const heatmap14 = days14.map((d) => {
        let scheduled = 0;
        let completed = 0;
        for (const h of rawHabits) {
          if (h.start_date > d) continue;
          const set = compByHabit.get(h.id) || new Set();
          const done = set.has(d);
          if (h.frequency_type === 'custom_weekly' || h.frequency_type === 'custom_monthly') {
            if (done) {
              scheduled++;
              completed++;
            }
          } else if (isHabitScheduledOnDate(h, d)) {
            scheduled++;
            if (done) completed++;
          }
        }
        return {
          date: d,
          scheduled,
          completed,
          pct: scheduled > 0 ? Math.round((completed / scheduled) * 100) : null,
        };
      });

      const progress =
        g.status === 'completed'
          ? 100
          : linkedHabits.length > 0
          ? Math.round(linkedHabits.reduce((sum, h) => sum + h.rate30, 0) / linkedHabits.length)
          : 0;

      const daysRemaining = g.target_date ? diffDays(refDate, g.target_date) : null;

      return {
        ...g,
        linkedHabits,
        totalReps,
        heatmap14,
        daysRemaining,
        progress,
      };
    });

    res.json({ goals: enriched });
  } catch (err) {
    console.error('Get goals error:', err);
    res.status(500).json({ error: 'Failed to load goals' });
  }
});

router.post('/goals', async (req, res) => {
  try {
    const title = String(req.body.title || '').trim();
    const description = String(req.body.description || '').trim();
    const category = VALID_CATEGORIES.includes(req.body.category) ? req.body.category : 'Career';
    const startDate = isValidDateStr(req.body.start_date) ? req.body.start_date : todayUTC();
    const targetDate = isValidDateStr(req.body.target_date) ? req.body.target_date : null;
    const status = VALID_STATUSES.includes(req.body.status) ? req.body.status : 'active';

    if (!title) return res.status(400).json({ error: 'Goal title is required' });

    const goal = await db.queryOne(
      `INSERT INTO goals (user_id, title, description, category, start_date, target_date, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [req.userId, title, description, category, startDate, targetDate, status]
    );

    res.status(201).json({ goal: await attachMilestones(goal) });
  } catch (err) {
    console.error('Create goal error:', err);
    res.status(500).json({ error: 'Failed to create goal' });
  }
});

router.patch('/goals/:id', async (req, res) => {
  try {
    const goal = await db.queryOne('SELECT * FROM goals WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!goal) return res.status(404).json({ error: 'Goal not found' });

    const title = req.body.title !== undefined ? String(req.body.title).trim() : goal.title;
    if (!title) return res.status(400).json({ error: 'Goal title cannot be empty' });

    const description =
      req.body.description !== undefined ? String(req.body.description).trim() : goal.description;
    const category = VALID_CATEGORIES.includes(req.body.category) ? req.body.category : goal.category;
    const startDate = isValidDateStr(req.body.start_date) ? req.body.start_date : goal.start_date;
    const targetDate =
      req.body.target_date === null || req.body.target_date === ''
        ? null
        : isValidDateStr(req.body.target_date)
        ? req.body.target_date
        : goal.target_date;
    const status = VALID_STATUSES.includes(req.body.status) ? req.body.status : goal.status;

    const updated = await db.queryOne(
      `UPDATE goals
       SET title = $1, description = $2, category = $3, start_date = $4, target_date = $5, status = $6,
           updated_at = NOW()
       WHERE id = $7 AND user_id = $8
       RETURNING *`,
      [title, description, category, startDate, targetDate, status, goal.id, req.userId]
    );

    res.json({ goal: await attachMilestones(updated) });
  } catch (err) {
    console.error('Update goal error:', err);
    res.status(500).json({ error: 'Failed to update goal' });
  }
});

router.delete('/goals/:id', async (req, res) => {
  try {
    const result = await db.query('DELETE FROM goals WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Goal not found' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete goal error:', err);
    res.status(500).json({ error: 'Failed to delete goal' });
  }
});

router.post('/goals/:id/milestones', async (req, res) => {
  try {
    const goal = await db.queryOne('SELECT * FROM goals WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!goal) return res.status(404).json({ error: 'Goal not found' });

    const title = String(req.body.title || '').trim();
    const description = String(req.body.description || '').trim();
    const targetDate = isValidDateStr(req.body.target_date) ? req.body.target_date : null;
    if (!title) return res.status(400).json({ error: 'Milestone title is required' });

    const maxRow = await db.queryOne(
      'SELECT COALESCE(MAX(sort_order), 0) AS m FROM goal_milestones WHERE goal_id = $1',
      [goal.id]
    );

    await db.query(
      `INSERT INTO goal_milestones (goal_id, user_id, title, description, target_date, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [goal.id, req.userId, title, description, targetDate, Number(maxRow.m) + 1]
    );

    res.status(201).json({ goal: await attachMilestones(goal) });
  } catch (err) {
    console.error('Create milestone error:', err);
    res.status(500).json({ error: 'Failed to add milestone' });
  }
});

router.patch('/goals/:id/milestones/:milestoneId', async (req, res) => {
  try {
    const goal = await db.queryOne('SELECT * FROM goals WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!goal) return res.status(404).json({ error: 'Goal not found' });

    const milestone = await db.queryOne(
      'SELECT * FROM goal_milestones WHERE id = $1 AND goal_id = $2 AND user_id = $3',
      [req.params.milestoneId, goal.id, req.userId]
    );
    if (!milestone) return res.status(404).json({ error: 'Milestone not found' });

    const title = req.body.title !== undefined ? String(req.body.title).trim() : milestone.title;
    if (!title) return res.status(400).json({ error: 'Milestone title cannot be empty' });

    const description =
      req.body.description !== undefined
        ? String(req.body.description).trim()
        : milestone.description;
    const targetDate =
      req.body.target_date === null || req.body.target_date === ''
        ? null
        : isValidDateStr(req.body.target_date)
        ? req.body.target_date
        : milestone.target_date;
    const completed =
      typeof req.body.completed === 'boolean'
        ? req.body.completed
          ? 1
          : 0
        : milestone.completed;
    const completedAt =
      completed === 1
        ? milestone.completed === 1
          ? milestone.completed_at
          : new Date().toISOString()
        : null;

    await db.query(
      `UPDATE goal_milestones
       SET title = $1, description = $2, target_date = $3, completed = $4, completed_at = $5
       WHERE id = $6 AND goal_id = $7`,
      [title, description, targetDate, completed, completedAt, milestone.id, goal.id]
    );

    res.json({ goal: await attachMilestones(goal) });
  } catch (err) {
    console.error('Update milestone error:', err);
    res.status(500).json({ error: 'Failed to update milestone' });
  }
});

router.delete('/goals/:id/milestones/:milestoneId', async (req, res) => {
  try {
    const goal = await db.queryOne('SELECT * FROM goals WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!goal) return res.status(404).json({ error: 'Goal not found' });

    const result = await db.query(
      'DELETE FROM goal_milestones WHERE id = $1 AND goal_id = $2 AND user_id = $3',
      [req.params.milestoneId, goal.id, req.userId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Milestone not found' });

    res.json({ goal: await attachMilestones(goal) });
  } catch (err) {
    console.error('Delete milestone error:', err);
    res.status(500).json({ error: 'Failed to delete milestone' });
  }
});

module.exports = router;
