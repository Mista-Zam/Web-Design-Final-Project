import { ApiError } from './utils.js';

export function fail(message, field = null) {
  throw new ApiError(422, message, 'VALIDATION_ERROR', field ? { field } : null);
}

export function requiredString(value, field, { min = 1, max = 500 } = {}) {
  if (typeof value !== 'string') fail(`${field} is required.`, field);
  const trimmed = value.trim();
  if (trimmed.length < min) fail(`${field} must be at least ${min} characters.`, field);
  if (trimmed.length > max) fail(`${field} must be ${max} characters or fewer.`, field);
  return trimmed;
}

export function optionalString(value, field, { max = 2000 } = {}) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') fail(`${field} must be text.`, field);
  const trimmed = value.trim();
  if (trimmed.length > max) fail(`${field} must be ${max} characters or fewer.`, field);
  return trimmed || null;
}

export function validEmail(value) {
  const email = requiredString(value, 'Email', { max: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail('Enter a valid email address.', 'email');
  return email;
}

export function validPassword(value) {
  if (typeof value !== 'string' || value.length < 8) {
    fail('Password must be at least 8 characters.', 'password');
  }
  if (value.length > 128) fail('Password must be 128 characters or fewer.', 'password');
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) {
    fail('Password must contain at least one letter and one number.', 'password');
  }
  return value;
}

export function enumValue(value, field, allowed) {
  if (!allowed.includes(value)) fail(`${field} must be one of: ${allowed.join(', ')}.`, field);
  return value;
}

export function integerValue(value, field, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isInteger(number) || number < min || number > max) {
    fail(`${field} must be a whole number between ${min} and ${max}.`, field);
  }
  return number;
}

export function moneyToCents(value, field, { min = 0, max = 100000000 } = {}) {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isFinite(number) || number < min || number > max) {
    fail(`${field} must be a valid amount.`, field);
  }
  return Math.round(number * 100);
}

export function safeImageUrl(value, field = 'Image URL') {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') fail(`${field} must be text.`, field);
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 1000) fail(`${field} is too long.`, field);
  if (trimmed.startsWith('/static/images/') && !trimmed.includes('..')) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      fail(`${field} must use http, https, or a local image path.`, field);
    }
    return url.toString();
  } catch {
    fail(`${field} is not a valid URL.`, field);
  }
}

export function booleanValue(value) {
  return value === true || value === 'true' || value === 1 || value === '1';
}
