import { Router } from 'express';
import { getDb, withTransaction } from '../db/index.js';
import {
  createSession,
  destroySession,
  hashPassword,
  verifyPassword,
  requireAuth,
  checkLoginRateLimit,
  clearLoginRateLimit,
} from '../middleware/auth.js';
import { auditLog } from '../middleware/audit.js';
import { getVendorByUserId } from '../services/queries.js';
import { publicUser, publicVendor, uniqueSlug, ApiError, asyncHandler } from '../services/utils.js';
import { validEmail, validPassword, requiredString, optionalString, enumValue } from '../services/validation.js';

const router = Router();

function authPayload(db, userId) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return null;
  const vendor = user.role === 'vendor' ? getVendorByUserId(db, userId) : null;
  const cartCount = user.role === 'customer'
    ? db.prepare(
      `SELECT COALESCE(SUM(ci.quantity), 0) AS count
       FROM cart_items ci JOIN carts c ON c.id = ci.cart_id
       WHERE c.customer_id = ?`
    ).get(userId).count
    : 0;
  const unreadNotifications = db.prepare(
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0'
  ).get(userId).count;
  return {
    user: publicUser(user),
    vendor: vendor ? publicVendor(vendor) : null,
    cartCount,
    unreadNotifications,
  };
}

router.post('/register', auditLog('auth.register'), asyncHandler(async (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const name = requiredString(body.name, 'Full name', { min: 2, max: 100 });
  const email = validEmail(body.email);
  const password = validPassword(body.password);
  const role = enumValue(body.role, 'Account type', ['customer', 'vendor']);
  const companyName = optionalString(body.companyName, 'Company name', { max: 150 });
  const vendorName = role === 'vendor'
    ? requiredString(body.vendorName || body.companyName, 'Vendor name', { min: 2, max: 150 })
    : null;
  const vendorLocation = role === 'vendor'
    ? requiredString(body.vendorLocation, 'Vendor location', { min: 2, max: 150 })
    : null;

  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    throw new ApiError(409, 'An account with that email already exists.', 'EMAIL_EXISTS');
  }

  const passwordHash = hashPassword(password);

  const created = withTransaction((conn) => {
    const userInfo = conn.prepare(
      `INSERT INTO users (email, password_hash, name, role, company_name)
       VALUES (?, ?, ?, ?, ?)`
    ).run(email, passwordHash, name, role, companyName);
    const userId = Number(userInfo.lastInsertRowid);

    if (role === 'customer') {
      conn.prepare('INSERT INTO carts (customer_id) VALUES (?)').run(userId);
    } else {
      const slug = uniqueSlug(vendorName, (candidate) =>
        Boolean(conn.prepare('SELECT id FROM vendors WHERE slug = ?').get(candidate)));
      conn.prepare(
        `INSERT INTO vendors (user_id, name, slug, description, location, status)
         VALUES (?, ?, ?, ?, ?, 'active')`
      ).run(
        userId,
        vendorName,
        slug,
        `${vendorName} is a verified supplier on Viridian Exchange.`,
        vendorLocation
      );
    }
    return userId;
  });

  createSession(res, created, req.csrfToken);
  const payload = authPayload(db, created);
  res.locals.auditUser = payload.user;
  res.status(201).json(payload);
}));

router.post('/login', auditLog('auth.login'), asyncHandler(async (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const email = validEmail(body.email);
  const password = typeof body.password === 'string' ? body.password : '';
  const rateKey = `${req.ip}:${email}`;

  if (!checkLoginRateLimit(rateKey)) {
    throw new ApiError(429, 'Too many sign-in attempts. Please wait 15 minutes.', 'RATE_LIMITED');
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new ApiError(401, 'Email or password is incorrect.', 'INVALID_CREDENTIALS');
  }

  clearLoginRateLimit(rateKey);
  createSession(res, user.id, req.csrfToken);
  const payload = authPayload(db, user.id);
  res.locals.auditUser = payload.user;
  res.json(payload);
}));

router.post('/logout', auditLog('auth.logout'), asyncHandler(async (req, res) => {
  res.locals.auditUser = req.user;
  destroySession(req, res);
  res.json({ ok: true });
}));

router.get('/me', asyncHandler(async (req, res) => {
  const db = getDb();
  if (!req.user) {
    return res.json({ user: null, vendor: null, cartCount: 0, unreadNotifications: 0 });
  }
  return res.json(authPayload(db, req.user.id));
}));

router.get('/csrf', (req, res) => {
  res.json({ csrfToken: req.csrfToken });
});

router.patch('/profile', requireAuth, asyncHandler(async (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const name = requiredString(body.name, 'Full name', { min: 2, max: 100 });
  const companyName = optionalString(body.companyName, 'Company name', { max: 150 });
  const phone = optionalString(body.phone, 'Phone', { max: 40 });
  db.prepare('UPDATE users SET name = ?, company_name = ?, phone = ? WHERE id = ?')
    .run(name, companyName, phone, req.user.id);
  res.json(authPayload(db, req.user.id));
}));

export default router;
