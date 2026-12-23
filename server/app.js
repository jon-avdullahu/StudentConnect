const path = require('path');
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const { authMiddleware } = require('./middleware/auth');
const { isDbReady, pingDb } = require('./db');

function maintenanceEnabled() {
  if (process.env.NODE_ENV === 'test') return false;
  const v = String(process.env.MAINTENANCE_MODE || '').toLowerCase().trim();
  return v === '1' || v === 'true' || v === 'yes';
}

function createApp() {
  const app = express();

  // Render (and most PaaS) put a reverse proxy in front of the app. Trusting it
  // lets express-rate-limit see real client IPs and lets req.protocol report
  // 'https' correctly behind the proxy.
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins.length > 0 ? allowedOrigins : true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  // Flip MAINTENANCE_MODE=true in Render to reject traffic without deleting the service.
  // /healthz stays 200 so the platform health check still passes. OPTIONS is allowed so
  // browsers can surface the 503 on the follow-up request cleanly.
  app.use((req, res, next) => {
    if (!maintenanceEnabled()) return next();
    if (req.method === 'OPTIONS') return next();
    if (req.path === '/healthz') return next();
    res.set('Retry-After', '3600');
    res.status(503).json({ error: 'Service temporarily unavailable.', maintenance: true });
  });

  // Serve uploaded photos from an absolute path so the server works regardless
  // of the cwd it was launched from. NOTE: on Render's free plan the disk is
  // ephemeral — uploads are wiped on restart. Use object storage in production.
  app.use(
    '/uploads',
    express.static(path.join(__dirname, 'uploads'), {
      // Allow <img crossorigin> tags from the client domain to fetch these.
      setHeaders(res) {
        res.set('Access-Control-Allow-Origin', '*');
        res.set('Cache-Control', 'public, max-age=86400');
      },
    })
  );

  if (process.env.NODE_ENV !== 'test') {
    const apiLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: Number(process.env.API_RATE_LIMIT_MAX) || 400,
      message: { error: 'Too many requests, please try again later.' },
      standardHeaders: true,
      legacyHeaders: false,
    });
    app.use('/api/', apiLimiter);
  }

  app.get('/', (_req, res) => {
    res.json({ message: 'StudentConnect API is running' });
  });

  // 503 while the database is unreachable, so a deploy with a broken
  // DATABASE_URL fails Render's health check instead of going live.
  app.get('/healthz', async (_req, res) => {
    const database = isDbReady() && (await pingDb());
    res.status(database ? 200 : 503).json({
      status: database ? 'ok' : 'unavailable',
      database,
      uptime: process.uptime(),
    });
  });

  // Until the schema is initialised, answer API calls immediately with a
  // clear error rather than letting them hang on the connection pool.
  app.use('/api', (_req, res, next) => {
    if (isDbReady()) return next();
    res.set('Retry-After', '30');
    res.status(503).json({ error: 'Database unavailable. Please try again shortly.' });
  });

  app.use('/api/auth', require('./routes/auth'));
  app.use('/api/listings', require('./routes/listings'));
  app.use('/api/messages', require('./routes/messages'));
  app.use('/api/reports', require('./routes/reports'));
  app.use('/api/me/profile', require('./routes/profile'));
  app.use('/api/students', require('./routes/students'));
  app.use('/api/teams', require('./routes/teams'));

  app.get('/api/me', authMiddleware, async (req, res) => {
    try {
      const UserModel = require('./models/userModel');
      const user = await UserModel.findProfileById(req.userId);
      if (!user) return res.status(404).json({ error: 'User not found.' });
      res.json({
        userId: user.id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        university: user.university,
      });
    } catch (err) {
      console.error('/api/me error:', err);
      res.status(500).json({ error: 'Failed to load user.' });
    }
  });

  return app;
}

module.exports = { createApp };
