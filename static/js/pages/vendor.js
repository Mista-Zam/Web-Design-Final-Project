import { api } from '../api.js';
import {
  icon,
  e,
  toast,
  formatMoney,
  formatCompactMoney,
  formatNumber,
  formatDate,
  formatDateTime,
  formatMonth,
  safeImageUrl,
  statusBadge,
  stockBadge,
  stars,
  avatarHtml,
  emptyState,
  skeletonRows,
  statusTabsHtml,
  orderCardHtml,
  showModal,
  confirmDialog,
  setButtonLoading,
  applyApiError,
  fieldError,
  clearFieldErrors,
  debounce,
  renderRevenueChart,
  renderDoughnutChart,
} from '../ui.js';

const ORDER_STATUSES = [
  { value: 'all', label: 'All orders' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const TRANSITIONS = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['completed'],
  completed: [],
  cancelled: [],
};

function heading(eyebrow, title, subtitle, actions = '') {
  return `
    <div class="page-heading">
      <div><span class="eyebrow">${e(eyebrow)}</span><h1>${e(title)}</h1><p>${e(subtitle)}</p></div>
      ${actions ? `<div class="page-heading-actions">${actions}</div>` : ''}
    </div>
  `;
}

function vendorBanner(vendor, actions = '') {
  return `
    <section class="vendor-banner">
      ${avatarHtml(vendor.name)}
      <div>
        <h1>${e(vendor.name)}</h1>
        <p>${icon('map-pin', 12)} ${e(vendor.location || 'Philippines')} · ${statusBadge(vendor.status)} · ${stars(vendor.rating, vendor.reviewCount)}</p>
      </div>
      <div class="banner-actions">${actions}</div>
    </section>
  `;
}

function kpiGrid(cards) {
  return `<div class="kpi-grid">${cards.join('')}</div>`;
}

function kpi({ label, value, note = '', iconName = 'chart', tone = '' }) {
  return `
    <div class="kpi-card">
      <span class="kpi-icon ${e(tone)}">${icon(iconName, 18)}</span>
      <div class="kpi-label">${e(label)}</div>
      <div class="kpi-value">${value}</div>
      ${note ? `<div class="kpi-note">${e(note)}</div>` : ''}
    </div>
  `;
}

function moneyInput(cents) {
  if (cents === null || cents === undefined || cents === '') return '';
  return (Number(cents) / 100).toFixed(2);
}

function productImage(product) {
  return `<img src="${e(safeImageUrl(product.imageUrl))}" alt="" loading="lazy">`;
}

function topProductRow(product, index) {
  return `
    <div class="top-product-row">
      <span class="rank">#${index + 1}</span>
      ${productImage(product)}
      <div class="info"><strong>${e(product.name)}</strong><span>${formatNumber(product.units)} units · ${e(product.sku)}</span></div>
      <div class="value">${formatCompactMoney(product.revenueCents)}</div>
    </div>
  `;
}

export async function renderOverview(container, ctx) {
  container.innerHTML = '<div class="d-flex justify-content-center py-5"><div class="spinner-border" style="color:var(--leaf)" role="status"></div></div>';
  let data;
  try {
    data = await api.vendor.overview();
  } catch (error) {
    container.innerHTML = emptyState({
      iconName: 'alert-triangle',
      title: 'Could not load your workspace',
      message: error.message,
      action: '<button class="btn btn-brand" type="button" data-retry>Try again</button>',
    });
    container.querySelector('[data-retry]')?.addEventListener('click', () => renderOverview(container, ctx));
    return;
  }

  const { vendor, kpis, revenueSeries, recentOrders, lowStockProducts, topProducts } = data;
  container.innerHTML = `
    ${vendorBanner(vendor, `
      <a class="btn btn-outline-brand btn-sm btn-icon" href="#/vendor/products">${icon('package', 14)} Products</a>
      <a class="btn btn-gold btn-sm btn-icon" href="#/vendor/orders">${icon('orders', 14)} Orders</a>
    `)}
    ${kpiGrid([
      kpi({ label: 'Revenue · 30 days', value: formatCompactMoney(kpis.revenueCents), note: `${formatNumber(kpis.orders)} orders · ${formatNumber(kpis.units)} units`, iconName: 'money' }),
      kpi({ label: 'Average order', value: formatCompactMoney(kpis.averageOrderCents), note: 'Across non-cancelled orders', iconName: 'chart', tone: 'gold' }),
      kpi({ label: 'Pending orders', value: formatNumber(kpis.pendingOrders), note: 'Waiting for processing', iconName: 'clock', tone: 'info' }),
      kpi({ label: 'Low-stock SKUs', value: formatNumber(kpis.lowStock), note: 'At or below threshold', iconName: 'alert-triangle', tone: 'danger' }),
    ])}
    <div class="row g-3 mb-3">
      <div class="col-12 col-xl-8">
        <section class="panel h-100">
          <div class="panel-header"><div><h2>Revenue trend</h2><p>Last 14 days of non-cancelled vendor orders.</p></div><span class="badge-soft">${icon('chart', 12)} Live API</span></div>
          <div class="panel-body"><div class="chart-wrap"><canvas id="overviewRevenueChart" aria-label="Revenue trend chart" role="img"></canvas></div></div>
        </section>
      </div>
      <div class="col-12 col-xl-4">
        <section class="panel h-100">
          <div class="panel-header"><div><h2>Stock alerts</h2><p>Replenish before you oversell.</p></div><a class="btn btn-sm btn-outline-brand" href="#/vendor/inventory">Inventory</a></div>
          <div class="panel-body">
            ${lowStockProducts.length ? lowStockProducts.map((product) => `
              <div class="low-stock-row">
                ${productImage(product)}
                <div class="info"><strong>${e(product.name)}</strong><span>${e(product.sku)} · threshold ${formatNumber(product.lowStockThreshold)}</span></div>
                <span class="badge-status ${product.stock <= 0 ? 'out' : 'low'}">${formatNumber(product.stock)} left</span>
              </div>
            `).join('') : '<p class="fs-12 text-muted-soft mb-0">Every active SKU is above its low-stock threshold.</p>'}
          </div>
        </section>
      </div>
    </div>
    <div class="row g-3">
      <div class="col-12 col-xl-7">
        <section class="panel h-100">
          <div class="panel-header"><div><h2>Recent orders</h2><p>Newest vendor orders across all statuses.</p></div><a class="btn btn-sm btn-outline-brand" href="#/vendor/orders">View all</a></div>
          <div class="panel-body tight scroll-x">
            ${recentOrders.length ? `
              <table class="table-clean">
                <thead><tr><th>Order</th><th>Customer</th><th>Lines</th><th>Total</th><th>Status</th></tr></thead>
                <tbody>
                  ${recentOrders.map((order) => `
                    <tr>
                      <td><strong>#${Number(order.id)}</strong><div class="fs-12 text-muted-soft">${formatDate(order.createdAt)}</div></td>
                      <td>${e(order.customerName)}<div class="fs-12 text-muted-soft">${e(order.customerCompany || order.customerEmail || '')}</div></td>
                      <td>${formatNumber(order.items.length)}</td>
                      <td><strong>${formatMoney(order.totalCents)}</strong></td>
                      <td>${statusBadge(order.status)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : '<div class="p-4">' + emptyState({ iconName: 'orders', title: 'No orders yet', message: 'Orders from buyers will appear here.' }) + '</div>'}
          </div>
        </section>
      </div>
      <div class="col-12 col-xl-5">
        <section class="panel h-100">
          <div class="panel-header"><div><h2>Top products</h2><p>Revenue over the last 30 days.</p></div><a class="btn btn-sm btn-outline-brand" href="#/vendor/analytics">Analytics</a></div>
          <div class="panel-body">
            ${topProducts.length ? topProducts.map(topProductRow).join('') : '<p class="fs-12 text-muted-soft mb-0">No product sales in this period.</p>'}
          </div>
        </section>
      </div>
    </div>
  `;

  renderRevenueChart(container.querySelector('#overviewRevenueChart'), revenueSeries, {
    label: 'Revenue',
    labelFormatter: (row) => formatDate(row.date),
    maxTicks: 7,
  });
}

function productRows(products) {
  if (!products.length) {
    return `<tr><td colspan="6">${emptyState({ iconName: 'package', title: 'No products found', message: 'Create your first product or adjust the filters.' })}</td></tr>`;
  }
  return products.map((product) => `
    <tr>
      <td>
        <div class="table-product">
          ${productImage(product)}
          <div><strong>${e(product.name)}</strong><span>${e(product.sku)}</span></div>
        </div>
      </td>
      <td>${e(product.categoryName)}</td>
      <td><strong>${formatMoney(product.priceCents)}</strong><div class="fs-12 text-muted-soft">/ ${e(product.unit)}</div></td>
      <td>${stockBadge(product.stock, product.lowStockThreshold)}<div class="fs-12 text-muted-soft mt-1">${formatNumber(product.stock)} on hand</div></td>
      <td>${statusBadge(product.status)}</td>
      <td>
        <div class="table-actions">
          <button class="btn btn-outline-brand" type="button" data-edit-product="${Number(product.id)}">${icon('edit', 12)} Edit</button>
          ${product.status !== 'archived' ? `<button class="btn btn-danger-soft" type="button" data-archive-product="${Number(product.id)}">${icon('trash', 12)} Archive</button>` : ''}
        </div>
      </td>
    </tr>
  `).join('');
}

function productForm(product, categories) {
  const isEdit = Boolean(product);
  return `
    <form id="productForm" class="row g-3" novalidate>
      <div class="col-12 col-md-8">
        <label class="form-label" for="productName">Product name</label>
        <input class="form-control" id="productName" name="name" required minlength="2" maxlength="180" value="${e(product?.name || '')}">
      </div>
      <div class="col-12 col-md-4">
        <label class="form-label" for="productSku">SKU</label>
        <input class="form-control" id="productSku" name="sku" required minlength="2" maxlength="60" value="${e(product?.sku || '')}">
      </div>
      <div class="col-12 col-md-6">
        <label class="form-label" for="productCategory">Category</label>
        <select class="form-select" id="productCategory" name="categoryId" required>
          <option value="">Choose a category</option>
          ${categories.map((category) => `<option value="${Number(category.id)}" ${Number(product?.categoryId) === Number(category.id) ? 'selected' : ''}>${e(category.name)}</option>`).join('')}
        </select>
      </div>
      <div class="col-6 col-md-3">
        <label class="form-label" for="productPrice">Price (₱)</label>
        <input class="form-control" id="productPrice" name="price" type="number" required min="0.01" max="10000000" step="0.01" value="${e(moneyInput(product?.priceCents))}">
      </div>
      <div class="col-6 col-md-3">
        <label class="form-label" for="productCompare">Compare at (₱)</label>
        <input class="form-control" id="productCompare" name="compareAt" type="number" min="0" max="10000000" step="0.01" value="${e(moneyInput(product?.compareAtCents))}">
      </div>
      <div class="col-6 col-md-3">
        <label class="form-label" for="productStock">Stock</label>
        <input class="form-control" id="productStock" name="stock" type="number" required min="0" max="1000000" step="1" value="${Number(product?.stock ?? 0)}">
      </div>
      <div class="col-6 col-md-3">
        <label class="form-label" for="productLowStock">Low-stock alert</label>
        <input class="form-control" id="productLowStock" name="lowStockThreshold" type="number" required min="0" max="1000000" step="1" value="${Number(product?.lowStockThreshold ?? 10)}">
      </div>
      <div class="col-6 col-md-3">
        <label class="form-label" for="productMoq">Min. order qty</label>
        <input class="form-control" id="productMoq" name="minOrderQty" type="number" required min="1" max="10000" step="1" value="${Number(product?.minOrderQty ?? 1)}">
      </div>
      <div class="col-6 col-md-3">
        <label class="form-label" for="productUnit">Unit</label>
        <input class="form-control" id="productUnit" name="unit" required maxlength="24" value="${e(product?.unit || 'piece')}">
      </div>
      <div class="col-12 col-md-8">
        <label class="form-label" for="productImage">Image URL</label>
        <input class="form-control" id="productImage" name="imageUrl" maxlength="1000" placeholder="/static/images/fertilizer-organic.jpg" value="${e(product?.imageUrl || '')}">
        <div class="form-text">Use a local <code>/static/images/…</code> path or an https image URL.</div>
      </div>
      <div class="col-12 col-md-4">
        <label class="form-label" for="productStatus">Status</label>
        <select class="form-select" id="productStatus" name="status">
          <option value="active" ${product?.status === 'active' || !product ? 'selected' : ''}>Active</option>
          <option value="draft" ${product?.status === 'draft' ? 'selected' : ''}>Draft</option>
          <option value="archived" ${product?.status === 'archived' ? 'selected' : ''}>Archived</option>
        </select>
      </div>
      <div class="col-12">
        <label class="form-label" for="productDescription">Description</label>
        <textarea class="form-control" id="productDescription" name="description" maxlength="3000" placeholder="Specifications, packaging, and usage notes…">${e(product?.description || '')}</textarea>
      </div>
      <div class="col-12 d-flex justify-content-end gap-2">
        <button class="btn btn-outline-brand" type="button" data-bs-dismiss="modal">Cancel</button>
        <button class="btn btn-brand" type="submit">${isEdit ? 'Save product' : 'Create product'}</button>
      </div>
    </form>
  `;
}

export async function renderProducts(container, ctx) {
  let categories = [];
  let search = '';
  let status = 'all';

  container.innerHTML = `
    ${heading('Vendor workspace', 'Product catalog', 'Create, edit, and archive the products buyers see in your storefront.', `<button class="btn btn-brand btn-icon" type="button" id="addProductBtn">${icon('plus', 15)} Add product</button>`)}
    <div class="panel mb-3">
      <div class="panel-body">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-7">
            <label class="form-label" for="productSearch">Search products</label>
            <input class="form-control" id="productSearch" type="search" placeholder="Name or SKU…">
          </div>
          <div class="col-12 col-md-3">
            <label class="form-label" for="productStatusFilter">Status</label>
            <select class="form-select" id="productStatusFilter">
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div class="col-12 col-md-2 text-md-end"><span class="fs-12 text-muted-soft" id="productCount">Loading…</span></div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-body tight scroll-x">
        <table class="table-clean">
          <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th class="text-end">Actions</th></tr></thead>
          <tbody id="productTableBody">${skeletonRows(5)}</tbody>
        </table>
      </div>
    </div>
  `;

  const tableBody = container.querySelector('#productTableBody');
  const count = container.querySelector('#productCount');
  const searchInput = container.querySelector('#productSearch');
  const statusFilter = container.querySelector('#productStatusFilter');

  async function loadProducts() {
    tableBody.innerHTML = skeletonRows(5);
    try {
      const data = await api.vendor.products({ q: search, status });
      categories = data.categories;
      tableBody.innerHTML = productRows(data.products);
      count.textContent = `${formatNumber(data.products.length)} product${data.products.length === 1 ? '' : 's'}`;
      tableBody.querySelectorAll('[data-edit-product]').forEach((button) => {
        button.addEventListener('click', () => {
          const product = data.products.find((item) => item.id === Number(button.dataset.editProduct));
          if (product) openProductModal(product);
        });
      });
      tableBody.querySelectorAll('[data-archive-product]').forEach((button) => {
        button.addEventListener('click', async () => {
          const product = data.products.find((item) => item.id === Number(button.dataset.archiveProduct));
          if (!product) return;
          const confirmed = await confirmDialog({
            title: `Archive ${product.name}?`,
            message: 'Archived products are hidden from buyers and removed from active carts. You can restore them later by editing the status.',
            confirmLabel: 'Archive product',
            danger: true,
          });
          if (!confirmed) return;
          button.disabled = true;
          try {
            await api.vendor.archiveProduct(product.id);
            toast('Product archived.', 'info');
            await loadProducts();
          } catch (error) {
            toast(error.message, 'error');
            button.disabled = false;
          }
        });
      });
    } catch (error) {
      tableBody.innerHTML = `<tr><td colspan="6">${emptyState({ iconName: 'alert-triangle', title: 'Could not load products', message: error.message })}</td></tr>`;
    }
  }

  function openProductModal(product) {
    const isEdit = Boolean(product);
    const { el, modal } = showModal({
      title: isEdit ? 'Edit product' : 'Add product',
      body: productForm(product, categories),
      size: 'lg',
    });
    const form = el.querySelector('#productForm');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearFieldErrors(form);
      if (!form.reportValidity()) return;
      const submit = form.querySelector('[type="submit"]');
      setButtonLoading(submit, true, isEdit ? 'Saving…' : 'Creating…');
      try {
        const payload = {
          name: form.elements.namedItem('name').value.trim(),
          sku: form.elements.namedItem('sku').value.trim(),
          categoryId: Number(form.elements.namedItem('categoryId').value),
          price: form.elements.namedItem('price').value,
          compareAt: form.elements.namedItem('compareAt').value,
          stock: Number(form.elements.namedItem('stock').value),
          lowStockThreshold: Number(form.elements.namedItem('lowStockThreshold').value),
          minOrderQty: Number(form.elements.namedItem('minOrderQty').value),
          unit: form.elements.namedItem('unit').value.trim(),
          imageUrl: form.elements.namedItem('imageUrl').value.trim(),
          status: form.elements.namedItem('status').value,
          description: form.elements.namedItem('description').value.trim(),
        };
        if (isEdit) await api.vendor.updateProduct(product.id, payload);
        else await api.vendor.createProduct(payload);
        modal.hide();
        toast(isEdit ? 'Product updated.' : 'Product created.', 'success');
        await loadProducts();
      } catch (error) {
        applyApiError(form, error);
      } finally {
        setButtonLoading(submit, false);
      }
    });
  }

  container.querySelector('#addProductBtn').addEventListener('click', () => openProductModal(null));
  searchInput.addEventListener('input', debounce(() => {
    search = searchInput.value.trim();
    loadProducts();
  }, 300));
  statusFilter.addEventListener('change', () => {
    status = statusFilter.value;
    loadProducts();
  });

  await loadProducts();
}

function movementRows(movements) {
  if (!movements.length) {
    return `<tr><td colspan="5"><div class="p-3 fs-12 text-muted-soft">No stock movements recorded yet.</div></td></tr>`;
  }
  return movements.map((movement) => `
    <tr>
      <td><strong>${e(movement.productName)}</strong><div class="fs-12 text-muted-soft">${e(movement.sku)}</div></td>
      <td><span class="fw-650" style="color:${movement.delta > 0 ? 'var(--leaf)' : 'var(--danger)'}">${movement.delta > 0 ? '+' : ''}${formatNumber(movement.delta)}</span></td>
      <td>${e(movement.reason.replaceAll('_', ' '))}</td>
      <td>${e(movement.note || '—')}</td>
      <td>${formatDateTime(movement.createdAt)}</td>
    </tr>
  `).join('');
}

export async function renderInventory(container, ctx) {
  let filter = 'all';
  let search = '';

  container.innerHTML = `
    ${heading('Vendor workspace', 'Inventory control', 'Monitor on-hand stock, low-stock alerts, and every adjustment in the stock ledger.')}
    <div class="kpi-grid" id="inventoryKpis">
      ${kpi({ label: 'Active SKUs', value: '—', iconName: 'package' })}
      ${kpi({ label: 'Units on hand', value: '—', iconName: 'layers', tone: 'gold' })}
      ${kpi({ label: 'Stock value', value: '—', iconName: 'money', tone: 'info' })}
      ${kpi({ label: 'Needs attention', value: '—', iconName: 'alert-triangle', tone: 'danger' })}
    </div>
    <div class="panel mb-3">
      <div class="panel-body">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-5">
            <label class="form-label" for="inventorySearch">Search inventory</label>
            <input class="form-control" id="inventorySearch" type="search" placeholder="Product name or SKU…">
          </div>
          <div class="col-12 col-md-7">
            <div class="status-tabs" id="inventoryFilters">
              <button class="status-tab active" type="button" data-inventory-filter="all">All stock</button>
              <button class="status-tab" type="button" data-inventory-filter="low">Low stock</button>
              <button class="status-tab" type="button" data-inventory-filter="out">Out of stock</button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="panel mb-3">
      <div class="panel-body tight scroll-x">
        <table class="table-clean">
          <thead><tr><th>Product</th><th>On hand</th><th>Threshold</th><th>Status</th><th>Stock value</th><th class="text-end">Action</th></tr></thead>
          <tbody id="inventoryTableBody">${skeletonRows(6)}</tbody>
        </table>
      </div>
    </div>
    <section class="panel">
      <div class="panel-header"><div><h2>Recent stock movements</h2><p>Opening stock, restocks, order reservations, cancellations, and manual adjustments.</p></div><span class="badge-soft">${icon('refresh', 12)} Ledger</span></div>
      <div class="panel-body tight scroll-x">
        <table class="table-clean">
          <thead><tr><th>Product</th><th>Delta</th><th>Reason</th><th>Note</th><th>When</th></tr></thead>
          <tbody id="movementTableBody">${skeletonRows(6)}</tbody>
        </table>
      </div>
    </section>
  `;

  const kpis = container.querySelector('#inventoryKpis');
  const tableBody = container.querySelector('#inventoryTableBody');
  const movementBody = container.querySelector('#movementTableBody');
  const searchInput = container.querySelector('#inventorySearch');

  async function loadInventory() {
    tableBody.innerHTML = skeletonRows(6);
    movementBody.innerHTML = skeletonRows(6);
    try {
      const data = await api.vendor.inventory({ filter, q: search });
      kpis.innerHTML = [
        kpi({ label: 'Active SKUs', value: formatNumber(data.summary.skus), note: 'Excludes archived products', iconName: 'package' }),
        kpi({ label: 'Units on hand', value: formatNumber(data.summary.units), note: 'Across all active SKUs', iconName: 'layers', tone: 'gold' }),
        kpi({ label: 'Stock value', value: formatCompactMoney(data.summary.stockValueCents), note: 'At current selling prices', iconName: 'money', tone: 'info' }),
        kpi({ label: 'Needs attention', value: formatNumber(data.summary.lowStock + data.summary.outOfStock), note: `${formatNumber(data.summary.lowStock)} low · ${formatNumber(data.summary.outOfStock)} out`, iconName: 'alert-triangle', tone: 'danger' }),
      ].join('');

      tableBody.innerHTML = data.products.length ? data.products.map((product) => `
        <tr>
          <td><div class="table-product">${productImage(product)}<div><strong>${e(product.name)}</strong><span>${e(product.sku)}</span></div></div></td>
          <td><strong>${formatNumber(product.stock)}</strong> ${e(product.unit)}${product.stock === 1 ? '' : 's'}</td>
          <td>${formatNumber(product.lowStockThreshold)}</td>
          <td>${stockBadge(product.stock, product.lowStockThreshold)}</td>
          <td>${formatMoney(product.stock * product.priceCents)}</td>
          <td class="text-end"><button class="btn btn-sm btn-outline-brand" type="button" data-adjust-stock="${Number(product.id)}">${icon('plus', 12)} Adjust</button></td>
        </tr>
      `).join('') : `<tr><td colspan="6">${emptyState({ iconName: 'inventory', title: 'No products match', message: 'Try a different filter or search term.' })}</td></tr>`;

      movementBody.innerHTML = movementRows(data.movements);

      tableBody.querySelectorAll('[data-adjust-stock]').forEach((button) => {
        button.addEventListener('click', () => {
          const product = data.products.find((item) => item.id === Number(button.dataset.adjustStock));
          if (product) openAdjustModal(product);
        });
      });
    } catch (error) {
      tableBody.innerHTML = `<tr><td colspan="6">${emptyState({ iconName: 'alert-triangle', title: 'Could not load inventory', message: error.message })}</td></tr>`;
      movementBody.innerHTML = '';
    }
  }

  function openAdjustModal(product) {
    const { el, modal } = showModal({
      title: `Adjust stock · ${product.name}`,
      body: `
        <form id="adjustForm" class="row g-3" novalidate>
          <div class="col-12">
            <div class="detail-fact">
              <span>Current stock</span>
              <strong>${formatNumber(product.stock)} ${e(product.unit)}${product.stock === 1 ? '' : 's'}</strong>
            </div>
          </div>
          <div class="col-12">
            <label class="form-label" for="adjustDelta">Adjustment</label>
            <input class="form-control" id="adjustDelta" name="delta" type="number" required min="-1000000" max="1000000" step="1" placeholder="Use a positive number to restock, negative to deduct">
            <div class="form-text">Example: <code>25</code> adds 25 units; <code>-3</code> removes 3 units.</div>
          </div>
          <div class="col-12">
            <label class="form-label" for="adjustNote">Note</label>
            <input class="form-control" id="adjustNote" name="note" maxlength="300" placeholder="Supplier delivery, damaged stock, cycle count…">
          </div>
          <div class="col-12 d-flex justify-content-end gap-2">
            <button class="btn btn-outline-brand" type="button" data-bs-dismiss="modal">Cancel</button>
            <button class="btn btn-brand" type="submit">Apply adjustment</button>
          </div>
        </form>
      `,
    });
    const form = el.querySelector('#adjustForm');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const submit = form.querySelector('[type="submit"]');
      setButtonLoading(submit, true, 'Updating…');
      try {
        const response = await api.vendor.adjustStock(product.id, {
          delta: Number(form.elements.namedItem('delta').value),
          note: form.elements.namedItem('note').value.trim(),
        });
        modal.hide();
        toast(response.message, 'success');
        await loadInventory();
      } catch (error) {
        applyApiError(form, error);
      } finally {
        setButtonLoading(submit, false);
      }
    });
  }

  container.querySelectorAll('[data-inventory-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      filter = button.dataset.inventoryFilter;
      container.querySelectorAll('[data-inventory-filter]').forEach((item) => item.classList.toggle('active', item === button));
      loadInventory();
    });
  });

  searchInput.addEventListener('input', debounce(() => {
    search = searchInput.value.trim();
    loadInventory();
  }, 300));

  await loadInventory();
}

function orderActions(order) {
  const transitions = TRANSITIONS[order.status] || [];
  if (!transitions.length) return `<button class="btn btn-sm btn-outline-brand" type="button" data-manage-order="${Number(order.id)}">${icon('eye', 12)} View</button>`;
  return `<button class="btn btn-sm btn-brand" type="button" data-manage-order="${Number(order.id)}">${icon('settings', 12)} Manage</button>`;
}

export async function renderOrders(container, ctx) {
  let activeStatus = 'all';
  let search = '';

  container.innerHTML = `
    ${heading('Vendor workspace', 'Incoming orders', 'Process, ship, and complete vendor orders. Cancelling an order restores reserved stock automatically.')}
    <div class="panel mb-3">
      <div class="panel-body">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-6">
            <label class="form-label" for="vendorOrderSearch">Search orders</label>
            <input class="form-control" id="vendorOrderSearch" type="search" placeholder="Order number, customer, or company…">
          </div>
          <div class="col-12 col-md-6 text-md-end"><span class="fs-12 text-muted-soft" id="vendorOrderCount">Loading…</span></div>
        </div>
      </div>
    </div>
    <div id="vendorOrderTabs">${statusTabsHtml(ORDER_STATUSES, activeStatus)}</div>
    <div id="vendorOrderList"><div class="panel panel-body"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div></div></div>
  `;

  const tabs = container.querySelector('#vendorOrderTabs');
  const list = container.querySelector('#vendorOrderList');
  const count = container.querySelector('#vendorOrderCount');
  const searchInput = container.querySelector('#vendorOrderSearch');

  function bindTabs() {
    tabs.querySelectorAll('[data-status]').forEach((button) => {
      button.addEventListener('click', () => {
        activeStatus = button.dataset.status;
        loadOrders();
      });
    });
  }

  async function loadOrders() {
    list.innerHTML = '<div class="panel panel-body"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line" style="width:70%"></div></div>';
    try {
      const data = await api.vendor.orders({ status: activeStatus, q: search });
      tabs.innerHTML = statusTabsHtml(ORDER_STATUSES, activeStatus, data.counts);
      bindTabs();
      count.textContent = `${formatNumber(data.orders.length)} order${data.orders.length === 1 ? '' : 's'} shown`;
      if (!data.orders.length) {
        list.innerHTML = `<div class="panel">${emptyState({
          iconName: 'orders',
          title: 'No orders in this view',
          message: search ? 'Try a different search term or status tab.' : 'New buyer orders will appear here as soon as they are placed.',
        })}</div>`;
        return;
      }
      list.innerHTML = data.orders.map((order) => orderCardHtml(order, {
        perspective: 'vendor',
        actions: orderActions(order),
      })).join('');
      list.querySelectorAll('[data-manage-order]').forEach((button) => {
        button.addEventListener('click', () => openManageModal(Number(button.dataset.manageOrder)));
      });
    } catch (error) {
      list.innerHTML = `<div class="panel">${emptyState({ iconName: 'alert-triangle', title: 'Could not load orders', message: error.message, action: '<button class="btn btn-brand" type="button" data-retry>Try again</button>' })}</div>`;
      list.querySelector('[data-retry]')?.addEventListener('click', loadOrders);
    }
  }

  async function openManageModal(orderId) {
    let data;
    try {
      data = await api.vendor.order(orderId);
    } catch (error) {
      toast(error.message, 'error');
      return;
    }
    const order = data.order;
    const transitions = TRANSITIONS[order.status] || [];
    const body = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div><div class="fs-12 text-muted-soft">${e(order.orderNumber)} · ${formatDateTime(order.createdAt)}</div><strong>${e(order.customerName)}</strong>${order.customerCompany ? `<div class="fs-12 text-muted-soft">${e(order.customerCompany)}</div>` : ''}</div>
        ${statusBadge(order.status)}
      </div>
      <div class="row g-3 mb-3">
        <div class="col-12 col-md-6"><div class="detail-fact h-100"><span>Ship to</span><strong>${e(order.shippingName)}</strong><div class="fs-12 text-muted-soft">${e(order.shippingAddress)}</div><div class="fs-12 text-muted-soft">${e(order.shippingPhone)}</div></div></div>
        <div class="col-12 col-md-6"><div class="detail-fact h-100"><span>Payment</span><strong>${e(order.paymentMethod === 'cash_on_delivery' ? 'Cash on delivery' : 'Bank transfer')}</strong><div class="fs-12 text-muted-soft">${formatNumber(order.items.length)} line item${order.items.length === 1 ? '' : 's'}</div>${order.notes ? `<div class="fs-12 text-muted-soft mt-1">${e(order.notes)}</div>` : ''}</div></div>
      </div>
      <div class="table-responsive scroll-x mb-3">
        <table class="table-clean">
          <thead><tr><th>Product</th><th>Qty</th><th class="text-end">Line total</th></tr></thead>
          <tbody>${order.items.map((item) => `<tr><td><div class="table-product">${productImage(item)}<div><strong>${e(item.productName)}</strong><span>${e(item.sku)}</span></div></div></td><td>${formatNumber(item.quantity)} ${e(item.unit)}</td><td class="text-end">${formatMoney(item.lineTotalCents)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="2" class="text-end">Total</td><td class="text-end"><strong>${formatMoney(order.totalCents)}</strong></td></tr></tfoot>
        </table>
      </div>
      <h3 class="h6 mb-2">Timeline</h3>
      <div class="timeline mb-3">
        ${data.events.map((event) => `<div class="timeline-item"><strong>${e(event.status)}</strong><span>${formatDateTime(event.createdAt)}${event.actorName ? ` · ${e(event.actorName)}` : ''}</span>${event.note ? `<div class="fs-12 text-muted-soft">${e(event.note)}</div>` : ''}</div>`).join('')}
      </div>
      ${transitions.length ? `
        <form id="vendorOrderForm" class="row g-3" novalidate>
          <div class="col-12 col-md-5">
            <label class="form-label" for="vendorOrderStatus">Move to status</label>
            <select class="form-select" id="vendorOrderStatus" name="status" required>
              ${transitions.map((status) => `<option value="${e(status)}">${e(status)}</option>`).join('')}
            </select>
          </div>
          <div class="col-12 col-md-7">
            <label class="form-label" for="vendorOrderNote">Note (optional)</label>
            <input class="form-control" id="vendorOrderNote" name="note" maxlength="300" placeholder="Courier reference, cancellation reason…">
          </div>
          <div class="col-12 d-flex justify-content-end gap-2">
            <button class="btn btn-outline-brand" type="button" data-bs-dismiss="modal">Close</button>
            <button class="btn btn-brand" type="submit">Update order</button>
          </div>
        </form>
      ` : '<div class="d-flex justify-content-end"><button class="btn btn-outline-brand" type="button" data-bs-dismiss="modal">Close</button></div>'}
    `;
    const { el, modal } = showModal({ title: `Order #${order.id}`, body, size: 'lg' });
    const form = el.querySelector('#vendorOrderForm');
    form?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const nextStatus = form.elements.namedItem('status').value;
      if (nextStatus === 'cancelled') {
        const confirmed = await confirmDialog({
          title: `Cancel order #${order.id}?`,
          message: 'Reserved stock will be restored to every line item. This cannot be undone.',
          confirmLabel: 'Cancel order',
          danger: true,
        });
        if (!confirmed) return;
      }
      const submit = form.querySelector('[type="submit"]');
      setButtonLoading(submit, true, 'Updating…');
      try {
        await api.vendor.updateOrderStatus(order.id, {
          status: nextStatus,
          note: form.elements.namedItem('note').value.trim(),
        });
        modal.hide();
        toast(`Order moved to ${nextStatus}.`, 'success');
        await loadOrders();
      } catch (error) {
        applyApiError(form, error);
      } finally {
        setButtonLoading(submit, false);
      }
    });
  }

  searchInput.addEventListener('input', debounce(() => {
    search = searchInput.value.trim();
    loadOrders();
  }, 300));

  await loadOrders();
}

function statusBreakdownHtml(breakdown, total) {
  const rows = ['pending', 'processing', 'shipped', 'completed', 'cancelled'];
  return rows.map((status) => {
    const count = Number(breakdown[status] || 0);
    const percent = total ? Math.round((count / total) * 100) : 0;
    const color = status === 'cancelled' ? 'red' : status === 'pending' ? 'gold' : '';
    return `
      <div class="mb-2">
        <div class="d-flex justify-content-between fs-12 mb-1"><span class="text-capitalize">${e(status)}</span><strong>${formatNumber(count)}</strong></div>
        <div class="progress-line"><span class="bar ${color}"><span style="width:${percent}%"></span></span><span>${percent}%</span></div>
      </div>
    `;
  }).join('');
}

export async function renderAnalytics(container, ctx) {
  let range = '30d';

  container.innerHTML = `
    ${heading('Vendor workspace', 'Sales analytics', 'Revenue, order mix, and product performance pulled live from the marketplace API.')}
    <div class="status-tabs mb-3" id="analyticsRanges">
      <button class="status-tab" type="button" data-range="7d">7 days</button>
      <button class="status-tab active" type="button" data-range="30d">30 days</button>
      <button class="status-tab" type="button" data-range="90d">90 days</button>
      <button class="status-tab" type="button" data-range="12m">12 months</button>
    </div>
    <div id="analyticsContent"><div class="panel panel-body"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div></div></div>
  `;

  const ranges = container.querySelector('#analyticsRanges');
  const content = container.querySelector('#analyticsContent');

  async function loadAnalytics() {
    content.innerHTML = '<div class="panel panel-body"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line" style="width:70%"></div></div>';
    try {
      const data = await api.vendor.analytics(range);
      const totalOrders = Object.values(data.statusBreakdown || {}).reduce((sum, count) => sum + Number(count || 0), 0);
      content.innerHTML = `
        <div class="kpi-grid">
          ${kpi({ label: 'Revenue', value: formatCompactMoney(data.totals.revenueCents), note: `${formatNumber(data.totals.orders)} non-cancelled orders`, iconName: 'money' })}
          ${kpi({ label: 'Units sold', value: formatNumber(data.totals.units), note: 'Across all products', iconName: 'package', tone: 'gold' })}
          ${kpi({ label: 'Average order', value: formatCompactMoney(data.totals.averageOrderCents), note: 'Revenue per order', iconName: 'chart', tone: 'info' })}
          ${kpi({ label: 'Unique customers', value: formatNumber(data.totals.customers), note: 'Buyers in this period', iconName: 'users', tone: 'danger' })}
        </div>
        <div class="row g-3 mb-3">
          <div class="col-12 col-xl-8">
            <section class="panel h-100">
              <div class="panel-header"><div><h2>Revenue over time</h2><p>${data.granularity === 'monthly' ? 'Monthly' : 'Daily'} non-cancelled order revenue.</p></div><span class="badge-soft">${e(data.range)}</span></div>
              <div class="panel-body"><div class="chart-wrap"><canvas id="analyticsRevenueChart" aria-label="Revenue chart" role="img"></canvas></div></div>
            </section>
          </div>
          <div class="col-12 col-xl-4">
            <section class="panel h-100">
              <div class="panel-header"><div><h2>Revenue by category</h2><p>Share of vendor revenue.</p></div></div>
              <div class="panel-body">
                ${data.categories.length ? '<div class="chart-wrap sm"><canvas id="analyticsCategoryChart" aria-label="Category revenue chart" role="img"></canvas></div>' : '<p class="fs-12 text-muted-soft mb-0">No category revenue in this period.</p>'}
              </div>
            </section>
          </div>
        </div>
        <div class="row g-3">
          <div class="col-12 col-xl-7">
            <section class="panel h-100">
              <div class="panel-header"><div><h2>Top products</h2><p>Ranked by revenue in this period.</p></div></div>
              <div class="panel-body tight scroll-x">
                ${data.topProducts.length ? `
                  <table class="table-clean">
                    <thead><tr><th>Product</th><th>Units</th><th class="text-end">Revenue</th></tr></thead>
                    <tbody>${data.topProducts.map((product) => `<tr><td><div class="table-product">${productImage(product)}<div><strong>${e(product.name)}</strong><span>${e(product.sku)}</span></div></div></td><td>${formatNumber(product.units)}</td><td class="text-end"><strong>${formatMoney(product.revenueCents)}</strong></td></tr>`).join('')}</tbody>
                  </table>
                ` : '<div class="p-4 fs-12 text-muted-soft">No product sales in this period.</div>'}
              </div>
            </section>
          </div>
          <div class="col-12 col-xl-5">
            <section class="panel h-100">
              <div class="panel-header"><div><h2>Order status mix</h2><p>All orders created in this period.</p></div><span class="badge-soft">${formatNumber(totalOrders)} orders</span></div>
              <div class="panel-body">${statusBreakdownHtml(data.statusBreakdown || {}, totalOrders)}</div>
            </section>
          </div>
        </div>
      `;
      renderRevenueChart(content.querySelector('#analyticsRevenueChart'), data.series, {
        label: 'Revenue',
        type: data.granularity === 'monthly' ? 'bar' : 'line',
        labelFormatter: (row) => data.granularity === 'monthly' ? formatMonth(row.date) : formatDate(row.date),
        maxTicks: data.granularity === 'monthly' ? 12 : 8,
      });
      if (data.categories.length) {
        renderDoughnutChart(
          content.querySelector('#analyticsCategoryChart'),
          data.categories.map((category) => category.name),
          data.categories.map((category) => Math.round(category.revenueCents / 100))
        );
      }
    } catch (error) {
      content.innerHTML = `<div class="panel">${emptyState({ iconName: 'alert-triangle', title: 'Could not load analytics', message: error.message, action: '<button class="btn btn-brand" type="button" data-retry>Try again</button>' })}</div>`;
      content.querySelector('[data-retry]')?.addEventListener('click', loadAnalytics);
    }
  }

  ranges.querySelectorAll('[data-range]').forEach((button) => {
    button.addEventListener('click', () => {
      range = button.dataset.range;
      ranges.querySelectorAll('[data-range]').forEach((item) => item.classList.toggle('active', item === button));
      loadAnalytics();
    });
  });

  await loadAnalytics();
}

export async function renderSettings(container, ctx) {
  container.innerHTML = '<div class="d-flex justify-content-center py-5"><div class="spinner-border" style="color:var(--leaf)" role="status"></div></div>';
  let data;
  try {
    data = await api.vendor.profile();
  } catch (error) {
    container.innerHTML = emptyState({ iconName: 'alert-triangle', title: 'Could not load store settings', message: error.message });
    return;
  }
  const vendor = data.vendor;

  container.innerHTML = `
    ${heading('Vendor workspace', 'Store settings', 'Update the public storefront profile buyers see in the marketplace.')}
    <div class="row g-3">
      <div class="col-12 col-xl-7">
        <section class="panel">
          <div class="panel-header"><div><h2>Storefront profile</h2><p>Name, location, logo, and public description.</p></div></div>
          <div class="panel-body">
            <form id="vendorProfileForm" class="row g-3" novalidate>
              <div class="col-12 col-md-7">
                <label class="form-label" for="vendorName">Vendor name</label>
                <input class="form-control" id="vendorName" name="name" required minlength="2" maxlength="150" value="${e(vendor.name)}">
              </div>
              <div class="col-12 col-md-5">
                <label class="form-label" for="vendorLocation">Location</label>
                <input class="form-control" id="vendorLocation" name="location" required minlength="2" maxlength="150" value="${e(vendor.location || '')}">
              </div>
              <div class="col-12">
                <label class="form-label" for="vendorLogo">Logo URL</label>
                <input class="form-control" id="vendorLogo" name="logoUrl" maxlength="1000" placeholder="/static/images/logo-green.png" value="${e(vendor.logoUrl || '')}">
                <div class="form-text">Use a local <code>/static/images/…</code> path or an https image URL.</div>
              </div>
              <div class="col-12">
                <label class="form-label" for="vendorDescription">Public description</label>
                <textarea class="form-control" id="vendorDescription" name="description" maxlength="2000" placeholder="What makes your storefront a reliable supplier?">${e(vendor.description || '')}</textarea>
              </div>
              <div class="col-12 d-flex justify-content-end gap-2">
                <button class="btn btn-brand" type="submit">Save storefront</button>
              </div>
            </form>
          </div>
        </section>
      </div>
      <div class="col-12 col-xl-5">
        <section class="panel mb-3">
          <div class="panel-header"><div><h2>Storefront preview</h2><p>How buyers identify your store.</p></div></div>
          <div class="panel-body">
            <div class="d-flex align-items-center gap-3">
              <img id="vendorLogoPreview" src="${e(safeImageUrl(vendor.logoUrl, '/static/images/logo-green.png'))}" alt="" width="64" height="64" style="object-fit:contain;border-radius:12px;background:var(--cream);padding:8px">
              <div class="min-w-0">
                <strong class="d-block text-truncate">${e(vendor.name)}</strong>
                <span class="fs-12 text-muted-soft">${e(vendor.location || 'Philippines')}</span>
                <div class="mt-1">${statusBadge(vendor.status)}</div>
              </div>
            </div>
            <div class="divider"></div>
            <p class="fs-12 text-muted-soft mb-0">${e(vendor.description || 'No public description yet.')}</p>
          </div>
        </section>
        <section class="panel">
          <div class="panel-header"><div><h2>Account</h2><p>Marketplace account details.</p></div></div>
          <div class="panel-body">
            <div class="summary-line"><span>Email</span><strong>${e(ctx.state.user.email)}</strong></div>
            <div class="summary-line"><span>Role</span><strong class="text-capitalize">${e(ctx.state.user.role)}</strong></div>
            <div class="summary-line"><span>Vendor status</span><span>${statusBadge(vendor.status)}</span></div>
            <div class="summary-line"><span>Joined</span><strong>${formatDate(vendor.createdAt)}</strong></div>
            <div class="summary-note mt-3">${icon('shield', 14)}<span>Contact the platform administrator if your vendor account needs to be reactivated or your email changed.</span></div>
          </div>
        </section>
      </div>
    </div>
  `;

  const form = container.querySelector('#vendorProfileForm');
  const logoInput = container.querySelector('#vendorLogo');
  const preview = container.querySelector('#vendorLogoPreview');
  logoInput.addEventListener('input', () => {
    preview.src = safeImageUrl(logoInput.value, '/static/images/logo-green.png');
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFieldErrors(form);
    if (!form.reportValidity()) return;
    const submit = form.querySelector('[type="submit"]');
    setButtonLoading(submit, true, 'Saving…');
    try {
      const response = await api.vendor.updateProfile({
        name: form.elements.namedItem('name').value.trim(),
        location: form.elements.namedItem('location').value.trim(),
        logoUrl: form.elements.namedItem('logoUrl').value.trim(),
        description: form.elements.namedItem('description').value.trim(),
      });
      ctx.state.vendor = response.vendor;
      toast('Storefront profile updated.', 'success');
      ctx.refreshShell();
    } catch (error) {
      if (error.details?.field) fieldError(form, error.details.field, error.message);
      applyApiError(form, error);
    } finally {
      setButtonLoading(submit, false);
    }
  });
}
