import { Router } from 'express';
import { getDb, withTransaction } from '../db/index.js';
import { requireRole } from '../middleware/auth.js';
import { buildCart } from '../services/queries.js';
import { ApiError, asyncHandler } from '../services/utils.js';
import { integerValue } from '../services/validation.js';

const router = Router();
router.use(requireRole('customer'));

function ensureCart(conn, customerId) {
  let cart = conn.prepare('SELECT * FROM carts WHERE customer_id = ?').get(customerId);
  if (!cart) {
    const info = conn.prepare('INSERT INTO carts (customer_id) VALUES (?)').run(customerId);
    cart = { id: Number(info.lastInsertRowid), customer_id: customerId };
  }
  return cart;
}

router.get('/', asyncHandler(async (req, res) => {
  const db = getDb();
  res.json({ cart: buildCart(db, req.user.id) });
}));

router.post('/items', asyncHandler(async (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const productId = integerValue(body.productId, 'Product', { min: 1 });
  const quantity = integerValue(body.quantity ?? 1, 'Quantity', { min: 1, max: 999 });

  withTransaction((conn) => {
    const product = conn.prepare(
      `SELECT p.*, v.status AS vendor_status
       FROM products p JOIN vendors v ON v.id = p.vendor_id
       WHERE p.id = ?`
    ).get(productId);
    if (!product || product.status !== 'active' || product.vendor_status !== 'active') {
      throw new ApiError(404, 'This product is not available.', 'PRODUCT_UNAVAILABLE');
    }
    if (quantity < product.min_order_qty) {
      throw new ApiError(422, `Minimum order quantity is ${product.min_order_qty} ${product.unit}(s).`, 'MOQ');
    }
    if (product.stock <= 0) {
      throw new ApiError(409, 'This product is out of stock.', 'OUT_OF_STOCK');
    }

    const cart = ensureCart(conn, req.user.id);
    const existing = conn.prepare(
      'SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ?'
    ).get(cart.id, productId);
    const nextQuantity = (existing?.quantity || 0) + quantity;
    if (nextQuantity > product.stock) {
      throw new ApiError(
        409,
        `Only ${product.stock} ${product.unit}(s) are available. You already have ${existing?.quantity || 0} in your cart.`,
        'INSUFFICIENT_STOCK'
      );
    }

    if (existing) {
      conn.prepare(
        `UPDATE cart_items SET quantity = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ?`
      ).run(nextQuantity, existing.id);
    } else {
      conn.prepare(
        'INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)'
      ).run(cart.id, productId, quantity);
    }
    conn.prepare(
      `UPDATE carts SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    ).run(cart.id);
  });

  res.status(201).json({ cart: buildCart(db, req.user.id) });
}));

router.patch('/items/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const itemId = integerValue(req.params.id, 'Cart item', { min: 1 });
  const quantity = integerValue(req.body?.quantity, 'Quantity', { min: 1, max: 999 });

  withTransaction((conn) => {
    const row = conn.prepare(
      `SELECT ci.*, p.stock, p.min_order_qty, p.unit, p.status AS product_status,
              v.status AS vendor_status
       FROM cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       JOIN products p ON p.id = ci.product_id
       JOIN vendors v ON v.id = p.vendor_id
       WHERE ci.id = ? AND c.customer_id = ?`
    ).get(itemId, req.user.id);
    if (!row) throw new ApiError(404, 'Cart item not found.', 'NOT_FOUND');
    if (row.product_status !== 'active' || row.vendor_status !== 'active') {
      throw new ApiError(409, 'This product is no longer available.', 'PRODUCT_UNAVAILABLE');
    }
    if (quantity < row.min_order_qty) {
      throw new ApiError(422, `Minimum order quantity is ${row.min_order_qty} ${row.unit}(s).`, 'MOQ');
    }
    if (quantity > row.stock) {
      throw new ApiError(409, `Only ${row.stock} ${row.unit}(s) are available.`, 'INSUFFICIENT_STOCK');
    }
    conn.prepare(
      `UPDATE cart_items SET quantity = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ?`
    ).run(quantity, itemId);
    conn.prepare(
      `UPDATE carts SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE customer_id = ?`
    ).run(req.user.id);
  });

  res.json({ cart: buildCart(db, req.user.id) });
}));

router.delete('/items/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const itemId = integerValue(req.params.id, 'Cart item', { min: 1 });
  const info = db.prepare(
    `DELETE FROM cart_items
     WHERE id = ? AND cart_id IN (SELECT id FROM carts WHERE customer_id = ?)`
  ).run(itemId, req.user.id);
  if (info.changes === 0) throw new ApiError(404, 'Cart item not found.', 'NOT_FOUND');
  res.json({ cart: buildCart(db, req.user.id) });
}));

router.delete('/', asyncHandler(async (req, res) => {
  const db = getDb();
  db.prepare(
    'DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE customer_id = ?)'
  ).run(req.user.id);
  res.json({ cart: buildCart(db, req.user.id) });
}));

export default router;
