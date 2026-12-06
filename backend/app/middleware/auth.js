import crypto from 'node:crypto';
import { config } from '../../config/index.js';
import { getDb } from '../db/index.js';
import { nowIso, publicUser, publicVendor, randomToken, sha256, ApiError } from '../services/utils.js';

const SESSION_DAYS = config.sessionDays;
const COOKIE_NAME = 'viridian_session';
const CSRF_COOKIE = 'viridian_csrf';
const CSRF_HEADER = 'x-csrf-token';
const PBKDF2_ITERATIONS = 310000;
const PBKDF2_KEY_LENGTH = 32;
const loginAttempts = new Map();

function csrfSecret() {
  return config.csrfSecret;
}

function signCsrf(raw) {
  return crypto.createHmac('sha256', csrfSecret()).update(raw).digest('hex');
}

export function createCsrfToken() {
  const raw = crypto.randomBytes(24).toString('hex');
  return `${raw}.${signCsrf(raw)}`;
}

export function isValidCsrfToken(token) {
  if (typeof token !== 'string') return false;
  const [raw, signature] = token.split('.');
  if (!raw || !signature) return false;
  const expected = signCsrf(raw);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length
    && crypto.timingSafeEqual(actualBuffer, expectedBuffer);
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, PBKDF2_KEY_LENGTH, 'sha256')
    .toString('hex');
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('pbkdf2$')) return false;
  const [, iterationsRaw, salt, expectedHex] = stored.split('$');
  const iterations = Number.parseInt(iterationsRaw, 10);
  if (!Number.isFinite(iterations) || !salt || !expectedHex) return false;
  const actual = crypto.pbkdf2Sync(password, salt, iterations, PBKDF2_KEY_LENGTH, 'sha256');
  const expected = Buffer.from(expectedHex, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

export function parseCookies(header = '') {
  const result = {};
  for (const chunk of String(header).split(';')) {
    const index = chunk.indexOf('=');
    if (index === -1) continue;
    const key = chunk.slice(0, index).trim();
    const value = chunk.slice(index + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
  };
}

export function createSession(res, userId, csrfToken) {
  const db = getDb();
  const token = randomToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso());
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)'
  ).run(sha256(token), userId, csrfToken, expiresAt);
  res.cookie(COOKIE_NAME, token, cookieOptions());
  return token;
}

export function destroySession(req, res) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies[COOKIE_NAME];
  if (token) {
    getDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  }
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

export function attachUser(req, res, next) {
  try {
    const cookies = parseCookies(req.headers.cookie || '');
    const token = cookies[COOKIE_NAME];
    if (!token) {
      req.user = null;
      req.vendor = null;
      req.sessionCsrfToken = null;
      return next();
    }

    const db = getDb();
    const row = db.prepare(
      `SELECT u.*, s.token_hash, s.csrf_token, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    ).get(sha256(token));

    if (!row || row.expires_at <= nowIso()) {
      if (row) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.token_hash);
      req.user = null;
      req.vendor = null;
      req.sessionCsrfToken = null;
      return next();
    }

    req.user = publicUser(row);
    req.sessionTokenHash = row.token_hash;
    req.sessionCsrfToken = row.csrf_token;
    req.vendor = row.role === 'vendor'
      ? db.prepare('SELECT * FROM vendors WHERE user_id = ?').get(row.id) || null
      : null;
    if (req.vendor) req.vendor = publicVendor(req.vendor);
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Double-submit CSRF cookie. The cookie is readable by the SPA, while the
 * signed value prevents cookie injection. For authenticated users the token
 * is also bound to the server-side session row.
 */
export function ensureCsrfCookie(req, res, next) {
  try {
    const cookies = parseCookies(req.headers.cookie || '');
    const cookieToken = cookies[CSRF_COOKIE];
    let token = null;

    if (req.sessionCsrfToken && isValidCsrfToken(req.sessionCsrfToken)) {
      token = req.sessionCsrfToken;
    } else if (isValidCsrfToken(cookieToken)) {
      token = cookieToken;
    } else {
      token = createCsrfToken();
    }

    if (cookieToken !== token) {
      res.cookie(CSRF_COOKIE, token, {
        httpOnly: false,
        sameSite: 'lax',
        secure: config.cookieSecure,
        path: '/',
        maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000,
      });
    }

    req.csrfToken = token;
    return next();
  } catch (error) {
    return next(error);
  }
}

export function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

  const headerToken = req.get(CSRF_HEADER);
  if (!headerToken || !isValidCsrfToken(headerToken)) {
    return next(new ApiError(403, 'Your security token is missing or invalid. Refresh and try again.', 'CSRF_INVALID'));
  }
  if (!safeEqual(headerToken, req.csrfToken)) {
    return next(new ApiError(403, 'Your security token does not match this browser session.', 'CSRF_MISMATCH'));
  }
  if (req.sessionCsrfToken && !safeEqual(headerToken, req.sessionCsrfToken)) {
    return next(new ApiError(403, 'Your security token is not valid for this session.', 'CSRF_SESSION_MISMATCH'));
  }
  return next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return next(new ApiError(401, 'Please sign in to continue.', 'UNAUTHENTICATED'));
  return next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new ApiError(401, 'Please sign in to continue.', 'UNAUTHENTICATED'));
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have permission to do that.', 'FORBIDDEN'));
    }
    return next();
  };
}

export function requireVendor(req, res, next) {
  if (!req.user) return next(new ApiError(401, 'Please sign in to continue.', 'UNAUTHENTICATED'));
  if (req.user.role !== 'vendor' || !req.vendor) {
    return next(new ApiError(403, 'A vendor account is required.', 'FORBIDDEN'));
  }
  if (req.vendor.status !== 'active') {
    return next(new ApiError(403, 'This vendor account is not active.', 'VENDOR_INACTIVE'));
  }
  return next();
}

export function checkLoginRateLimit(key) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 12;
  const entry = loginAttempts.get(key);
  if (!entry || now - entry.startedAt > windowMs) {
    loginAttempts.set(key, { startedAt: now, count: 1 });
    return true;
  }
  entry.count += 1;
  if (loginAttempts.size > 5000) loginAttempts.clear();
  return entry.count <= maxAttempts;
}

export function clearLoginRateLimit(key) {
  loginAttempts.delete(key);
}
