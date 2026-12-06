import { Router } from 'express';
import { getDb, withTransaction } from '../db/index.js';
import { requireRole } from '../middleware/auth.js';
import {
  ORDER_SELECT,
  getOrderItems,
  serializeOrder,
} from '../services/queries.js';
import {
  ApiError,
  asyncHandler,
  createNotification,
  orderNumber,
  toInt,
} from '../services/utils.js';
import {
  enumValue,
  optionalString,
  requiredString,
} from '../services/validation.js';

const router = Router();
router.use(requireRole('customer'));

function loadOrder(db, id) {
  const row = db.prepare(`${ORDER_SELECT} WHERE o.id = ?`).get(id);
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

router.post('/', asyncHandler(async (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const shippingName = requiredString(body.shippingName, 'Recipient name', { min: 2, max: 120 });
  const shippingPhone = requiredString(body.shippingPhone, 'Phone number', { min: 7, max: 40 });
  const street = requiredString(body.shippingAddress, 'Street address', { min: 5, max: 250 });
  const city = requiredString(body.shippingCity, 'City', { min: 2, max: 100 });
  const province = requiredString(body.shippingProvince, 'Province', { min: 2, max: 100 });
  const postalCode = requiredString(body.shippingPostalCode, 'Postal code', { min: 3, max: 12 });
  const notes = optionalString(body.notes, 'Order notes', { max: 1000 });
  const paymentMethod = enumValue(
    body.paymentMethod || 'bank_transfer',
    'Payment method',
    ['bank_transfer', 'cash_on_delivery']
  );
  const shippingAddress = `${street}, ${city}, ${province} ${postalCode}`;

  const createdOrderIds = withTransaction((conn) => {
    const cart = conn.prepare('SELECT * FROM carts WHERE customer_id = ?').get(req.user.id);
    if (!cart) throw new ApiError(400, 'Your cart is empty.', 'EMPTY_CART');

    const rows = conn.prepare(
      `SELECT ci.id AS cart_item_id, ci.quantity,
              p.id AS product_id, p.name, p.sku, p.price_cents, p.stock,
              p.min_order_qty, p.unit, p.status AS product_status,
              v.id AS vendor_id, v.name AS vendor_name, v.user_id AS vendor_user_id,
              v.status AS vendor_status
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       JOIN vendors v ON v.id = p.vendor_id
       WHERE ci.cart_id = ?
       ORDER BY v.id, ci.id`
    ).all(cart.id);

    if (!rows.length) throw new ApiError(400, 'Your cart is empty.', 'EMPTY_CART');

    for (const row of rows) {
      if (row.product_status !== 'active' || row.vendor_status !== 'active') {
        throw new ApiError(409, `${row.name} is no longer available. Remove it from your cart.`, 'PRODUCT_UNAVAILABLE');
      }
      if (row.quantity < row.min_order_qty) {
        throw new ApiError(409, `${row.name} requires a minimum of ${row.min_order_qty} ${row.unit}(s).`, 'MOQ');
      }
      if (row.stock < row.quantity) {
        throw new ApiError(409, `Only ${row.stock} ${row.unit}(s) of ${row.name} remain. Adjust your cart and try again.`, 'INSUFFICIENT_STOCK');
      }
    }

    const groups = new Map();
    for (const row of rows) {
      if (!groups.has(row.vendor_id)) {
        groups.set(row.vendor_id, {
          vendorId: row.vendor_id,
          vendorName: row.vendor_name,
          vendorUserId: row.vendor_user_id,
          items: [],
          subtotalCents: 0,
        });
      }
      const group = groups.get(row.vendor_id);
      group.items.push(row);
      group.subtotalCents += row.price_cents * row.quantity;
    }

    const insertOrder = conn.prepare(
      `INSERT INTO orders
       (order_number, customer_id, vendor_id, status, shipping_cents, payment_method,
        shipping_name, shipping_phone, shipping_address, notes)
       VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?)`
    );
    const insertItem = conn.prepare(
      `INSERT INTO order_items (order_id, product_id, unit_price_cents, quantity)
       VALUES (?, ?, ?, ?)`
    );
    const insertMovement = conn.prepare(
      `INSERT INTO stock_movements (product_id, delta, reason, reference_type, reference_id, note)
       VALUES (?, ?, 'order', 'order', ?, ?)`
    );
    const insertEvent = conn.prepare(
      `INSERT INTO order_events (order_id, actor_id, status, note)
       VALUES (?, ?, 'pending', 'Order placed and stock reserved atomically.')`
    );
    const decrementStock = conn.prepare(
      `UPDATE products
       SET stock = stock - ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
       WHERE id = ? AND stock >= ? AND status = 'active'`
    );

    const orderIds = [];
    for (const group of groups.values()) {
      const shippingCents = group.subtotalCents >= 500000 ? 0 : 25000;
      const orderInfo = insertOrder.run(
        orderNumber(),
        req.user.id,
        group.vendorId,
        shippingCents,
        paymentMethod,
        shippingName,
        shippingPhone,
        shippingAddress,
        notes
      );
      const orderId = Number(orderInfo.lastInsertRowid);
      orderIds.push(orderId);

      for (const item of group.items) {
        const result = decrementStock.run(item.quantity, item.product_id, item.quantity);
        if (result.changes !== 1) {
          throw new ApiError(
            409,
            `${item.name} just went out of stock. No orders were placed.`,
            'STOCK_CONFLICT'
          );
        }
        insertItem.run(orderId, item.product_id, item.price_cents, item.quantity);
        insertMovement.run(
          item.product_id,
          -item.quantity,
          orderId,
          `Order ${orderId} checkout`
        );
        conn.prepare('DELETE FROM cart_items WHERE id = ?').run(item.cart_item_id);
      }

      insertEvent.run(orderId, req.user.id);
      createNotification(conn, group.vendorUserId, {
        type: 'order',
        title: 'New order received',
        message: `${req.user.name} placed order #${orderId} (${group.items.length} line item${group.items.length === 1 ? '' : 's'}).`,
        link: '#/vendor/orders',
      });
    }

    createNotification(conn, req.user.id, {
      type: 'order',
      title: 'Order placed successfully',
      message: `Your checkout created ${orderIds.length} vendor order${orderIds.length === 1 ? '' : 's'}.`,
      link: '#/orders',
    });

    return orderIds;
  });

  const orders = createdOrderIds.map((id) => loadOrder(db, id));
  res.status(201).json({
    message: `Order placed successfully. ${orders.length} vendor order${orders.length === 1 ? '' : 's'} created.`,
    orders,
  });
}));

router.get('/', asyncHandler(async (req, res) => {
  const db = getDb();
  const where = ['o.customer_id = ?'];
  const params = [req.user.id];
  if (req.query.status) {
    const status = enumValue(req.query.status, 'Status', ['pending', 'processing', 'shipped', 'completed', 'cancelled']);
    where.push('o.status = ?');
    params.push(status);
  }
  const rows = db.prepare(
    `${ORDER_SELECT} WHERE ${where.join(' AND ')} ORDER BY o.created_at DESC, o.id DESC LIMIT 100`
  ).all(...params);
  res.json({ orders: rows.map((row) => serializeOrder(row, getOrderItems(db, row.id))) });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  if (!id) throw new ApiError(404, 'Order not found.', 'NOT_FOUND');
  const row = db.prepare(`${ORDER_SELECT} WHERE o.id = ?`).get(id);
  if (!row || row.customer_id !== req.user.id) {
    throw new ApiError(404, 'Order not found.', 'NOT_FOUND');
  }
  res.json({
    order: serializeOrder(row, getOrderItems(db, id)),
    events: loadEvents(db, id),
  });
}));

router.post('/:id/cancel', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  if (!id) throw new ApiError(404, 'Order not found.', 'NOT_FOUND');

  withTransaction((conn) => {
    const order = conn.prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ?').get(id, req.user.id);
    if (!order) throw new ApiError(404, 'Order not found.', 'NOT_FOUND');
    if (order.status !== 'pending') {
      throw new ApiError(409, 'Only pending orders can be cancelled by the buyer.', 'INVALID_STATUS');
    }

    const items = conn.prepare('SELECT * FROM order_items WHERE order_id = ?').all(id);
    const restock = conn.prepare(
      `UPDATE products SET stock = stock + ?,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    );
    const movement = conn.prepare(
      `INSERT INTO stock_movements (product_id, delta, reason, reference_type, reference_id, note)
       VALUES (?, ?, 'cancellation', 'order', ?, 'Buyer cancelled pending order')`
    );
    for (const item of items) {
      restock.run(item.quantity, item.product_id);
      movement.run(item.product_id, item.quantity, id);
    }

    conn.prepare(
      `UPDATE orders SET status = 'cancelled',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
    ).run(id);
    conn.prepare(
      `INSERT INTO order_events (order_id, actor_id, status, note)
       VALUES (?, ?, 'cancelled', 'Cancelled by buyer before processing.')`
    ).run(id, req.user.id);

    const vendor = conn.prepare('SELECT user_id FROM vendors WHERE id = ?').get(order.vendor_id);
    if (vendor) {
      createNotification(conn, vendor.user_id, {
        type: 'order_status',
        title: 'Order cancelled by buyer',
        message: `Order #${id} was cancelled and the reserved stock was restored.`,
        link: '#/vendor/orders',
      });
    }
  });

  res.json({ message: 'Order cancelled and stock restored.', order: loadOrder(db, id) });
}));

export default router;
