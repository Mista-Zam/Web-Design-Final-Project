import { Router } from 'express';
import { getDb, withTransaction } from '../db/index.js';
import { requireVendor } from '../middleware/auth.js';
import { auditLog } from '../middleware/audit.js';
import {
  ORDER_SELECT,
  PRODUCT_SELECT,
  VENDOR_SELECT,
  getOrderItems,
  getProductById,
  serializeOrder,
} from '../services/queries.js';
import {
  ApiError,
  asyncHandler,
  createNotification,
  publicProduct,
  publicVendor,
  slugify,
  startOfDayIso,
  toInt,
} from '../services/utils.js';
import {
  enumValue,
  integerValue,
  moneyToCents,
  optionalString,
  requiredString,
  safeImageUrl,
} from '../services/validation.js';

const router = Router();
router.use(requireVendor);

const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'completed', 'cancelled'];
const ALLOWED_TRANSITIONS = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['completed'],
  completed: [],
  cancelled: [],
};

function vendorId(req) {
  return req.vendor.id;
}

function loadOrder(db, id, vendorIdValue) {
  const row = db.prepare(`${ORDER_SELECT} WHERE o.id = ? AND o.vendor_id = ?`).get(id, vendorIdValue);
  if (!row) return null;
  return serializeOrder(row, getOrderItems(db, id));
}

function loadEvents(db, orderId) {
  return db.prepare(
    `SELECT oe.*, u.name AS actor_name
     FROM order_events oe
     LEFT JOIN users u ON u.id = oe.actor_id
     WHERE oe.order_id = ?
     ORDER BY oe.created_at ASC, oe.id ASC`
  ).all(orderId).map((event) => ({
    id: event.id,
    status: event.status,
    note: event.note,
    actorName: event.actor_name,
    createdAt: event.created_at,
  }));
}

function dailySeries(db, vendorIdValue, days) {
  const start = startOfDayIso(days - 1);
  const rows = db.prepare(
    `SELECT substr(o.created_at, 1, 10) AS bucket,
            COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue,
            COUNT(DISTINCT o.id) AS orders,
            COALESCE(SUM(oi.quantity), 0) AS units
     FROM orders o
     JOIN order_items oi ON oi.order_id = o.id
     WHERE o.vendor_id = ? AND o.status <> 'cancelled' AND o.created_at >= ?
     GROUP BY bucket`
  ).all(vendorIdValue, start);
  const map = new Map(rows.map((row) => [row.bucket, row]));
  const series = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = startOfDayIso(i).slice(0, 10);
    const row = map.get(key);
    series.push({
      date: key,
      revenueCents: Number(row?.revenue || 0),
      orders: Number(row?.orders || 0),
      units: Number(row?.units || 0),
    });
  }
  return series;
}

function monthlySeries(db, vendorIdValue, months) {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
  const rows = db.prepare(
    `SELECT substr(o.created_at, 1, 7) AS bucket,
            COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue,
            COUNT(DISTINCT o.id) AS orders,
            COALESCE(SUM(oi.quantity), 0) AS units
     FROM orders o
     JOIN order_items oi ON oi.order_id = o.id
     WHERE o.vendor_id = ? AND o.status <> 'cancelled' AND o.created_at >= ?
     GROUP BY bucket`
  ).all(vendorIdValue, start.toISOString());
  const map = new Map(rows.map((row) => [row.bucket, row]));
  const series = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = date.toISOString().slice(0, 7);
    const row = map.get(key);
    series.push({
      date: key,
      revenueCents: Number(row?.revenue || 0),
      orders: Number(row?.orders || 0),
      units: Number(row?.units || 0),
    });
  }
  return series;
}

router.get('/overview', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = vendorId(req);
  const start = startOfDayIso(29);

  const totals = db.prepare(
    `SELECT COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue,
            COUNT(DISTINCT o.id) AS orders,
            COALESCE(SUM(oi.quantity), 0) AS units
     FROM orders o
     JOIN order_items oi ON oi.order_id = o.id
     WHERE o.vendor_id = ? AND o.status <> 'cancelled' AND o.created_at >= ?`
  ).get(id, start);

  const pending = db.prepare(
    `SELECT COUNT(*) AS count FROM orders
     WHERE vendor_id = ? AND status IN ('pending', 'processing')`
  ).get(id).count;

  const lowStock = db.prepare(
    `SELECT COUNT(*) AS count FROM products
     WHERE vendor_id = ? AND status = 'active' AND stock <= low_stock_threshold`
  ).get(id).count;

  const revenue = Number(totals.revenue || 0);
  const orderCount = Number(totals.orders || 0);

  const recentRows = db.prepare(
    `${ORDER_SELECT} WHERE o.vendor_id = ? ORDER BY o.created_at DESC, o.id DESC LIMIT 6`
  ).all(id);
  const recentOrders = recentRows.map((row) => serializeOrder(row, getOrderItems(db, row.id)));

  const lowStockProducts = db.prepare(
    `${PRODUCT_SELECT}
     WHERE p.vendor_id = ? AND p.status = 'active' AND p.stock <= p.low_stock_threshold
     ORDER BY p.stock ASC, p.name ASC LIMIT 6`
  ).all(id).map(publicProduct);

  const topProducts = db.prepare(
    `SELECT p.id, p.name, p.sku, p.image_url,
            COALESCE(SUM(oi.quantity), 0) AS units,
            COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN products p ON p.id = oi.product_id
     WHERE o.vendor_id = ? AND o.status <> 'cancelled' AND o.created_at >= ?
     GROUP BY p.id ORDER BY revenue DESC LIMIT 5`
  ).all(id, start);

  const unread = db.prepare(
    'SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0'
  ).get(req.user.id).count;

  res.json({
    vendor: req.vendor,
    kpis: {
      revenueCents: revenue,
      orders: orderCount,
      units: Number(totals.units || 0),
      pendingOrders: pending,
      lowStock,
      averageOrderCents: orderCount ? Math.round(revenue / orderCount) : 0,
      unreadNotifications: unread,
    },
    revenueSeries: dailySeries(db, id, 14),
    recentOrders,
    lowStockProducts,
    topProducts: topProducts.map((row) => ({
      id: row.id,
      name: row.name,
      sku: row.sku,
      imageUrl: row.image_url,
      units: row.units,
      revenueCents: row.revenue,
    })),
  });
}));

router.get('/products', asyncHandler(async (req, res) => {
  const db = getDb();
  const where = ['p.vendor_id = ?'];
  const params = [vendorId(req)];
  const search = String(req.query.q || '').trim();
  if (search) {
    where.push('(p.name LIKE ? OR p.sku LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (req.query.status && req.query.status !== 'all') {
    where.push('p.status = ?');
    params.push(enumValue(req.query.status, 'Status', ['active', 'draft', 'archived']));
  }
  const rows = db.prepare(
    `${PRODUCT_SELECT} WHERE ${where.join(' AND ')} ORDER BY p.updated_at DESC, p.name`
  ).all(...params);
  res.json({
    products: rows.map(publicProduct),
    categories: db.prepare('SELECT id, name, slug FROM categories ORDER BY name').all(),
  });
}));

router.post('/products', auditLog('product.create', { entityType: 'product' }), asyncHandler(async (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const name = requiredString(body.name, 'Product name', { min: 2, max: 180 });
  const categoryId = integerValue(body.categoryId, 'Category', { min: 1 });
  const sku = requiredString(body.sku, 'SKU', { min: 2, max: 60 }).toUpperCase();
  const priceCents = moneyToCents(body.price, 'Price', { min: 0.01, max: 10000000 });
  const compareAtCents = body.compareAt === undefined || body.compareAt === ''
    ? null
    : moneyToCents(body.compareAt, 'Compare-at price', { min: 0, max: 10000000 });
  const stock = integerValue(body.stock ?? 0, 'Stock', { min: 0, max: 1000000 });
  const lowStockThreshold = integerValue(body.lowStockThreshold ?? 10, 'Low-stock threshold', { min: 0, max: 1000000 });
  const minOrderQty = integerValue(body.minOrderQty ?? 1, 'Minimum order quantity', { min: 1, max: 10000 });
  const unit = requiredString(body.unit || 'piece', 'Unit', { min: 1, max: 24 });
  const description = optionalString(body.description, 'Description', { max: 3000 });
  const imageUrl = safeImageUrl(body.imageUrl, 'Image URL');
  const status = enumValue(body.status || 'active', 'Status', ['active', 'draft']);

  if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId)) {
    throw new ApiError(422, 'Choose a valid category.', 'VALIDATION_ERROR', { field: 'categoryId' });
  }
  if (db.prepare('SELECT id FROM products WHERE vendor_id = ? AND sku = ?').get(vendorId(req), sku)) {
    throw new ApiError(409, 'You already have a product with that SKU.', 'SKU_EXISTS');
  }

  const productId = withTransaction((conn) => {
    const info = conn.prepare(
      `INSERT INTO products
       (vendor_id, category_id, name, slug, description, sku, price_cents, compare_at_cents,
        stock, low_stock_threshold, min_order_qty, unit, image_url, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      vendorId(req),
      categoryId,
      name,
      slugify(name),
      description,
      sku,
      priceCents,
      compareAtCents,
      stock,
      lowStockThreshold,
      minOrderQty,
      unit,
      imageUrl,
      status
    );
    const id = Number(info.lastInsertRowid);
    if (stock > 0) {
      conn.prepare(
        `INSERT INTO stock_movements (product_id, delta, reason, note)
         VALUES (?, ?, 'initial', 'Opening stock entered with product creation.')`
      ).run(id, stock);
    }
    return id;
  });

  res.status(201).json({ product: getProductById(db, productId), message: 'Product created.' });
}));

router.patch('/products/:id', auditLog('product.update', { entityType: 'product', entityIdParam: 'id' }), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  const existing = id ? db.prepare('SELECT * FROM products WHERE id = ? AND vendor_id = ?').get(id, vendorId(req)) : null;
  if (!existing) throw new ApiError(404, 'Product not found.', 'NOT_FOUND');

  const body = req.body || {};
  const name = body.name !== undefined
    ? requiredString(body.name, 'Product name', { min: 2, max: 180 })
    : existing.name;
  const categoryId = body.categoryId !== undefined
    ? integerValue(body.categoryId, 'Category', { min: 1 })
    : existing.category_id;
  const sku = body.sku !== undefined
    ? requiredString(body.sku, 'SKU', { min: 2, max: 60 }).toUpperCase()
    : existing.sku;
  const priceCents = body.price !== undefined
    ? moneyToCents(body.price, 'Price', { min: 0.01, max: 10000000 })
    : existing.price_cents;
  const compareAtCents = body.compareAt !== undefined
    ? (body.compareAt === '' ? null : moneyToCents(body.compareAt, 'Compare-at price', { min: 0, max: 10000000 }))
    : existing.compare_at_cents;
  const lowStockThreshold = body.lowStockThreshold !== undefined
    ? integerValue(body.lowStockThreshold, 'Low-stock threshold', { min: 0, max: 1000000 })
    : existing.low_stock_threshold;
  const minOrderQty = body.minOrderQty !== undefined
    ? integerValue(body.minOrderQty, 'Minimum order quantity', { min: 1, max: 10000 })
    : existing.min_order_qty;
  const unit = body.unit !== undefined
    ? requiredString(body.unit, 'Unit', { min: 1, max: 24 })
    : existing.unit;
  const description = body.description !== undefined
    ? optionalString(body.description, 'Description', { max: 3000 })
    : existing.description;
  const imageUrl = body.imageUrl !== undefined
    ? safeImageUrl(body.imageUrl, 'Image URL')
    : existing.image_url;
  const status = body.status !== undefined
    ? enumValue(body.status, 'Status', ['active', 'draft', 'archived'])
    : existing.status;
  const nextStock = body.stock !== undefined
    ? integerValue(body.stock, 'Stock', { min: 0, max: 1000000 })
    : existing.stock;

  if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId)) {
    throw new ApiError(422, 'Choose a valid category.', 'VALIDATION_ERROR', { field: 'categoryId' });
  }
  if (db.prepare('SELECT id FROM products WHERE vendor_id = ? AND sku = ? AND id <> ?').get(vendorId(req), sku, id)) {
    throw new ApiError(409, 'You already have a product with that SKU.', 'SKU_EXISTS');
  }

  withTransaction((conn) => {
    conn.prepare(
      `UPDATE products SET
         category_id = ?, name = ?, slug = ?, description = ?, sku = ?,
         price_cents = ?, compare_at_cents = ?, stock = ?, low_stock_threshold = ?,
         min_order_qty = ?, unit = ?, image_url = ?, status = ?,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND vendor_id = ?`
    ).run(
      categoryId,
      name,
      slugify(name),
      description,
      sku,
      priceCents,
      compareAtCents,
      nextStock,
      lowStockThreshold,
      minOrderQty,
      unit,
      imageUrl,
      status,
      id,
      vendorId(req)
    );

    const delta = nextStock - existing.stock;
    if (delta !== 0) {
      conn.prepare(
        `INSERT INTO stock_movements (product_id, delta, reason, note)
         VALUES (?, ?, 'adjustment', 'Stock changed while editing product details.')`
      ).run(id, delta);
    }
    if (status === 'archived') {
      conn.prepare('DELETE FROM cart_items WHERE product_id = ?').run(id);
    }
  });

  res.json({ product: getProductById(db, id), message: 'Product updated.' });
}));

router.delete('/products/:id', auditLog('product.archive', { entityType: 'product', entityIdParam: 'id' }), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  const product = id ? db.prepare('SELECT * FROM products WHERE id = ? AND vendor_id = ?').get(id, vendorId(req)) : null;
  if (!product) throw new ApiError(404, 'Product not found.', 'NOT_FOUND');
  withTransaction((conn) => {
    conn.prepare(
      `UPDATE products SET status = 'archived',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    ).run(id);
    conn.prepare('DELETE FROM cart_items WHERE product_id = ?').run(id);
  });
  res.json({ message: 'Product archived.', product: getProductById(db, id) });
}));

router.get('/inventory', asyncHandler(async (req, res) => {
  const db = getDb();
  const filter = String(req.query.filter || 'all');
  const search = String(req.query.q || '').trim();
  const where = ["p.vendor_id = ?", "p.status <> 'archived'"];
  const params = [vendorId(req)];
  if (search) {
    where.push('(p.name LIKE ? OR p.sku LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }
  if (filter === 'low') where.push('p.stock > 0 AND p.stock <= p.low_stock_threshold');
  if (filter === 'out') where.push('p.stock <= 0');

  const rows = db.prepare(
    `${PRODUCT_SELECT} WHERE ${where.join(' AND ')} ORDER BY p.stock ASC, p.name`
  ).all(...params).map(publicProduct);

  const summary = db.prepare(
    `SELECT COUNT(*) AS skus,
            COALESCE(SUM(stock), 0) AS units,
            COALESCE(SUM(stock * price_cents), 0) AS value,
            COALESCE(SUM(CASE WHEN stock > 0 AND stock <= low_stock_threshold THEN 1 ELSE 0 END), 0) AS low,
            COALESCE(SUM(CASE WHEN stock <= 0 THEN 1 ELSE 0 END), 0) AS out
     FROM products WHERE vendor_id = ? AND status <> 'archived'`
  ).get(vendorId(req));

  const movements = db.prepare(
    `SELECT sm.*, p.name AS product_name, p.sku, p.unit
     FROM stock_movements sm
     JOIN products p ON p.id = sm.product_id
     WHERE p.vendor_id = ?
     ORDER BY sm.created_at DESC, sm.id DESC LIMIT 30`
  ).all(vendorId(req));

  res.json({
    products: rows,
    summary: {
      skus: summary.skus,
      units: summary.units,
      stockValueCents: summary.value,
      lowStock: summary.low,
      outOfStock: summary.out,
    },
    movements: movements.map((movement) => ({
      id: movement.id,
      productId: movement.product_id,
      productName: movement.product_name,
      sku: movement.sku,
      unit: movement.unit,
      delta: movement.delta,
      reason: movement.reason,
      referenceType: movement.reference_type,
      referenceId: movement.reference_id,
      note: movement.note,
      createdAt: movement.created_at,
    })),
  });
}));

router.post('/inventory/:id/adjust', auditLog('inventory.adjust', { entityType: 'product', entityIdParam: 'id' }), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  const body = req.body || {};
  const delta = integerValue(body.delta, 'Adjustment', { min: -1000000, max: 1000000 });
  if (delta === 0) throw new ApiError(422, 'Adjustment cannot be zero.', 'VALIDATION_ERROR', { field: 'delta' });
  const note = optionalString(body.note, 'Note', { max: 300 });

  const updated = withTransaction((conn) => {
    const product = conn.prepare('SELECT * FROM products WHERE id = ? AND vendor_id = ?').get(id, vendorId(req));
    if (!product) throw new ApiError(404, 'Product not found.', 'NOT_FOUND');
    const nextStock = product.stock + delta;
    if (nextStock < 0) {
      throw new ApiError(422, `Cannot remove ${Math.abs(delta)} units. Only ${product.stock} are on hand.`, 'NEGATIVE_STOCK');
    }
    conn.prepare(
      `UPDATE products SET stock = ?,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    ).run(nextStock, id);
    conn.prepare(
      `INSERT INTO stock_movements (product_id, delta, reason, note)
       VALUES (?, ?, ?, ?)`
    ).run(id, delta, delta > 0 ? 'restock' : 'adjustment', note);
    return nextStock;
  });

  res.json({
    message: `Stock updated to ${updated}.`,
    product: getProductById(db, id),
  });
}));

router.get('/orders', asyncHandler(async (req, res) => {
  const db = getDb();
  const where = ['o.vendor_id = ?'];
  const params = [vendorId(req)];
  if (req.query.status && req.query.status !== 'all') {
    where.push('o.status = ?');
    params.push(enumValue(req.query.status, 'Status', ORDER_STATUSES));
  }
  const search = String(req.query.q || '').trim();
  if (search) {
    where.push('(o.order_number LIKE ? OR u.name LIKE ? OR u.company_name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  const rows = db.prepare(
    `${ORDER_SELECT} WHERE ${where.join(' AND ')} ORDER BY o.created_at DESC, o.id DESC LIMIT 100`
  ).all(...params);

  const counts = db.prepare(
    'SELECT status, COUNT(*) AS count FROM orders WHERE vendor_id = ? GROUP BY status'
  ).all(vendorId(req));
  const countMap = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
  for (const row of counts) countMap[row.status] = row.count;
  countMap.all = Object.values(countMap).reduce((sum, count) => sum + count, 0);

  res.json({
    orders: rows.map((row) => serializeOrder(row, getOrderItems(db, row.id))),
    counts: countMap,
  });
}));

router.get('/orders/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  const order = id ? loadOrder(db, id, vendorId(req)) : null;
  if (!order) throw new ApiError(404, 'Order not found.', 'NOT_FOUND');
  res.json({ order, events: loadEvents(db, id) });
}));

router.patch('/orders/:id/status', auditLog('order.status.update', { entityType: 'order', entityIdParam: 'id' }), asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  const nextStatus = enumValue(req.body?.status, 'Status', ORDER_STATUSES);
  const note = optionalString(req.body?.note, 'Note', { max: 300 });

  withTransaction((conn) => {
    const order = conn.prepare('SELECT * FROM orders WHERE id = ? AND vendor_id = ?').get(id, vendorId(req));
    if (!order) throw new ApiError(404, 'Order not found.', 'NOT_FOUND');
    if (!ALLOWED_TRANSITIONS[order.status].includes(nextStatus)) {
      throw new ApiError(
        409,
        `An order in "${order.status}" status cannot be moved to "${nextStatus}".`,
        'INVALID_TRANSITION'
      );
    }

    if (nextStatus === 'cancelled') {
      const items = conn.prepare('SELECT * FROM order_items WHERE order_id = ?').all(id);
      const restock = conn.prepare(
        `UPDATE products SET stock = stock + ?,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
      );
      const movement = conn.prepare(
        `INSERT INTO stock_movements (product_id, delta, reason, reference_type, reference_id, note)
         VALUES (?, ?, 'cancellation', 'order', ?, 'Vendor cancelled order')`
      );
      for (const item of items) {
        restock.run(item.quantity, item.product_id);
        movement.run(item.product_id, item.quantity, id);
      }
    }

    conn.prepare(
      `UPDATE orders SET status = ?,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    ).run(nextStatus, id);
    conn.prepare(
      `INSERT INTO order_events (order_id, actor_id, status, note)
       VALUES (?, ?, ?, ?)`
    ).run(id, req.user.id, nextStatus, note);

    createNotification(conn, order.customer_id, {
      type: 'order_status',
      title: `Order #${id} is now ${nextStatus}`,
      message: nextStatus === 'cancelled'
        ? 'The vendor cancelled this order. Any reserved stock was restored.'
        : 'Your order status was updated by the vendor.',
      link: '#/orders',
    });
  });

  res.json({ message: `Order moved to ${nextStatus}.`, order: loadOrder(db, id, vendorId(req)) });
}));

router.get('/analytics', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = vendorId(req);
  const range = enumValue(req.query.range || '30d', 'Range', ['7d', '30d', '90d', '12m']);
  const config = {
    '7d': { days: 7, granularity: 'daily', start: startOfDayIso(6) },
    '30d': { days: 30, granularity: 'daily', start: startOfDayIso(29) },
    '90d': { days: 90, granularity: 'daily', start: startOfDayIso(89) },
    '12m': { months: 12, granularity: 'monthly', start: new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 11, 1)).toISOString() },
  }[range];

  const series = range === '12m'
    ? monthlySeries(db, id, config.months)
    : dailySeries(db, id, config.days);

  const totals = db.prepare(
    `SELECT COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue,
            COUNT(DISTINCT o.id) AS orders,
            COALESCE(SUM(oi.quantity), 0) AS units
     FROM orders o
     JOIN order_items oi ON oi.order_id = o.id
     WHERE o.vendor_id = ? AND o.status <> 'cancelled' AND o.created_at >= ?`
  ).get(id, config.start);

  const topProducts = db.prepare(
    `SELECT p.id, p.name, p.sku, p.image_url,
            COALESCE(SUM(oi.quantity), 0) AS units,
            COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN products p ON p.id = oi.product_id
     WHERE o.vendor_id = ? AND o.status <> 'cancelled' AND o.created_at >= ?
     GROUP BY p.id ORDER BY revenue DESC LIMIT 8`
  ).all(id, config.start);

  const categories = db.prepare(
    `SELECT c.id, c.name, c.slug,
            COALESCE(SUM(oi.quantity), 0) AS units,
            COALESCE(SUM(oi.unit_price_cents * oi.quantity), 0) AS revenue
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN products p ON p.id = oi.product_id
     JOIN categories c ON c.id = p.category_id
     WHERE o.vendor_id = ? AND o.status <> 'cancelled' AND o.created_at >= ?
     GROUP BY c.id ORDER BY revenue DESC`
  ).all(id, config.start);

  const statusRows = db.prepare(
    `SELECT status, COUNT(*) AS count FROM orders
     WHERE vendor_id = ? AND created_at >= ? GROUP BY status`
  ).all(id, config.start);
  const statusBreakdown = Object.fromEntries(ORDER_STATUSES.map((status) => [status, 0]));
  for (const row of statusRows) statusBreakdown[row.status] = row.count;

  const customerCount = db.prepare(
    `SELECT COUNT(DISTINCT customer_id) AS count FROM orders
     WHERE vendor_id = ? AND created_at >= ?`
  ).get(id, config.start).count;

  const revenue = Number(totals.revenue || 0);
  const orderCount = Number(totals.orders || 0);

  res.json({
    range,
    granularity: config.granularity,
    series,
    totals: {
      revenueCents: revenue,
      orders: orderCount,
      units: Number(totals.units || 0),
      averageOrderCents: orderCount ? Math.round(revenue / orderCount) : 0,
      customers: customerCount,
    },
    topProducts: topProducts.map((row) => ({
      id: row.id,
      name: row.name,
      sku: row.sku,
      imageUrl: row.image_url,
      units: row.units,
      revenueCents: row.revenue,
    })),
    categories: categories.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      units: row.units,
      revenueCents: row.revenue,
    })),
    statusBreakdown,
  });
}));

router.get('/profile', asyncHandler(async (req, res) => {
  const db = getDb();
  const row = db.prepare(`${VENDOR_SELECT} WHERE v.id = ?`).get(vendorId(req));
  res.json({ vendor: publicVendor(row) });
}));

router.patch('/profile', auditLog('vendor.profile.update', { entityType: 'vendor' }), asyncHandler(async (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const name = body.name !== undefined
    ? requiredString(body.name, 'Vendor name', { min: 2, max: 150 })
    : req.vendor.name;
  const description = body.description !== undefined
    ? optionalString(body.description, 'Description', { max: 2000 })
    : req.vendor.description;
  const location = body.location !== undefined
    ? requiredString(body.location, 'Location', { min: 2, max: 150 })
    : req.vendor.location;
  const logoUrl = body.logoUrl !== undefined
    ? safeImageUrl(body.logoUrl, 'Logo URL')
    : req.vendor.logoUrl;

  db.prepare(
    'UPDATE vendors SET name = ?, description = ?, location = ?, logo_url = ? WHERE id = ?'
  ).run(name, description, location, logoUrl, vendorId(req));

  const row = db.prepare(`${VENDOR_SELECT} WHERE v.id = ?`).get(vendorId(req));
  res.json({ vendor: publicVendor(row), message: 'Vendor profile updated.' });
}));

export default router;
