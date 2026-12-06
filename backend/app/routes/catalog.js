import { Router } from 'express';
import { getDb } from '../db/index.js';
import { requireRole } from '../middleware/auth.js';
import {
  PRODUCT_SELECT,
  VENDOR_SELECT,
  getProductById,
} from '../services/queries.js';
import {
  publicProduct,
  publicVendor,
  ApiError,
  asyncHandler,
  clamp,
  toInt,
  createNotification,
} from '../services/utils.js';
import { integerValue, optionalString, requiredString } from '../services/validation.js';

const router = Router();

function splitParam(value) {
  if (!value) return [];
  return String(value)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 30);
}

router.get('/categories', asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(
    `SELECT c.*, COUNT(p.id) AS product_count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id AND p.status = 'active'
     LEFT JOIN vendors v ON v.id = p.vendor_id AND v.status = 'active'
     WHERE p.id IS NULL OR v.id IS NOT NULL
     GROUP BY c.id
     ORDER BY c.name`
  ).all();
  res.json({
    categories: rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      icon: row.icon,
      description: row.description,
      productCount: row.product_count,
    })),
  });
}));

router.get('/vendors', asyncHandler(async (req, res) => {
  const db = getDb();
  const rows = db.prepare(
    `${VENDOR_SELECT} WHERE v.status = 'active' ORDER BY rating DESC, product_count DESC, v.name`
  ).all();
  res.json({ vendors: rows.map(publicVendor) });
}));

router.get('/vendors/:slug', asyncHandler(async (req, res) => {
  const db = getDb();
  const vendorRow = db.prepare(`${VENDOR_SELECT} WHERE v.slug = ? AND v.status = 'active'`).get(req.params.slug);
  if (!vendorRow) throw new ApiError(404, 'Vendor not found.', 'NOT_FOUND');

  const products = db.prepare(
    `${PRODUCT_SELECT} WHERE p.vendor_id = ? AND p.status = 'active'
     ORDER BY COALESCE(pr.review_count, 0) DESC, p.created_at DESC LIMIT 24`
  ).all(vendorRow.id);

  const categories = db.prepare(
    `SELECT c.*, COUNT(p.id) AS product_count
     FROM categories c
     JOIN products p ON p.category_id = c.id
     WHERE p.vendor_id = ? AND p.status = 'active'
     GROUP BY c.id ORDER BY c.name`
  ).all(vendorRow.id);

  res.json({
    vendor: publicVendor(vendorRow),
    products: products.map(publicProduct),
    categories: categories.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      icon: row.icon,
      productCount: row.product_count,
    })),
  });
}));

router.get('/products', asyncHandler(async (req, res) => {
  const db = getDb();
  const query = req.query || {};
  const where = ["p.status = 'active'", "v.status = 'active'"];
  const params = [];

  const search = String(query.q || '').trim();
  if (search) {
    const term = `%${search.slice(0, 100)}%`;
    where.push('(p.name LIKE ? OR p.description LIKE ? OR p.sku LIKE ? OR v.name LIKE ?)');
    params.push(term, term, term, term);
  }

  const categories = splitParam(query.category);
  if (categories.length) {
    where.push(`c.slug IN (${categories.map(() => '?').join(', ')})`);
    params.push(...categories);
  }

  const vendors = splitParam(query.vendor);
  if (vendors.length) {
    where.push(`v.slug IN (${vendors.map(() => '?').join(', ')})`);
    params.push(...vendors);
  }

  const minPrice = query.minPrice !== undefined && query.minPrice !== ''
    ? Math.round(Number(query.minPrice) * 100)
    : null;
  if (minPrice !== null && Number.isFinite(minPrice) && minPrice >= 0) {
    where.push('p.price_cents >= ?');
    params.push(minPrice);
  }

  const maxPrice = query.maxPrice !== undefined && query.maxPrice !== ''
    ? Math.round(Number(query.maxPrice) * 100)
    : null;
  if (maxPrice !== null && Number.isFinite(maxPrice) && maxPrice >= 0) {
    where.push('p.price_cents <= ?');
    params.push(maxPrice);
  }

  const minRating = query.minRating !== undefined && query.minRating !== ''
    ? Number(query.minRating)
    : null;
  if (minRating !== null && Number.isFinite(minRating) && minRating > 0) {
    where.push('COALESCE(pr.rating, 0) >= ?');
    params.push(clamp(minRating, 0, 5));
  }

  if (query.inStock === 'true' || query.inStock === '1') {
    where.push('p.stock > 0');
  }

  const sort = String(query.sort || 'featured');
  const orderBy = {
    featured: 'COALESCE(pr.review_count, 0) DESC, COALESCE(pr.rating, 0) DESC, p.created_at DESC',
    price_asc: 'p.price_cents ASC, p.name ASC',
    price_desc: 'p.price_cents DESC, p.name ASC',
    rating: 'COALESCE(pr.rating, 0) DESC, COALESCE(pr.review_count, 0) DESC',
    newest: 'p.created_at DESC',
    name: 'p.name ASC',
  }[sort] || 'COALESCE(pr.review_count, 0) DESC, p.created_at DESC';

  const page = clamp(toInt(query.page, 1), 1, 10000);
  const limit = clamp(toInt(query.limit, 12), 1, 48);
  const offset = (page - 1) * limit;
  const whereSql = `WHERE ${where.join(' AND ')}`;

  const total = db.prepare(
    `SELECT COUNT(*) AS count FROM (${PRODUCT_SELECT} ${whereSql})`
  ).get(...params).count;

  const rows = db.prepare(
    `${PRODUCT_SELECT} ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`
  ).all(...params, limit, offset);

  const priceRange = db.prepare(
    `SELECT MIN(p.price_cents) AS min_price, MAX(p.price_cents) AS max_price
     FROM products p JOIN vendors v ON v.id = p.vendor_id
     WHERE p.status = 'active' AND v.status = 'active'`
  ).get();

  const categoryFacets = db.prepare(
    `SELECT c.slug, c.name, COUNT(p.id) AS count
     FROM categories c
     LEFT JOIN products p ON p.category_id = c.id AND p.status = 'active'
     LEFT JOIN vendors v ON v.id = p.vendor_id AND v.status = 'active'
     WHERE p.id IS NULL OR v.id IS NOT NULL
     GROUP BY c.id ORDER BY c.name`
  ).all();

  const vendorFacets = db.prepare(
    `SELECT v.slug, v.name, COUNT(p.id) AS count
     FROM vendors v
     LEFT JOIN products p ON p.vendor_id = v.id AND p.status = 'active'
     WHERE v.status = 'active'
     GROUP BY v.id ORDER BY v.name`
  ).all();

  res.json({
    items: rows.map(publicProduct),
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
    facets: {
      categories: categoryFacets.map((row) => ({
        slug: row.slug,
        name: row.name,
        count: row.count,
      })),
      vendors: vendorFacets.map((row) => ({
        slug: row.slug,
        name: row.name,
        count: row.count,
      })),
      priceRange: {
        minCents: priceRange.min_price || 0,
        maxCents: priceRange.max_price || 0,
      },
    },
  });
}));

router.get('/products/:id', asyncHandler(async (req, res) => {
  const db = getDb();
  const id = toInt(req.params.id, null);
  if (!id) throw new ApiError(404, 'Product not found.', 'NOT_FOUND');

  const row = db.prepare(`${PRODUCT_SELECT} WHERE p.id = ?`).get(id);
  if (!row) throw new ApiError(404, 'Product not found.', 'NOT_FOUND');
  if (row.status !== 'active' && req.user?.role !== 'admin' && req.vendor?.id !== row.vendor_id) {
    throw new ApiError(404, 'Product not found.', 'NOT_FOUND');
  }

  const product = publicProduct(row);
  const reviews = db.prepare(
    `SELECT r.id, r.rating, r.title, r.body, r.created_at,
            u.name AS customer_name, u.company_name
     FROM reviews r
     JOIN users u ON u.id = r.customer_id
     WHERE r.product_id = ?
     ORDER BY r.created_at DESC LIMIT 20`
  ).all(id);

  const ratingRows = db.prepare(
    'SELECT rating, COUNT(*) AS count FROM reviews WHERE product_id = ? GROUP BY rating'
  ).all(id);
  const ratingCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const rating of ratingRows) ratingCounts[rating.rating] = rating.count;

  let canReview = false;
  let reviewOrderId = null;
  if (req.user?.role === 'customer') {
    const eligible = db.prepare(
      `SELECT o.id
       FROM orders o
       JOIN order_items oi ON oi.order_id = o.id
       WHERE o.customer_id = ? AND oi.product_id = ? AND o.status = 'completed'
         AND NOT EXISTS (
           SELECT 1 FROM reviews r WHERE r.product_id = ? AND r.customer_id = ?
         )
       ORDER BY o.created_at DESC LIMIT 1`
    ).get(req.user.id, id, id, req.user.id);
    if (eligible) {
      canReview = true;
      reviewOrderId = eligible.id;
    }
  }

  const related = db.prepare(
    `${PRODUCT_SELECT}
     WHERE p.category_id = ? AND p.id <> ? AND p.status = 'active' AND v.status = 'active'
     ORDER BY COALESCE(pr.rating, 0) DESC, p.created_at DESC LIMIT 4`
  ).all(row.category_id, id);

  res.json({
    product,
    reviews: reviews.map((review) => ({
      id: review.id,
      rating: review.rating,
      title: review.title,
      body: review.body,
      createdAt: review.created_at,
      customerName: review.customer_name,
      customerCompany: review.company_name,
    })),
    ratingCounts,
    canReview,
    reviewOrderId,
    related: related.map(publicProduct),
  });
}));

router.post('/products/:id/reviews', requireRole('customer'), asyncHandler(async (req, res) => {
  const db = getDb();
  const productId = toInt(req.params.id, null);
  const product = productId ? getProductById(db, productId) : null;
  if (!product || product.status !== 'active') {
    throw new ApiError(404, 'Product not found.', 'NOT_FOUND');
  }

  const body = req.body || {};
  const rating = integerValue(body.rating, 'Rating', { min: 1, max: 5 });
  const title = optionalString(body.title, 'Review title', { max: 120 });
  const reviewBody = requiredString(body.body, 'Review', { min: 5, max: 1500 });

  const eligible = db.prepare(
    `SELECT o.id
     FROM orders o
     JOIN order_items oi ON oi.order_id = o.id
     WHERE o.customer_id = ? AND oi.product_id = ? AND o.status = 'completed'
     ORDER BY o.created_at DESC LIMIT 1`
  ).get(req.user.id, productId);
  if (!eligible) {
    throw new ApiError(403, 'Only verified buyers with a completed order can review this product.', 'NOT_VERIFIED');
  }

  const existing = db.prepare(
    'SELECT id FROM reviews WHERE product_id = ? AND customer_id = ?'
  ).get(productId, req.user.id);
  if (existing) {
    throw new ApiError(409, 'You have already reviewed this product.', 'ALREADY_REVIEWED');
  }

  const info = db.prepare(
    `INSERT INTO reviews (product_id, customer_id, order_id, rating, title, body)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(productId, req.user.id, eligible.id, rating, title, reviewBody);

  const vendor = db.prepare('SELECT user_id FROM vendors WHERE id = ?').get(product.vendorId);
  if (vendor) {
    createNotification(db, vendor.user_id, {
      type: 'review',
      title: 'New verified review',
      message: `${req.user.name} reviewed ${product.name}.`,
      link: `#/product/${productId}`,
    });
  }

  res.status(201).json({ id: Number(info.lastInsertRowid), message: 'Review published.' });
}));

export default router;
