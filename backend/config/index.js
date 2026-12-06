import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Project root. This file lives in backend/config, so two levels up is the
 * repository root regardless of the current working directory.
 */
export const ROOT_DIR = path.resolve(__dirname, '..', '..');

export const PATHS = {
  root: ROOT_DIR,
  backend: path.join(ROOT_DIR, 'backend'),
  static: path.join(ROOT_DIR, 'static'),
  templates: path.join(ROOT_DIR, 'templates'),
  data: path.join(ROOT_DIR, 'data'),
  docs: path.join(ROOT_DIR, 'docs'),
  schema: path.join(ROOT_DIR, 'backend', 'app', 'db', 'schema.sql'),
};

function resolveFromRoot(value) {
  return path.isAbsolute(value) ? value : path.resolve(ROOT_DIR, value);
}

function positiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config = {
  port: positiveInt(process.env.PORT, 3000),
  dbPath: resolveFromRoot(process.env.DB_PATH || path.join('data', 'viridian-exchange.db')),
  csrfSecret: process.env.CSRF_SECRET || 'viridian-dev-csrf-secret-change-this-in-env',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  sessionDays: 7,
  isProduction: process.env.NODE_ENV === 'production',
  rateLimitWindowMs: positiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60_000),
  rateLimitMax: positiveInt(process.env.RATE_LIMIT_MAX, 600),
  sensitiveRateLimitMax: positiveInt(process.env.SENSITIVE_RATE_LIMIT_MAX, 180),
  sseHeartbeatMs: positiveInt(process.env.SSE_HEARTBEAT_MS, 25_000),
};
