const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { signToken, authMiddleware } = require('../middleware/auth');

const router = express.Router();

function publicUser(row) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    timezone: row.timezone,
    created_at: row.created_at,
  };
}

router.post('/auth/register', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const name = String(req.body.name || '').trim();
    const password = String(req.body.password || '');
    const timezone = String(req.body.timezone || 'UTC').trim() || 'UTC';

    if (!email || !email.includes('@')) {
      return res.status(400).json({ error: 'Valid email is required' });
    }
    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }

    const existing = await db.queryOne('SELECT id FROM users WHERE email = $1', [email]);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await db.queryOne(
      'INSERT INTO users (email, name, password_hash, timezone) VALUES ($1, $2, $3, $4) RETURNING *',
      [email, name, passwordHash, timezone]
    );

    const token = signToken(user);
    res.status(201).json({ token, user: publicUser(user) });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Failed to create account' });
  }
});

router.post('/auth/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const user = await db.queryOne('SELECT * FROM users WHERE email = $1', [email]);
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Failed to sign in' });
  }
});

router.get('/auth/me', authMiddleware, async (req, res) => {
  try {
    const user = await db.queryOne('SELECT * FROM users WHERE id = $1', [req.userId]);
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ user: publicUser(user) });
  } catch (err) {
    console.error('Me error:', err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

router.patch('/auth/me', authMiddleware, async (req, res) => {
  try {
    const user = await db.queryOne('SELECT * FROM users WHERE id = $1', [req.userId]);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const name = req.body.name !== undefined ? String(req.body.name).trim() : user.name;
    const timezone = req.body.timezone !== undefined ? String(req.body.timezone).trim() : user.timezone;

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Name must be at least 2 characters' });
    }

    let passwordHash = user.password_hash;
    if (req.body.newPassword) {
      const currentPassword = String(req.body.currentPassword || '');
      const ok = await bcrypt.compare(currentPassword, user.password_hash);
      if (!ok) {
        return res.status(400).json({ error: 'Current password is incorrect' });
      }
      if (String(req.body.newPassword).length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters' });
      }
      passwordHash = await bcrypt.hash(String(req.body.newPassword), 10);
    }

    const updated = await db.queryOne(
      'UPDATE users SET name = $1, timezone = $2, password_hash = $3 WHERE id = $4 RETURNING *',
      [name, timezone || 'UTC', passwordHash, req.userId]
    );

    res.json({ user: publicUser(updated) });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

router.get('/export', authMiddleware, async (req, res) => {
  try {
    const [user, habits, completions, tasks, goals, milestones] = await Promise.all([
      db.queryOne('SELECT id, email, name, timezone, created_at FROM users WHERE id = $1', [req.userId]),
      db.queryAll('SELECT * FROM habits WHERE user_id = $1', [req.userId]),
      db.queryAll('SELECT * FROM habit_completions WHERE user_id = $1', [req.userId]),
      db.queryAll('SELECT * FROM tasks WHERE user_id = $1', [req.userId]),
      db.queryAll('SELECT * FROM goals WHERE user_id = $1', [req.userId]),
      db.queryAll('SELECT * FROM goal_milestones WHERE user_id = $1', [req.userId]),
    ]);

    res.json({
      exported_at: new Date().toISOString(),
      user,
      habits,
      habit_completions: completions,
      tasks,
      goals,
      goal_milestones: milestones,
    });
  } catch (err) {
    console.error('Export error:', err);
    res.status(500).json({ error: 'Failed to export data' });
  }
});

module.exports = router;
