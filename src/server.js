const path = require('node:path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');

const authRoutes = require('./routes/auth');
const habitRoutes = require('./routes/habits');
const taskRoutes = require('./routes/tasks');
const goalRoutes = require('./routes/goals');
const dashboardRoutes = require('./routes/dashboard');

const app = express();
const PORT = process.env.PORT || 3456;

app.use(
  helmet({
    contentSecurityPolicy: false,
    hsts: false,
    crossOriginOpenerPolicy: false,
    originAgentCluster: false,
  })
);
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    app: 'COMEBACK',
    dbConfigured: Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', authRoutes);
app.use('/api', habitRoutes);
app.use('/api', taskRoutes);
app.use('/api', goalRoutes);
app.use('/api', dashboardRoutes);

const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

// Fallback to index.html for client-side routes
app.use((req, res) => {
  if (req.path.startsWith('/api')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.join(publicDir, 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`COMEBACK server running at http://localhost:${PORT}`);
  });
}

module.exports = app;
