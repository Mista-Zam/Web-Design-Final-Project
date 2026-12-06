export const state = {
  user: null,
  vendor: null,
  cartCount: 0,
  unreadNotifications: 0,
  csrfToken: '',
};

export class ApiError extends Error {
  constructor(status, message, code = 'ERROR', details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function readCookie(name) {
  const prefix = `${name}=`;
  for (const chunk of document.cookie.split(';')) {
    const value = chunk.trim();
    if (value.startsWith(prefix)) return decodeURIComponent(value.slice(prefix.length));
  }
  return '';
}

async function fetchCsrfToken() {
  const response = await fetch('/api/auth/csrf', {
    method: 'GET',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new ApiError(response.status, 'Could not establish a secure session.', 'CSRF_BOOTSTRAP');
  const data = await response.json();
  state.csrfToken = data.csrfToken || readCookie('viridian_csrf');
  return state.csrfToken;
}

export async function ensureCsrf(force = false) {
  if (!force && state.csrfToken) return state.csrfToken;
  const cookieToken = readCookie('viridian_csrf');
  if (!force && cookieToken) {
    state.csrfToken = cookieToken;
    return cookieToken;
  }
  return fetchCsrfToken();
}

async function request(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  const init = { method, headers, credentials: 'same-origin' };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  if (method !== 'GET' && method !== 'HEAD') {
    headers['X-CSRF-Token'] = await ensureCsrf();
  }

  let response = await fetch(path, init);
  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }

  if (!response.ok && response.status === 403 && String(data?.code || '').startsWith('CSRF') && options.retry !== false) {
    await ensureCsrf(true);
    return request(path, { ...options, retry: false });
  }

  if (!response.ok) {
    if (response.status === 401 && data?.code === 'UNAUTHENTICATED') {
      state.user = null;
      state.vendor = null;
      window.dispatchEvent(new CustomEvent('auth:expired'));
    }
    throw new ApiError(
      response.status,
      data?.error || `Request failed with status ${response.status}.`,
      data?.code || 'ERROR',
      data?.details || null
    );
  }

  return data;
}

function queryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) search.set(key, value.join(','));
    } else {
      search.set(key, String(value));
    }
  }
  const result = search.toString();
  return result ? `?${result}` : '';
}

export function applySession(payload) {
  if (!payload) {
    state.user = null;
    state.vendor = null;
    state.cartCount = 0;
    state.unreadNotifications = 0;
    return;
  }
  state.user = payload.user || null;
  state.vendor = payload.vendor || null;
  state.cartCount = payload.cartCount ?? state.cartCount ?? 0;
  state.unreadNotifications = payload.unreadNotifications ?? state.unreadNotifications ?? 0;
}

export function resetSession() {
  applySession(null);
}

export const api = {
  auth: {
    me: () => request('/api/auth/me'),
    csrf: () => fetchCsrfToken(),
    login: (body) => request('/api/auth/login', { method: 'POST', body }),
    register: (body) => request('/api/auth/register', { method: 'POST', body }),
    logout: () => request('/api/auth/logout', { method: 'POST' }),
    updateProfile: (body) => request('/api/auth/profile', { method: 'PATCH', body }),
  },
  catalog: {
    categories: () => request('/api/categories'),
    vendors: () => request('/api/vendors'),
    vendor: (slug) => request(`/api/vendors/${encodeURIComponent(slug)}`),
    products: (params) => request(`/api/products${queryString(params)}`),
    product: (id) => request(`/api/products/${id}`),
    review: (id, body) => request(`/api/products/${id}/reviews`, { method: 'POST', body }),
  },
  cart: {
    get: () => request('/api/cart'),
    addItem: (productId, quantity) => request('/api/cart/items', { method: 'POST', body: { productId, quantity } }),
    updateItem: (id, quantity) => request(`/api/cart/items/${id}`, { method: 'PATCH', body: { quantity } }),
    removeItem: (id) => request(`/api/cart/items/${id}`, { method: 'DELETE' }),
    clear: () => request('/api/cart', { method: 'DELETE' }),
  },
  orders: {
    create: (body) => request('/api/orders', { method: 'POST', body }),
    list: (params = {}) => request(`/api/orders${queryString(params)}`),
    get: (id) => request(`/api/orders/${id}`),
    cancel: (id) => request(`/api/orders/${id}/cancel`, { method: 'POST' }),
  },
  vendor: {
    overview: () => request('/api/vendor/overview'),
    products: (params = {}) => request(`/api/vendor/products${queryString(params)}`),
    createProduct: (body) => request('/api/vendor/products', { method: 'POST', body }),
    updateProduct: (id, body) => request(`/api/vendor/products/${id}`, { method: 'PATCH', body }),
    archiveProduct: (id) => request(`/api/vendor/products/${id}`, { method: 'DELETE' }),
    inventory: (params = {}) => request(`/api/vendor/inventory${queryString(params)}`),
    adjustStock: (id, body) => request(`/api/vendor/inventory/${id}/adjust`, { method: 'POST', body }),
    orders: (params = {}) => request(`/api/vendor/orders${queryString(params)}`),
    order: (id) => request(`/api/vendor/orders/${id}`),
    updateOrderStatus: (id, body) => request(`/api/vendor/orders/${id}/status`, { method: 'PATCH', body }),
    analytics: (range) => request(`/api/vendor/analytics${queryString({ range })}`),
    profile: () => request('/api/vendor/profile'),
    updateProfile: (body) => request('/api/vendor/profile', { method: 'PATCH', body }),
  },
  admin: {
    overview: () => request('/api/admin/overview'),
    vendors: () => request('/api/admin/vendors'),
    updateVendorStatus: (id, status) => request(`/api/admin/vendors/${id}/status`, { method: 'PATCH', body: { status } }),
    users: () => request('/api/admin/users'),
    orders: (params = {}) => request(`/api/admin/orders${queryString(params)}`),
    auditLogs: (params = {}) => request(`/api/admin/audit-logs${queryString(params)}`),
  },
  notifications: {
    list: () => request('/api/notifications'),
    markRead: (id) => request(`/api/notifications/${id}/read`, { method: 'PATCH' }),
    markAllRead: () => request('/api/notifications/read-all', { method: 'POST' }),
  },
};
