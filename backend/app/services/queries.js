import { publicProduct } from './utils.js';

export const PRODUCT_SELECT = `
  SELECT p.*,
         v.name AS vendor_name,
         v.slug AS vendor_slug,
         v.location AS vendor_location,
         COALESCE(vr.rating, 0) AS vendor_rating,
         c.name AS category_name,
         c.slug AS category_slug,
         COALESCE(pr.rating, 0) AS rating,
         COALESCE(pr.review_count, 0) AS review_count
  FROM products p
  JOIN vendors v ON v.id = p.vendor_id
  JOIN categories c ON c.id = p.category_id
  LEFT JOIN product_ratings pr ON pr.product_id = p.id
  LEFT JOIN vendor_ratings vr ON vr.vendor_id = v.id
`;

export const VENDOR_SELECT = `
  SELECT v.*,
         COALESCE(vr.rating, 0) AS rating,
         COALESCE(vr.review_count, 0) AS review_count,
         (SELECT COUNT(*) FROM products p WHERE p.vendor_id = v.id AND p.status = 'active') AS product_count
  FROM vendors v
  LEFT JOIN vendor_ratings vr ON vr.vendor_id = v.id
`;

export const ORDER_SELECT = `
  SELECT o.*,
         v.name AS vendor_name,
         v.slug AS vendor_slug,
         u.name AS customer_name,
         u.company_name AS customer_company,
         u.email AS customer_email,
         COALESCE((
           SELECT SUM(oi.unit_price_cents * oi.quantity)
           FROM order_items oi
           WHERE oi.order_id = o.id
         ), 0) AS subtotal_cents,
         COALESCE((
           SELECT SUM(oi.unit_price_cents * oi.quantity)
           FROM order_items oi
           WHERE oi.order_id = o.id
         ), 0) + o.shipping_cents AS total_cents
  FROM orders o
  JOIN vendors v ON v.id = o.vendor_id
  JOIN users u ON u.id = o.customer_id
`;

export const ORDER_ITEM_SELECT = `
  SELECT oi.*,
         p.name AS product_name,
         p.sku,
         p.image_url,
         p.unit,
         p.stock AS current_stock,
         p.status AS product_status
  FROM order_items oi
  JOIN products p ON p.id = oi.product_id
`;

export function getProductById(db, id) {
  const row = db.prepare(`${PRODUCT_SELECT} WHERE p.id = ?`).get(id);
  return row ? publicProduct(row) : null;
}

export function getVendorByUserId(db, userId) {
  return db.prepare(`${VENDOR_SELECT} WHERE v.user_id = ?`).get(userId) || null;
}

export function getOrderItems(db, orderId) {
  return db.prepare(`${ORDER_ITEM_SELECT} WHERE oi.order_id = ? ORDER BY oi.id`).all(orderId);
}

export function serializeOrder(row, items = []) {
  if (!row) return null;
  return {
    id: row.id,
    orderNumber: row.order_number,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerCompany: row.customer_company,
    customerEmail: row.customer_email,
    vendorId: row.vendor_id,
    vendorName: row.vendor_name,
    vendorSlug: row.vendor_slug,
    status: row.status,
    subtotalCents: row.subtotal_cents,
    shippingCents: row.shipping_cents,
    totalCents: row.total_cents,
    paymentMethod: row.payment_method,
    shippingName: row.shipping_name,
    shippingPhone: row.shipping_phone,
    shippingAddress: row.shipping_address,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: items.map((item) => ({
      id: item.id,
      productId: item.product_id,
      productName: item.product_name,
      sku: item.sku,
      imageUrl: item.image_url,
      unit: item.unit,
      unitPriceCents: item.unit_price_cents,
      quantity: item.quantity,
      lineTotalCents: item.unit_price_cents * item.quantity,
      currentStock: item.current_stock,
      productStatus: item.product_status,
    })),
  };
}

export function buildCart(db, customerId) {
  let cart = db.prepare('SELECT * FROM carts WHERE customer_id = ?').get(customerId);
  if (!cart) {
    const info = db.prepare('INSERT INTO carts (customer_id) VALUES (?)').run(customerId);
    cart = { id: Number(info.lastInsertRowid), customer_id: customerId };
  }

  const rows = db.prepare(
    `SELECT ci.id, ci.quantity, ci.product_id,
            p.name, p.sku, p.price_cents, p.stock, p.min_order_qty, p.unit,
            p.image_url, p.status AS product_status, p.low_stock_threshold,
            v.id AS vendor_id, v.name AS vendor_name, v.slug AS vendor_slug, v.location AS vendor_location,
            COALESCE(vr.rating, 0) AS vendor_rating
     FROM cart_items ci
     JOIN products p ON p.id = ci.product_id
     JOIN vendors v ON v.id = p.vendor_id
     LEFT JOIN vendor_ratings vr ON vr.vendor_id = v.id
     WHERE ci.cart_id = ?
     ORDER BY v.name, ci.id`
  ).all(cart.id);

  const groupsMap = new Map();
  let itemCount = 0;

  for (const row of rows) {
    if (!groupsMap.has(row.vendor_id)) {
      groupsMap.set(row.vendor_id, {
        vendor: {
          id: row.vendor_id,
          name: row.vendor_name,
          slug: row.vendor_slug,
          location: row.vendor_location,
          rating: row.vendor_rating,
        },
        items: [],
        subtotalCents: 0,
        shippingCents: 0,
        totalCents: 0,
      });
    }
    const group = groupsMap.get(row.vendor_id);
    const lineTotalCents = row.price_cents * row.quantity;
    let warning = null;
    if (row.product_status !== 'active') warning = 'This product is no longer available.';
    else if (row.stock <= 0) warning = 'Out of stock. Remove this item to continue.';
    else if (row.quantity > row.stock) warning = `Only ${row.stock} ${row.unit}${row.stock === 1 ? '' : 's'} left in stock.`;

    group.items.push({
      id: row.id,
      productId: row.product_id,
      name: row.name,
      sku: row.sku,
      imageUrl: row.image_url,
      unitPriceCents: row.price_cents,
      quantity: row.quantity,
      lineTotalCents,
      stock: row.stock,
      lowStockThreshold: row.low_stock_threshold,
      minOrderQty: row.min_order_qty,
      unit: row.unit,
      productStatus: row.product_status,
      stockStatus: row.stock <= 0 ? 'out' : row.stock <= row.low_stock_threshold ? 'low' : 'in',
      warning,
    });
    group.subtotalCents += lineTotalCents;
    itemCount += row.quantity;
  }

  const groups = [...groupsMap.values()];
  for (const group of groups) {
    group.shippingCents = group.subtotalCents >= 500000 ? 0 : 25000;
    group.totalCents = group.subtotalCents + group.shippingCents;
  }

  const summary = groups.reduce((accumulator, group) => {
    accumulator.subtotalCents += group.subtotalCents;
    accumulator.shippingCents += group.shippingCents;
    accumulator.totalCents += group.totalCents;
    return accumulator;
  }, { subtotalCents: 0, shippingCents: 0, totalCents: 0, itemCount, vendorCount: groups.length });

  return { id: cart.id, groups, summary };
}
