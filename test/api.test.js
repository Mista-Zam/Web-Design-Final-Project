import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Integration tests run against a throwaway SQLite database so the developer
 * database and demo data are never modified. The environment must be set
 * before the application modules are imported because config is resolved once.
 */
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'viridian-api-'));
process.env.DB_PATH = path.join(tempDir, 'viridian-test.db');
process.env.CSRF_SECRET = 'viridian-test-csrf-secret-not-for-production';
process.env.NODE_ENV = 'test';
process.env.RATE_LIMIT_MAX = '1000';
process.env.SENSITIVE_RATE_LIMIT_MAX = '500';

const { createApp } = await import('../backend/app/app.js');
const { closeDb, getDb } = await import('../backend/app/db/index.js');
const { createRateLimiter } = await import('../backend/app/middleware/rateLimit.js');
const { ApiError } = await import('../backend/app/services/utils.js');

const app = createApp({ seed: true });
const server = await new Promise((resolve) => {
  const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
});
const baseUrl = `http://127.0.0.1:${server.address().port}`;

function makeJar() {
  return { session: '', csrf: '' };
}

function cookieHeader(jar) {
  const parts = [];
  if (jar?.session) parts.push(`viridian_session=${jar.session}`);
  if (jar?.csrf) parts.push(`viridian_csrf=${jar.csrf}`);
  return parts.join('; ');
}

function setCookies(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const raw = headers.get('set-cookie');
  return raw ? raw.split(/,(?=[^;]+?=)/) : [];
}

function absorbCookies(jar, headers) {
  if (!jar) return;
  for (const cookie of setCookies(headers)) {
    const [pair] = cookie.split(';');
    const separator = pair.indexOf('=');
    if (separator < 0) continue;
    const name = pair.slice(0, separator).trim();
    const value = pair.slice(separator + 1);
    if (name === 'viridian_session') jar.session = value;
    if (name === 'viridian_csrf') jar.csrf = value;
  }
}

async function request(pathname, { method = 'GET', body, jar, csrf, headers = {} } = {}) {
  const requestHeaders = { Accept: 'application/json', ...headers };
  const cookie = cookieHeader(jar);
  if (cookie) requestHeaders.Cookie = cookie;
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json';

  if (method !== 'GET' && method !== 'HEAD') {
    const token = csrf !== undefined ? csrf : jar?.csrf;
    if (token) requestHeaders['X-CSRF-Token'] = token;
  }

  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  absorbCookies(jar, response.headers);

  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: response.status, headers: response.headers, data, text };
}

async function bootstrap(jar = makeJar()) {
  const response = await request('/api/auth/me', { jar });
  assert.equal(response.status, 200);
  assert.ok(jar.csrf, 'CSRF cookie should be bootstrapped');
  return jar;
}

async function login(email, password = 'demo1234') {
  const jar = await bootstrap(makeJar());
  const response = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    jar,
  });
  assert.equal(response.status, 200, `Login failed for ${email}: ${JSON.stringify(response.data)}`);
  assert.ok(jar.session, 'Session cookie should be set after login');
  return { jar, payload: response.data };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function openSse(jar) {
  const controller = new AbortController();
  const responsePromise = fetch(`${baseUrl}/api/notifications/stream`, {
    headers: {
      Accept: 'text/event-stream',
      Cookie: cookieHeader(jar),
    },
    signal: controller.signal,
  });

  return {
    controller,
    async nextEvent(eventName, timeoutMs = 5000) {
      const response = await responsePromise;
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type') || '', /text\/event-stream/);
      if (!this.reader) {
        this.reader = response.body.getReader();
        this.decoder = new TextDecoder();
        this.buffer = '';
      }
      const deadline = Date.now() + timeoutMs;

      while (true) {
        const separator = this.buffer.indexOf('\n\n');
        if (separator >= 0) {
          const raw = this.buffer.slice(0, separator);
          this.buffer = this.buffer.slice(separator + 2);
          const name = /^event: (.+)$/m.exec(raw)?.[1] || 'message';
          const dataLines = raw
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trimStart());
          if (name !== eventName) continue;
          const data = dataLines.join('\n');
          return data ? JSON.parse(data) : null;
        }

        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new Error(`Timed out waiting for SSE event "${eventName}"`);
        let timer;
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Timed out waiting for SSE event "${eventName}"`)), remaining);
        });
        let chunk;
        try {
          chunk = await Promise.race([this.reader.read(), timeout]);
        } finally {
          clearTimeout(timer);
        }
        if (chunk.done) throw new Error('SSE stream closed before the expected event arrived');
        this.buffer += this.decoder.decode(chunk.value, { stream: true });
      }
    },
    async close() {
      controller.abort();
      try {
        await this.reader?.cancel();
      } catch {
        // The aborted stream can reject the cancel; that is expected.
      }
    },
  };
}

after(async () => {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  closeDb();
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('Viridian Exchange API', async (t) => {
  let customer;
  let vendor;
  let admin;
  let products;
  let productA;
  let productB;
  let initialStockA;
  let initialStockB;
  let checkoutOrders = [];

  await t.test('every seeded account has activity data', async () => {
    const db = getDb();
    const accounts = db.prepare(`
      SELECT u.email, u.role,
        (SELECT COUNT(*) FROM notifications n WHERE n.user_id = u.id) AS notifications,
        (SELECT COUNT(*) FROM cart_items ci JOIN carts c ON c.id = ci.cart_id WHERE c.customer_id = u.id) AS cartItems,
        (SELECT COUNT(*) FROM products p JOIN vendors v ON v.id = p.vendor_id WHERE v.user_id = u.id) AS products
      FROM users u
      ORDER BY u.id
    `).all();

    assert.equal(accounts.length, 11);
    for (const account of accounts) {
      assert.ok(account.notifications > 0, `${account.email} should have seeded notifications`);
      if (account.role === 'customer') {
        assert.ok(account.cartItems > 0, `${account.email} should have a seeded cart`);
      }
      if (account.role === 'vendor') {
        assert.ok(account.products > 0, `${account.email} should have seeded products`);
      }
    }
  });

  await t.test('health check exposes security and rate-limit headers', async () => {
    const response = await request('/api/health');
    assert.equal(response.status, 200);
    assert.equal(response.data.ok, true);
    assert.match(response.headers.get('content-security-policy') || '', /default-src 'self'/);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
    assert.ok(Number(response.headers.get('ratelimit-limit')) > 0);
    assert.ok(response.headers.get('set-cookie')?.includes('viridian_csrf='));
  });

  await t.test('protected endpoints reject anonymous and cross-role access', async () => {
    const anonymous = await request('/api/admin/overview');
    assert.equal(anonymous.status, 401);
    assert.equal(anonymous.data.code, 'UNAUTHENTICATED');

    customer = await login('customer@demo.com');
    assert.equal(customer.payload.user.role, 'customer');
    assert.ok(customer.payload.user.email);

    const customerAdmin = await request('/api/admin/overview', { jar: customer.jar });
    assert.equal(customerAdmin.status, 403);
    assert.equal(customerAdmin.data.code, 'FORBIDDEN');

    const customerVendor = await request('/api/vendor/overview', { jar: customer.jar });
    assert.equal(customerVendor.status, 403);
    assert.equal(customerVendor.data.code, 'FORBIDDEN');

    vendor = await login('vendor@demo.com');
    assert.equal(vendor.payload.user.role, 'vendor');
    assert.ok(vendor.payload.vendor?.id);

    const vendorAdmin = await request('/api/admin/overview', { jar: vendor.jar });
    assert.equal(vendorAdmin.status, 403);
    assert.equal(vendorAdmin.data.code, 'FORBIDDEN');

    admin = await login('admin@demo.com');
    assert.equal(admin.payload.user.role, 'admin');
  });

  await t.test('mutations require a valid CSRF token', async () => {
    const jar = await bootstrap(makeJar());
    const missing = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'customer@demo.com', password: 'demo1234' },
      jar,
      csrf: null,
    });
    assert.equal(missing.status, 403);
    assert.equal(missing.data.code, 'CSRF_INVALID');

    const invalid = await request('/api/auth/login', {
      method: 'POST',
      body: { email: 'customer@demo.com', password: 'demo1234' },
      jar,
      csrf: 'not-a-valid-token',
    });
    assert.equal(invalid.status, 403);
    assert.equal(invalid.data.code, 'CSRF_INVALID');
  });

  await t.test('catalog supports filtering, facets, and safe search input', async () => {
    const response = await request('/api/products?limit=48&inStock=true', { jar: customer.jar });
    assert.equal(response.status, 200);
    assert.ok(response.data.items.length >= 10);
    assert.ok(response.data.pagination.total >= response.data.items.length);
    assert.ok(Array.isArray(response.data.facets.categories));
    assert.ok(Array.isArray(response.data.facets.vendors));
    products = response.data.items;

    const filtered = await request('/api/products?q=fertilizer&limit=48', { jar: customer.jar });
    assert.equal(filtered.status, 200);
    assert.ok(filtered.data.items.length > 0);
    assert.ok(filtered.data.items.every((product) =>
      `${product.name} ${product.description} ${product.sku} ${product.vendorName}`.toLowerCase().includes('fertilizer')));

    const firstVendor = products[0].vendorSlug;
    const vendorFiltered = await request(`/api/products?vendor=${encodeURIComponent(firstVendor)}&limit=48`, { jar: customer.jar });
    assert.equal(vendorFiltered.status, 200);
    assert.ok(vendorFiltered.data.items.length > 0);
    assert.ok(vendorFiltered.data.items.every((product) => product.vendorSlug === firstVendor));

    const injection = await request(`/api/products?q=${encodeURIComponent("' OR 1=1 --")}`, { jar: customer.jar });
    assert.equal(injection.status, 200);
    assert.equal(injection.data.items.length, 0, 'parameterized search must not be injectable');

    // Anchor the first product to the demo vendor account used below so the
    // vendor workspace test always has one of its own pending orders.
    productA = products.find((product) =>
      product.vendorSlug === 'green-valley-supply' && product.stock >= product.minOrderQty);
    assert.ok(productA, 'Expected an in-stock Green Valley Supply product');
    productB = products.find((product) =>
      product.vendorId !== productA.vendorId && product.stock >= product.minOrderQty);
    assert.ok(productB, 'Expected in-stock products from at least two vendors');
    initialStockA = productA.stock;
    initialStockB = productB.stock;
  });

  await t.test('cart persists and checkout creates one order per vendor atomically', async () => {
    // The seeded customer account starts with a demo cart. Clear it so this
    // test observes only the two products it adds below.
    const cleared = await request('/api/cart', { method: 'DELETE', jar: customer.jar });
    assert.equal(cleared.status, 200);

    const addA = await request('/api/cart/items', {
      method: 'POST',
      body: { productId: productA.id, quantity: productA.minOrderQty },
      jar: customer.jar,
    });
    assert.equal(addA.status, 201, JSON.stringify(addA.data));
    assert.ok(addA.data.cart.groups.length >= 1);

    const cart = await request('/api/cart', { jar: customer.jar });
    assert.equal(cart.status, 200);
    const itemA = cart.data.cart.groups
      .flatMap((group) => group.items)
      .find((item) => item.productId === productA.id);
    assert.ok(itemA);

    const updated = await request(`/api/cart/items/${itemA.id}`, {
      method: 'PATCH',
      body: { quantity: productA.minOrderQty + 1 },
      jar: customer.jar,
    });
    assert.equal(updated.status, 200);
    const updatedItem = updated.data.cart.groups
      .flatMap((group) => group.items)
      .find((item) => item.id === itemA.id);
    assert.equal(updatedItem.quantity, productA.minOrderQty + 1);

    const addB = await request('/api/cart/items', {
      method: 'POST',
      body: { productId: productB.id, quantity: productB.minOrderQty },
      jar: customer.jar,
    });
    assert.equal(addB.status, 201, JSON.stringify(addB.data));

    const checkout = await request('/api/orders', {
      method: 'POST',
      body: {
        shippingName: 'API Test Buyer',
        shippingPhone: '+63 917 555 0100',
        shippingAddress: '123 Integration Test Street',
        shippingCity: 'Quezon City',
        shippingProvince: 'Metro Manila',
        shippingPostalCode: '1100',
        paymentMethod: 'bank_transfer',
        notes: 'Created by the automated API test suite.',
      },
      jar: customer.jar,
    });
    assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
    assert.equal(checkout.data.orders.length, 2);
    assert.ok(checkout.data.orders.every((order) => order.status === 'pending'));
    assert.ok(checkout.data.orders.every((order) => order.items.length === 1));
    checkoutOrders = checkout.data.orders;

    const afterCheckout = await request('/api/cart', { jar: customer.jar });
    assert.equal(afterCheckout.status, 200);
    assert.equal(afterCheckout.data.cart.groups.length, 0);

    const productAAfter = await request(`/api/products/${productA.id}`, { jar: customer.jar });
    const productBAfter = await request(`/api/products/${productB.id}`, { jar: customer.jar });
    assert.equal(productAAfter.data.product.stock, initialStockA - productA.minOrderQty - 1);
    assert.equal(productBAfter.data.product.stock, initialStockB - productB.minOrderQty);

    const orderId = checkoutOrders[0].id;
    const detail = await request(`/api/orders/${orderId}`, { jar: customer.jar });
    assert.equal(detail.status, 200);
    assert.ok(detail.data.events.length >= 1);

    // Cancel the second vendor's order, leaving the first vendor's order
    // pending for the vendor-workspace test below.
    const cancelledOrder = checkoutOrders.find((order) => order.items[0].productId === productB.id);
    assert.ok(cancelledOrder);
    const cancellation = await request(`/api/orders/${cancelledOrder.id}/cancel`, {
      method: 'POST',
      jar: customer.jar,
    });
    assert.equal(cancellation.status, 200, JSON.stringify(cancellation.data));
    assert.equal(cancellation.data.order.status, 'cancelled');

    const productAfterCancel = await request(`/api/products/${productB.id}`, { jar: customer.jar });
    assert.equal(productAfterCancel.data.product.stock, initialStockB);
  });

  await t.test('vendor workspace updates inventory and order status', async () => {
    const overview = await request('/api/vendor/overview', { jar: vendor.jar });
    assert.equal(overview.status, 200);
    assert.ok(overview.data.kpis);

    const orders = await request('/api/vendor/orders?status=pending', { jar: vendor.jar });
    assert.equal(orders.status, 200);
    const pending = orders.data.orders.find((order) =>
      order.status === 'pending' && checkoutOrders.some((created) => created.id === order.id));
    assert.ok(pending, 'Expected at least one pending vendor order');

    const statusUpdate = await request(`/api/vendor/orders/${pending.id}/status`, {
      method: 'PATCH',
      body: { status: 'processing', note: 'Accepted by the API test suite.' },
      jar: vendor.jar,
    });
    assert.equal(statusUpdate.status, 200, JSON.stringify(statusUpdate.data));
    assert.equal(statusUpdate.data.order.status, 'processing');

    const analytics = await request('/api/vendor/analytics?range=30d', { jar: vendor.jar });
    assert.equal(analytics.status, 200);
    assert.ok(Array.isArray(analytics.data.series));
    assert.ok(analytics.data.series.length > 0);

    const inventory = await request('/api/vendor/inventory', { jar: vendor.jar });
    assert.equal(inventory.status, 200);
    const inventoryProduct = inventory.data.products.find((product) => product.id === productA.id);
    assert.ok(inventoryProduct);

    const restock = await request(`/api/vendor/inventory/${productA.id}/adjust`, {
      method: 'POST',
      body: { delta: 2, note: 'Automated test restock.' },
      jar: vendor.jar,
    });
    assert.equal(restock.status, 200, JSON.stringify(restock.data));
    assert.equal(restock.data.product.stock, inventoryProduct.stock + 2);

    const undo = await request(`/api/vendor/inventory/${productA.id}/adjust`, {
      method: 'POST',
      body: { delta: -2, note: 'Automated test restock reversal.' },
      jar: vendor.jar,
    });
    assert.equal(undo.status, 200);
    assert.equal(undo.data.product.stock, inventoryProduct.stock);

    const notifications = await request('/api/notifications', { jar: customer.jar });
    assert.equal(notifications.status, 200);
    assert.ok(notifications.data.notifications.some((notification) =>
      notification.type === 'order_status' && notification.title.includes(`#${pending.id}`)));
  });

  await t.test('admin governance and audit trail record sensitive mutations', async () => {
    const overview = await request('/api/admin/overview', { jar: admin.jar });
    assert.equal(overview.status, 200);
    assert.ok(overview.data.kpis);
    assert.ok(Array.isArray(overview.data.revenueSeries));

    const users = await request('/api/admin/users', { jar: admin.jar });
    assert.equal(users.status, 200);
    assert.ok(users.data.users.length >= 11);

    const orders = await request('/api/admin/orders', { jar: admin.jar });
    assert.equal(orders.status, 200);
    assert.ok(orders.data.orders.length > 0);

    const vendorId = productA.vendorId;
    const suspend = await request(`/api/admin/vendors/${vendorId}/status`, {
      method: 'PATCH',
      body: { status: 'pending' },
      jar: admin.jar,
    });
    assert.equal(suspend.status, 200, JSON.stringify(suspend.data));
    assert.equal(suspend.data.vendor.status, 'pending');

    const restore = await request(`/api/admin/vendors/${vendorId}/status`, {
      method: 'PATCH',
      body: { status: 'active' },
      jar: admin.jar,
    });
    assert.equal(restore.status, 200);
    assert.equal(restore.data.vendor.status, 'active');

    await delay(100);
    const audit = await request('/api/admin/audit-logs?limit=200', { jar: admin.jar });
    assert.equal(audit.status, 200);
    assert.ok(audit.data.logs.length > 0);
    assert.ok(audit.data.summary.total >= audit.data.logs.length);

    const actions = new Set(audit.data.logs.map((log) => log.action));
    for (const expected of ['auth.login', 'vendor.status.update', 'order.status.update', 'inventory.adjust']) {
      assert.ok(actions.has(expected), `Expected audit action ${expected}`);
    }

    const filtered = await request('/api/admin/audit-logs?action=vendor.status.update&limit=20', { jar: admin.jar });
    assert.equal(filtered.status, 200);
    assert.ok(filtered.data.logs.length >= 2);
    assert.ok(filtered.data.logs.every((log) => log.action === 'vendor.status.update'));
    assert.ok(filtered.data.logs.some((log) => log.actorEmail === 'admin@demo.com'));
    assert.ok(filtered.data.logs.every((log) => log.ipAddress));
  });

  await t.test('SSE streams new notifications without polling', async () => {
    const stream = openSse(vendor.jar);
    try {
      const ready = await stream.nextEvent('ready');
      assert.ok(ready.connectedAt);

      const vendorId = vendor.payload.vendor.id;
      const update = await request(`/api/admin/vendors/${vendorId}/status`, {
        method: 'PATCH',
        body: { status: 'active' },
        jar: admin.jar,
      });
      assert.equal(update.status, 200);

      const notification = await stream.nextEvent('notification');
      assert.equal(notification.type, 'account');
      assert.match(notification.title, /Vendor account active/);
      assert.equal(notification.isRead, false);
    } finally {
      await stream.close();
    }
  });

  await t.test('rate limiter rejects requests over the configured window', () => {
    const limiter = createRateLimiter({ windowMs: 60_000, max: 2 });
    const headers = {};
    const response = {
      setHeader(name, value) {
        headers[name] = value;
      },
    };
    const requestObject = { method: 'GET', ip: '203.0.113.10' };
    let allowed = 0;
    let rejected = null;
    const next = (error) => {
      if (error) rejected = error;
      else allowed += 1;
    };

    limiter(requestObject, response, next);
    limiter(requestObject, response, next);
    limiter(requestObject, response, next);

    assert.equal(allowed, 2);
    assert.ok(rejected instanceof ApiError);
    assert.equal(rejected.status, 429);
    assert.equal(rejected.code, 'RATE_LIMITED');
    assert.equal(headers['RateLimit-Limit'], '2');
    assert.ok(headers['Retry-After']);
  });

  await t.test('server-side validation rejects incomplete checkout data', async () => {
    const response = await request('/api/orders', {
      method: 'POST',
      body: { shippingName: 'A' },
      jar: customer.jar,
    });
    assert.equal(response.status, 422);
    assert.equal(response.data.code, 'VALIDATION_ERROR');
  });
});
