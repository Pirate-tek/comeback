const express = require('express');
const db = require('../db');
const { authMiddleware } = require('../middleware/auth');
const { isValidDateStr, todayUTC } = require('../utils/dates');

const router = express.Router();
router.use(authMiddleware);

const VALID_PRIORITIES = ['high', 'medium', 'low'];
const VALID_STATUSES = ['pending', 'completed', 'skipped'];

router.get('/tasks', async (req, res) => {
  try {
    const refDate = isValidDateStr(req.query.date) ? req.query.date : todayUTC();
    const statusFilter = VALID_STATUSES.includes(req.query.status) ? req.query.status : null;

    const sql = statusFilter
      ? `SELECT * FROM tasks WHERE user_id = $1 AND status = $2
         ORDER BY due_date ASC NULLS LAST, CASE priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, id DESC`
      : `SELECT * FROM tasks WHERE user_id = $1
         ORDER BY CASE status WHEN 'pending' THEN 1 WHEN 'skipped' THEN 2 ELSE 3 END,
                  due_date ASC NULLS LAST,
                  CASE priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, id DESC`;

    const tasks = statusFilter
      ? await db.queryAll(sql, [req.userId, statusFilter])
      : await db.queryAll(sql, [req.userId]);

    res.json({ date: refDate, tasks });
  } catch (err) {
    console.error('Get tasks error:', err);
    res.status(500).json({ error: 'Failed to load tasks' });
  }
});

router.post('/tasks', async (req, res) => {
  try {
    const title = String(req.body.title || '').trim();
    const description = String(req.body.description || '').trim();
    const priority = VALID_PRIORITIES.includes(req.body.priority) ? req.body.priority : 'medium';
    const dueDate =
      req.body.due_date === null || req.body.due_date === ''
        ? null
        : isValidDateStr(req.body.due_date)
        ? req.body.due_date
        : todayUTC();
    const category = String(req.body.category || 'General').trim() || 'General';

    if (!title) {
      return res.status(400).json({ error: 'Task title is required' });
    }

    const task = await db.queryOne(
      `INSERT INTO tasks (user_id, title, description, priority, due_date, category, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending')
       RETURNING *`,
      [req.userId, title, description, priority, dueDate, category]
    );

    res.status(201).json({ task });
  } catch (err) {
    console.error('Create task error:', err);
    res.status(500).json({ error: 'Failed to create task' });
  }
});

router.patch('/tasks/:id', async (req, res) => {
  try {
    const task = await db.queryOne('SELECT * FROM tasks WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const title = req.body.title !== undefined ? String(req.body.title).trim() : task.title;
    if (!title) return res.status(400).json({ error: 'Task title cannot be empty' });

    const description =
      req.body.description !== undefined ? String(req.body.description).trim() : task.description;
    const priority = VALID_PRIORITIES.includes(req.body.priority)
      ? req.body.priority
      : task.priority;
    const dueDate =
      req.body.due_date === null || req.body.due_date === ''
        ? null
        : isValidDateStr(req.body.due_date)
        ? req.body.due_date
        : task.due_date;
    const category =
      req.body.category !== undefined
        ? String(req.body.category).trim() || 'General'
        : task.category;
    const status = VALID_STATUSES.includes(req.body.status) ? req.body.status : task.status;

    const completedAt =
      status === 'completed'
        ? task.status === 'completed'
          ? task.completed_at
          : new Date().toISOString()
        : null;

    const completedDate =
      status === 'completed'
        ? isValidDateStr(req.body.completed_date)
          ? req.body.completed_date
          : task.status === 'completed'
          ? task.completed_date
          : todayUTC()
        : null;

    const updated = await db.queryOne(
      `UPDATE tasks
       SET title = $1, description = $2, priority = $3, due_date = $4, category = $5, status = $6,
           completed_at = $7, completed_date = $8, updated_at = NOW()
       WHERE id = $9 AND user_id = $10
       RETURNING *`,
      [
        title,
        description,
        priority,
        dueDate,
        category,
        status,
        completedAt,
        completedDate,
        task.id,
        req.userId,
      ]
    );

    // Sync any habit swaps referencing this ToDo
    const swaps = await db.queryAll(
      'SELECT habit_id, date FROM habit_swaps WHERE task_id = $1 AND user_id = $2',
      [task.id, req.userId]
    );
    const compVal = status === 'completed' ? 1 : 0;
    for (const sw of swaps) {
      await db.query(
        `INSERT INTO habit_completions (habit_id, user_id, date, completed)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (habit_id, date)
         DO UPDATE SET completed = $4, completed_at = NOW()`,
        [sw.habit_id, req.userId, sw.date, compVal]
      );
    }

    res.json({ task: updated });
  } catch (err) {
    console.error('Update task error:', err);
    res.status(500).json({ error: 'Failed to update task' });
  }
});

router.post('/tasks/:id/skip', async (req, res) => {
  try {
    const task = await db.queryOne('SELECT * FROM tasks WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (!task) return res.status(404).json({ error: 'Task not found' });

    const mode = req.body.mode === 'swap' ? 'swap' : 'skip';
    const refDate = isValidDateStr(req.body.date) ? req.body.date : todayUTC();
    const targetDate = task.due_date || refDate;

    if (mode === 'skip') {
      const updated = await db.queryOne(
        `UPDATE tasks
         SET status = 'skipped', completed_at = NULL, completed_date = NULL, updated_at = NOW()
         WHERE id = $1 AND user_id = $2
         RETURNING *`,
        [task.id, req.userId]
      );
      return res.json({ mode: 'skip', task: updated });
    }

    // mode === 'swap': reschedule this ToDo to an unknown date (due_date = NULL)
    // and ensure a replacement ToDo is scheduled for targetDate
    let replacement = null;
    if (req.body.replacement_task_id) {
      const repId = parseInt(req.body.replacement_task_id, 10);
      replacement = await db.queryOne('SELECT * FROM tasks WHERE id = $1 AND user_id = $2', [
        repId,
        req.userId,
      ]);
      if (!replacement) return res.status(404).json({ error: 'Replacement ToDo not found' });
      if (!replacement.due_date) {
        replacement = await db.queryOne(
          'UPDATE tasks SET due_date = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
          [targetDate, replacement.id]
        );
      }
    } else if (req.body.replacement_title && String(req.body.replacement_title).trim()) {
      const repTitle = String(req.body.replacement_title).trim();
      const repPriority = VALID_PRIORITIES.includes(req.body.replacement_priority)
        ? req.body.replacement_priority
        : task.priority;
      replacement = await db.queryOne(
        `INSERT INTO tasks (user_id, title, description, priority, due_date, category, status)
         VALUES ($1, $2, '', $3, $4, 'General', 'pending')
         RETURNING *`,
        [req.userId, repTitle, repPriority, targetDate]
      );
    } else {
      return res.status(400).json({ error: 'Select an existing ToDo or enter a new ToDo title to swap' });
    }

    const updated = await db.queryOne(
      `UPDATE tasks
       SET due_date = NULL, status = 'pending', completed_at = NULL, completed_date = NULL, updated_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING *`,
      [task.id, req.userId]
    );

    res.json({ mode: 'swap', task: updated, replacement });
  } catch (err) {
    console.error('Skip task error:', err);
    res.status(500).json({ error: 'Failed to skip or swap ToDo' });
  }
});

router.delete('/tasks/:id', async (req, res) => {
  try {
    const result = await db.query('DELETE FROM tasks WHERE id = $1 AND user_id = $2', [
      req.params.id,
      req.userId,
    ]);
    if (result.rowCount === 0) return res.status(404).json({ error: 'Task not found' });
    res.json({ deleted: true });
  } catch (err) {
    console.error('Delete task error:', err);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

module.exports = router;
