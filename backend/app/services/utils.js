import crypto from 'node:crypto';
import { afterCommit } from '../db/index.js';
import { publishNotification, serializeNotification } from './notifications.js';

export class ApiError extends Error {
  constructor(status, message, code = 'ERROR', details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function nowIso() {
  return new Date().toISOString();
}

export function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'item';
}

export function uniqueSlug(base, exists) {
  const root = slugify(base);
  let candidate = root;
  let counter = 2;
  while (exists(candidate)) {
    candidate = `${root}-${counter}`;
    counter += 1;
  }
  return candidate;
}

export function parseId(value) {
  const id = Number.parseInt(value, 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export function parseMoneyToCents(value) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return null;
  return Math.round(number * 100);
}

export function toInt(value, fallback = null) {
  const number = Number.parseInt(value, 10);
  return Number.isFinite(number) ? number : fallback;
}

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function orderNumber() {
  const stamp = new Date().toISOString().slice(0, 10).replaceAll('-', '');
  const random = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `VRD-${stamp}-${random}`;
}

export function randomToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function money(cents) {
  return `₱${(Number(cents || 0) / 100).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function isoDateDaysAgo(days, hour = 9) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
}

export function startOfDayIso(daysAgo = 0) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - daysAgo);
  date.setUTCHours(0, 0, 0, 0);
  return date.toISOString();
}

export function dateKey(value) {
  return String(value).slice(0, 10);
}

export function monthKey(value) {
  return String(value).slice(0, 7);
}

export function createNotification(db, userId, { type, title, message = null, link = null }) {
  const info = db.prepare(
    `INSERT INTO notifications (user_id, type, title, message, link)
     VALUES (?, ?, ?, ?, ?)`
  ).run(userId, type, title, message, link);
  const row = db.prepare('SELECT * FROM notifications WHERE id = ?').get(Number(info.lastInsertRowid));
  if (row) {
    afterCommit(() => publishNotification(userId, serializeNotification(row)));
  }
  return row;
}

export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    companyName: row.company_name,
    phone: row.phone,
    createdAt: row.created_at,
  };
}

export function publicVendor(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    logoUrl: row.logo_url,
    location: row.location,
    status: row.status,
    rating: row.rating ?? 0,
    reviewCount: row.review_count ?? 0,
    createdAt: row.created_at,
  };
}

export function publicProduct(row) {
  if (!row) return null;
  return {
    id: row.id,
    vendorId: row.vendor_id,
    vendorName: row.vendor_name,
    vendorSlug: row.vendor_slug,
    vendorLocation: row.vendor_location,
    vendorRating: row.vendor_rating,
    categoryId: row.category_id,
    categoryName: row.category_name,
    categorySlug: row.category_slug,
    name: row.name,
    slug: row.slug,
    description: row.description,
    sku: row.sku,
    priceCents: row.price_cents,
    compareAtCents: row.compare_at_cents,
    stock: row.stock,
    lowStockThreshold: row.low_stock_threshold,
    minOrderQty: row.min_order_qty,
    unit: row.unit,
    rating: row.rating ?? 0,
    reviewCount: row.review_count ?? 0,
    imageUrl: row.image_url,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    stockStatus: row.stock <= 0 ? 'out' : row.stock <= row.low_stock_threshold ? 'low' : 'in',
  };
}
