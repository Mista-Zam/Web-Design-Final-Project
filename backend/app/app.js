import express from 'express';
import path from 'node:path';
import { PATHS, config } from '../config/index.js';
import { getDb } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { attachUser, ensureCsrfCookie, requireCsrf } from './middleware/auth.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { ApiError } from './services/utils.js';
import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import cartRoutes from './routes/cart.js';
import orderRoutes from './routes/orders.js';
import vendorRoutes from './routes/vendor.js';
import adminRoutes from './routes/admin.js';
import notificationRoutes from './routes/notifications.js';

function verifyOrigin(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (!origin) return next();
  try {
    const parsed = new URL(origin);
    if (parsed.host !== req.get('host')) {
      return next(new ApiError(403, 'Cross-origin request blocked.', 'ORIGIN_BLOCKED'));
    }
  } catch {
    return next(new ApiError(403, 'Invalid request origin.', 'ORIGIN_BLOCKED'));
  }
  return next();
}

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "img-src 'self' data: https:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join('; ')
  );
  next();
}

export function createApp({ seed = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  getDb();
  if (seed) seedDatabase();

  app.use(securityHeaders);
  app.use('/api', createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMax,
    message: 'Too many API requests from this address. Please wait a moment and try again.',
  }));
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(attachUser);
  app.use(ensureCsrfCookie);
  app.use(verifyOrigin);
  app.use(requireCsrf);

  const sensitiveLimiter = createRateLimiter({
    windowMs: 60_000,
    max: config.sensitiveRateLimitMax,
    keyGenerator: (req) => (req.user ? `user:${req.user.id}` : `ip:${req.ip}`),
    message: 'Too many administrative actions. Please wait before trying again.',
  });

  app.get('/api/health', (req, res) => {
    res.json({ ok: true, service: 'viridian-exchange', time: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', catalogRoutes);
  app.use('/api/cart', cartRoutes);
  app.use('/api/orders', orderRoutes);
  app.use('/api/vendor', sensitiveLimiter, vendorRoutes);
  app.use('/api/admin', sensitiveLimiter, adminRoutes);
  app.use('/api/notifications', notificationRoutes);

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'API route not found.', code: 'NOT_FOUND' });
  });

  app.use('/static', express.static(PATHS.static, { maxAge: '1h' }));

  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(PATHS.templates, 'index.html'));
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof ApiError) {
      return res.status(error.status).json({
        error: error.message,
        code: error.code,
        details: error.details,
      });
    }
    if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
      return res.status(400).json({ error: 'Malformed JSON request.', code: 'INVALID_JSON' });
    }
    if (String(error?.code || '').startsWith('SQLITE_CONSTRAINT')) {
      return res.status(409).json({
        error: 'That change conflicts with existing data. Please review the values and try again.',
        code: 'CONSTRAINT_ERROR',
      });
    }
    console.error(error);
    return res.status(500).json({ error: 'An unexpected server error occurred.', code: 'SERVER_ERROR' });
  });

  return app;
}
