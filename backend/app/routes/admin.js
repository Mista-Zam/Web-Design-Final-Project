import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireRole } from '../middleware/auth.js';
import { auditLog } from '../middleware/audit.js';
import {
  ORDER_SELECT,
  VENDOR_SELECT,
  getOrderItems,
  serializeOrder,
} from '../services/queries.js';
import {
  ApiError,
  asyncHandler,
  createNotification,
  publicUser,
  publicVendor,
  startOfDayIso,
  toInt,
} from '../services/utils.js';
import { enumValue } from '../services/validation.js';

const router = Router();
router.use(requireRole('admin'));

function platformSeries(db, days) {
  const start = startOfDayIso(days - 1);
  const rows = db.prepare(
    `SELECT substr(o.created_at, 1, 10) AS bucket,
            COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue,
            COUNT(DISTINCT o.id) AS orders
     FROM orders o
     JOIN order_items oi ON oi.order_id = o.id
     WHERE o.status <> 'cancelled' AND o.created_at >= ?
     GROUP BY bucket`
  ).all(start);
  const map = new Map(rows.map((row) => [row.bucket, row]));
  const series = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = startOfDayIso(i).slice(0, 10);
    const row = map.get(key);
    series.push({
      date: key,
      revenueCents: Number(row?.revenue || 0),
      orders: Number(row?.orders || 0),
    });
  }
  return series;
}

router.get('/overview', asyncHandler(async (req, res) => {
  const db = getDb();
  const start = startOfDayIso(29);

  const totals = db.prepare(
    `SELECT COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue,
            COUNT(DISTINCT o.id) AS orders
     FROM orders o
     JOIN order_items oi ON oi.order_id = o.id
     WHERE o.status <> 'cancelled' AND o.created_at >= ?`
  ).get(start);

  const vendors = db.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
       SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending
     FROM vendors`
  ).get();

  const customers = db.prepare(
    "SELECT COUNT(*) AS count FROM users WHERE role = 'customer'"
  ).get().count;

  const topVendors = db.prepare(
    `SELECT v.id, v.name, v.slug, v.location, v.status,
            COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue,
            COUNT(DISTINCT o.id) AS orders
     FROM vendors v
     LEFT JOIN orders o ON o.vendor_id = v.id AND o.status <> 'cancelled' AND o.created_at >= ?
     LEFT JOIN order_items oi ON oi.order_id = o.id
     GROUP BY v.id ORDER BY revenue DESC LIMIT 6`
  ).all(start);

  const recentRows = db.prepare(
    `${ORDER_SELECT} ORDER BY o.created_at DESC, o.id DESC LIMIT 8`
  ).all();

  res.json({
    kpis: {
      revenueCents: Number(totals.revenue || 0),
      orders: Number(totals.orders || 0),
      vendors: vendors.total,
      activeVendors: vendors.active,
      pendingVendors: vendors.pending,
      customers,
    },
    revenueSeries: platformSeries(db, 14),
    topVendors: topVendors.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      location: row.location,
      status: row.status,
      revenueCents: row.revenue,
      orders: row.orders,
    })),
    recentOrders: recentRows.map((row) => serializeOrder(row, getOrderItems(db, row.id))),
  });
}));

router.get('/vendors', asyncHandler(async (req, res) => {
  const db = getDb();
  const start = startOfDayIso(29);
  const rows = db.prepare(
    `${VENDOR_SELECT}
     JOIN users u ON u.id = v.user_id
     WHERE 1 = 1
     ORDER BY v.created_at DESC`
  ).all();
  const enriched = rows.map((row) => {
    const stats = db.prepare(
      `SELECT COUNT(DISTINCT o.id) AS orders,
              COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue
       FROM orders o
       LEFT JOIN order_items oi ON oi.order_id = o.id
       WHERE o.vendor_id = ? AND o.status <> 'cancelled' AND o.created_at >= ?`
    ).get(row.id, start);
    const email = db.prepare('SELECT email FROM users WHERE id = ?').get(row.user_id)?.email;
    return {
      ...publicVendor(row),
      email,
      orders: stats.orders,
      revenueCents: stats.revenue,
    };
  });
  res.json({ vendors: enriched });
}));

router.patch('/vendors/:id/status', auditLog('vendor.status.update', { entityType: 'vendor', entityIdParam: 'id' }), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  const status = enumValue(req.body?.status, 'Status', ['active', 'pending', 'suspended']);
  const vendor = id ? db.prepare('SELECT * FROM vendors WHERE id = ?').get(id) : null;
  if (!vendor) throw new ApiError(404, 'Vendor not found.', 'NOT_FOUND');

  db.prepare('UPDATE vendors SET status = ? WHERE id = ?').run(status, id);
  createNotification(db, vendor.user_id, {
    type: 'account',
    title: `Vendor account ${status}`,
    message: `Your vendor account status was changed to ${status} by the platform administrator.`,
    link: '#/vendor',
  });
  const row = db.prepare(`${VENDOR_SELECT} WHERE v.id = ?`).get(id);
  res.json({ vendor: publicVendor(row), message: `Vendor status changed to ${status}.` });
}));

router.get('/users', asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(
    `SELECT u.*,
            (SELECT COUNT(*) FROM orders o WHERE o.customer_id = u.id) AS order_count,
            (SELECT COUNT(*) FROM vendors v WHERE v.user_id = u.id) AS vendor_count
     FROM users u ORDER BY u.created_at DESC`
  ).all();
  res.json({
    users: rows.map((row) => ({
      ...publicUser(row),
      orderCount: row.order_count,
      vendorCount: row.vendor_count,
    })),
  });
}));

router.get('/audit-logs', asyncHandler(async (req, res) => {
  const db = getDb();
  const limit = Math.min(200, Math.max(1, toInt(req.query.limit, 100)));
  const where = ['1 = 1'];
  const params = [];
  const search = String(req.query.q || '').trim();
  if (search) {
    where.push('(action LIKE ? OR actor_email LIKE ? OR path LIKE ? OR entity_type LIKE ? OR ip_address LIKE ?)');
    const term = `%${search.slice(0, 120)}%`;
    params.push(term, term, term, term, term);
  }
  if (req.query.action) {
    where.push('action = ?');
    params.push(String(req.query.action).slice(0, 80));
  }
  const whereSql = where.join(' AND ');
  const logs = db.prepare(
    `SELECT * FROM audit_logs WHERE ${whereSql}
     ORDER BY created_at DESC, id DESC LIMIT ?`
  ).all(...params, limit);
  const total = db.prepare(`SELECT COUNT(*) AS count FROM audit_logs WHERE ${whereSql}`).get(...params).count;
  const summary = db.prepare(
    `SELECT COUNT(*) AS total,
            COALESCE(SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END), 0) AS failures,
            COUNT(DISTINCT user_id) AS actors,
            COUNT(DISTINCT ip_address) AS ips
     FROM audit_logs`
  ).get();

  res.json({
    logs: logs.map((row) => ({
      id: row.id,
      actorEmail: row.actor_email,
      actorRole: row.actor_role,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      ipAddress: row.ip_address,
      userAgent: row.user_agent,
      method: row.method,
      path: row.path,
      statusCode: row.status_code,
      metadata: row.metadata ? JSON.parse(row.metadata) : null,
      createdAt: row.created_at,
    })),
    summary: {
      total: summary.total,
      failures: summary.failures,
      actors: summary.actors,
      ips: summary.ips,
      returned: logs.length,
    },
    pagination: { limit, total },
  });
}));

router.get('/orders', asyncHandler(async (req, res) => {
  const db = getDb();
  const where = ['1 = 1'];
  const params = [];
  if (req.query.status && req.query.status !== 'all') {
    where.push('o.status = ?');
    params.push(enumValue(req.query.status, 'Status', ['pending', 'processing', 'shipped', 'completed', 'cancelled']));
  }
  const rows = db.prepare(
    `${ORDER_SELECT} WHERE ${where.join(' AND ')} ORDER BY o.created_at DESC, o.id DESC LIMIT 100`
  ).all(...params);
  res.json({ orders: rows.map((row) => serializeOrder(row, getOrderItems(db, row.id))) });
}));

export default router;
