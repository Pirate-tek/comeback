const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;

const pool = new Pool({
  connectionString,
  max: 3,
  idleTimeoutMillis: 10000,
  ssl:
    connectionString && !connectionString.includes('localhost') && !connectionString.includes('127.0.0.1')
      ? { rejectUnauthorized: false }
      : false,
});

let schemaReadyPromise = null;

async function ensureSchema() {
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is not set');
  }
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const check = await pool.query(
        `SELECT 1 FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'habits' AND column_name = 'target_end_time'
         LIMIT 1`
      );
      if (check.rowCount > 0) return;
      await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        timezone TEXT NOT NULL DEFAULT 'UTC',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS habits (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'General',
        frequency_type TEXT NOT NULL CHECK (frequency_type IN ('daily', 'weekdays', 'custom_weekly', 'every_n_days', 'custom_monthly')),
        frequency_days TEXT NOT NULL DEFAULT '[]',
        weekly_target INTEGER NOT NULL DEFAULT 7,
        interval_days INTEGER NOT NULL DEFAULT 2,
        monthly_target INTEGER NOT NULL DEFAULT 10,
        goal_id INTEGER,
        atomic_version TEXT NOT NULL DEFAULT '',
        anchor_cue TEXT NOT NULL DEFAULT '',
        half_life_days INTEGER NOT NULL DEFAULT 3,
        track_time BOOLEAN NOT NULL DEFAULT FALSE,
        target_time TEXT NOT NULL DEFAULT '',
        target_end_time TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        start_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS habit_completions (
        id SERIAL PRIMARY KEY,
        habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        completed INTEGER NOT NULL DEFAULT 1 CHECK (completed IN (0, 1)),
        completion_type TEXT NOT NULL DEFAULT 'full' CHECK (completion_type IN ('full', 'atomic')),
        logged_time TEXT,
        completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (habit_id, date)
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
        due_date TEXT,
        category TEXT NOT NULL DEFAULT 'General',
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'skipped')),
        completed_date TEXT,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS goals (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'Career',
        start_date TEXT NOT NULL,
        target_date TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'on_hold')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS goal_milestones (
        id SERIAL PRIMARY KEY,
        goal_id INTEGER NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        target_date TEXT,
        completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
        completed_at TIMESTAMPTZ,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS habit_swaps (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        habit_id INTEGER NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
        task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
        date TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (habit_id, date)
      );

      CREATE INDEX IF NOT EXISTS idx_habits_user ON habits(user_id, status);
      CREATE INDEX IF NOT EXISTS idx_completions_user_date ON habit_completions(user_id, date);
      CREATE INDEX IF NOT EXISTS idx_completions_habit_date ON habit_completions(habit_id, date);
      CREATE INDEX IF NOT EXISTS idx_tasks_user_due ON tasks(user_id, due_date, status);
      CREATE INDEX IF NOT EXISTS idx_goals_user ON goals(user_id, status);
      CREATE INDEX IF NOT EXISTS idx_milestones_goal ON goal_milestones(goal_id);

      ALTER TABLE habits ADD COLUMN IF NOT EXISTS interval_days INTEGER NOT NULL DEFAULT 2;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS completed_date TEXT;
      ALTER TABLE tasks ALTER COLUMN due_date DROP NOT NULL;
      ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_status_check;
      ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
        CHECK (status IN ('pending', 'completed', 'skipped'));
      ALTER TABLE habits ADD COLUMN IF NOT EXISTS monthly_target INTEGER NOT NULL DEFAULT 10;
      ALTER TABLE habits ADD COLUMN IF NOT EXISTS goal_id INTEGER REFERENCES goals(id) ON DELETE SET NULL;
      ALTER TABLE habits ADD COLUMN IF NOT EXISTS atomic_version TEXT NOT NULL DEFAULT '';
      ALTER TABLE habits ADD COLUMN IF NOT EXISTS anchor_cue TEXT NOT NULL DEFAULT '';
      ALTER TABLE habits ADD COLUMN IF NOT EXISTS half_life_days INTEGER NOT NULL DEFAULT 3;
      ALTER TABLE habits ADD COLUMN IF NOT EXISTS track_time BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE habits ADD COLUMN IF NOT EXISTS target_time TEXT NOT NULL DEFAULT '';
      ALTER TABLE habits ADD COLUMN IF NOT EXISTS target_end_time TEXT NOT NULL DEFAULT '';
      ALTER TABLE habits ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE habit_completions ADD COLUMN IF NOT EXISTS completion_type TEXT NOT NULL DEFAULT 'full';
      ALTER TABLE habit_completions ADD COLUMN IF NOT EXISTS logged_time TEXT;
      ALTER TABLE habits DROP CONSTRAINT IF EXISTS habits_frequency_type_check;
      ALTER TABLE habits ADD CONSTRAINT habits_frequency_type_check
        CHECK (frequency_type IN ('daily', 'weekdays', 'custom_weekly', 'every_n_days', 'custom_monthly'));
      CREATE INDEX IF NOT EXISTS idx_habits_goal ON habits(goal_id);
    `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

async function query(text, params = []) {
  await ensureSchema();
  return pool.query(text, params);
}

async function queryOne(text, params = []) {
  const res = await query(text, params);
  return res.rows[0] || null;
}

async function queryAll(text, params = []) {
  const res = await query(text, params);
  return res.rows;
}

module.exports = { pool, ensureSchema, query, queryOne, queryAll };
