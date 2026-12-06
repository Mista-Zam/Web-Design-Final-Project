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
  statusBadge,
  avatarHtml,
  emptyState,
  skeletonRows,
  statusTabsHtml,
  showModal,
  confirmDialog,
  setButtonLoading,
  renderRevenueChart,
  debounce,
} from '../ui.js';

const ORDER_STATUSES = [
  { value: 'all', label: 'All orders' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

function heading(eyebrow, title, subtitle, actions = '') {
  return `
    <div class="page-heading">
      <div><span class="eyebrow">${e(eyebrow)}</span><h1>${e(title)}</h1><p>${e(subtitle)}</p></div>
      ${actions ? `<div class="page-heading-actions">${actions}</div>` : ''}
    </div>
  `;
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

function adminBanner() {
  return `
    <section class="vendor-banner admin-banner">
      <span class="avatar lg gold">VE</span>
      <div>
        <h1>Platform administration</h1>
        <p>${icon('shield', 12)} Marketplace governance, vendor approvals, and security operations.</p>
      </div>
      <div class="banner-actions">
        <a class="btn btn-outline-brand btn-sm btn-icon" href="#/admin/security">${icon('lock', 14)} Security log</a>
        <a class="btn btn-gold btn-sm btn-icon" href="#/admin/orders">${icon('orders', 14)} Orders</a>
      </div>
    </section>
  `;
}

function topVendorRows(vendors) {
  if (!vendors.length) {
    return `<tr><td colspan="5"><div class="p-4 fs-12 text-muted-soft">No vendor activity in this period.</div></td></tr>`;
  }
  return vendors.map((vendor) => `
    <tr>
      <td>
        <div class="table-product">
          ${avatarHtml(vendor.name, 'sm')}
          <div><strong>${e(vendor.name)}</strong><span>${e(vendor.location || 'Philippines')}</span></div>
        </div>
      </td>
      <td>${statusBadge(vendor.status)}</td>
      <td>${formatNumber(vendor.orders)}</td>
      <td><strong>${formatMoney(vendor.revenueCents)}</strong></td>
      <td class="text-end"><a class="btn btn-sm btn-outline-brand" href="#/admin/vendors">Manage</a></td>
    </tr>
  `).join('');
}

function recentOrderRows(orders) {
  if (!orders.length) {
    return `<tr><td colspan="5"><div class="p-4 fs-12 text-muted-soft">No orders yet.</div></td></tr>`;
  }
  return orders.map((order) => `
    <tr>
      <td><strong>#${Number(order.id)}</strong><div class="fs-12 text-muted-soft">${formatDate(order.createdAt)}</div></td>
      <td>${e(order.vendorName)}</td>
      <td>${e(order.customerName)}<div class="fs-12 text-muted-soft">${e(order.customerCompany || order.customerEmail || '')}</div></td>
      <td><strong>${formatMoney(order.totalCents)}</strong></td>
      <td>${statusBadge(order.status)}</td>
    </tr>
  `).join('');
}

export async function renderOverview(container, ctx) {
  container.innerHTML = '<div class="d-flex justify-content-center py-5"><div class="spinner-border" style="color:var(--leaf)" role="status"></div></div>';
  let data;
  try {
    data = await api.admin.overview();
  } catch (error) {
    container.innerHTML = emptyState({
      iconName: 'alert-triangle',
      title: 'Could not load platform metrics',
      message: error.message,
      action: '<button class="btn btn-brand" type="button" data-retry>Try again</button>',
    });
    container.querySelector('[data-retry]')?.addEventListener('click', () => renderOverview(container, ctx));
    return;
  }

  const { kpis, revenueSeries, topVendors, recentOrders } = data;
  container.innerHTML = `
    ${adminBanner()}
    <div class="kpi-grid">
      ${kpi({ label: 'GMV · 30 days', value: formatCompactMoney(kpis.revenueCents), note: `${formatNumber(kpis.orders)} non-cancelled orders`, iconName: 'money' })}
      ${kpi({ label: 'Active vendors', value: formatNumber(kpis.activeVendors), note: `${formatNumber(kpis.pendingVendors)} awaiting review`, iconName: 'store', tone: 'gold' })}
      ${kpi({ label: 'Buyer accounts', value: formatNumber(kpis.customers), note: 'Across all cohorts', iconName: 'users', tone: 'info' })}
      ${kpi({ label: 'Vendor directory', value: formatNumber(kpis.vendors), note: 'Total registered vendors', iconName: 'building' })}
    </div>
    <div class="row g-3 mb-3">
      <div class="col-12 col-xl-8">
        <section class="panel h-100">
          <div class="panel-header">
            <div><h2>Platform revenue</h2><p>Non-cancelled GMV across the last 14 days.</p></div>
            <span class="badge-soft">${icon('chart', 12)} Live API</span>
          </div>
          <div class="panel-body"><div class="chart-wrap"><canvas id="adminRevenueChart" aria-label="Platform revenue chart" role="img"></canvas></div></div>
        </section>
      </div>
      <div class="col-12 col-xl-4">
        <section class="panel h-100">
          <div class="panel-header"><div><h2>Governance</h2><p>Keep the marketplace healthy.</p></div></div>
          <div class="panel-body">
            <a class="admin-action-row" href="#/admin/vendors">
              <span class="kpi-icon gold">${icon('store', 17)}</span>
              <span><strong>Vendor approvals</strong><small>${formatNumber(kpis.pendingVendors)} pending application${kpis.pendingVendors === 1 ? '' : 's'}</small></span>
              ${icon('chevron-right', 14)}
            </a>
            <a class="admin-action-row" href="#/admin/security">
              <span class="kpi-icon info">${icon('lock', 17)}</span>
              <span><strong>Security audit log</strong><small>Review sensitive administrative activity</small></span>
              ${icon('chevron-right', 14)}
            </a>
            <a class="admin-action-row" href="#/admin/users">
              <span class="kpi-icon">${icon('users', 17)}</span>
              <span><strong>User directory</strong><small>${formatNumber(kpis.customers)} buyers and vendor accounts</small></span>
              ${icon('chevron-right', 14)}
            </a>
            <div class="summary-note mt-3">${icon('shield', 14)}<span>Rate limiting and audit logging are active on all administrative mutations.</span></div>
          </div>
        </section>
      </div>
    </div>
    <div class="row g-3">
      <div class="col-12 col-xl-6">
        <section class="panel h-100">
          <div class="panel-header"><div><h2>Top vendors</h2><p>Ranked by 30-day revenue.</p></div><a class="btn btn-sm btn-outline-brand" href="#/admin/vendors">View all</a></div>
          <div class="panel-body tight scroll-x">
            <table class="table-clean">
              <thead><tr><th>Vendor</th><th>Status</th><th>Orders</th><th>Revenue</th><th></th></tr></thead>
              <tbody>${topVendorRows(topVendors)}</tbody>
            </table>
          </div>
        </section>
      </div>
      <div class="col-12 col-xl-6">
        <section class="panel h-100">
          <div class="panel-header"><div><h2>Recent orders</h2><p>Newest platform-wide activity.</p></div><a class="btn btn-sm btn-outline-brand" href="#/admin/orders">View all</a></div>
          <div class="panel-body tight scroll-x">
            <table class="table-clean">
              <thead><tr><th>Order</th><th>Vendor</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead>
              <tbody>${recentOrderRows(recentOrders)}</tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  `;

  renderRevenueChart(container.querySelector('#adminRevenueChart'), revenueSeries, {
    label: 'GMV',
    labelFormatter: (row) => formatDate(row.date),
    maxTicks: 7,
  });
}

function vendorStatusActions(vendor) {
  const options = ['active', 'pending', 'suspended'].filter((status) => status !== vendor.status);
  return options.map((status) => `
    <button class="btn btn-sm ${status === 'active' ? 'btn-outline-brand' : status === 'suspended' ? 'btn-danger-soft' : 'btn-outline-brand'}" type="button" data-vendor-status="${e(status)}" data-vendor-id="${Number(vendor.id)}">
      ${status === 'active' ? icon('check-circle', 12) : status === 'suspended' ? icon('lock', 12) : icon('clock', 12)}
      ${status === 'active' ? 'Activate' : status === 'suspended' ? 'Suspend' : 'Set pending'}
    </button>
  `).join('');
}

export async function renderVendors(container, ctx) {
  container.innerHTML = `
    ${heading('Administration', 'Vendor management', 'Approve, reactivate, or suspend vendor accounts. Every status change is written to the audit log.', '<a class="btn btn-outline-brand btn-icon" href="#/admin/security">' + icon('lock', 14) + ' Audit log</a>')}
    <div class="panel mb-3">
      <div class="panel-body">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-7">
            <label class="form-label" for="vendorSearch">Search vendors</label>
            <input class="form-control" id="vendorSearch" type="search" placeholder="Name, email, or location…">
          </div>
          <div class="col-12 col-md-5 text-md-end"><span class="fs-12 text-muted-soft" id="vendorCount">Loading…</span></div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-body tight scroll-x">
        <table class="table-clean">
          <thead><tr><th>Vendor</th><th>Contact</th><th>Status</th><th>Orders</th><th>Revenue · 30d</th><th class="text-end">Actions</th></tr></thead>
          <tbody id="adminVendorBody">${skeletonRows(5)}</tbody>
        </table>
      </div>
    </div>
  `;

  const body = container.querySelector('#adminVendorBody');
  const count = container.querySelector('#vendorCount');
  const searchInput = container.querySelector('#vendorSearch');
  let vendors = [];

  function filtered() {
    const term = searchInput.value.trim().toLowerCase();
    if (!term) return vendors;
    return vendors.filter((vendor) =>
      [vendor.name, vendor.email, vendor.location].filter(Boolean).some((value) => String(value).toLowerCase().includes(term))
    );
  }

  function renderRows() {
    const rows = filtered();
    count.textContent = `${formatNumber(rows.length)} of ${formatNumber(vendors.length)} vendors`;
    body.innerHTML = rows.length ? rows.map((vendor) => `
      <tr>
        <td>
          <div class="table-product">
            ${avatarHtml(vendor.name, 'sm')}
            <div><strong>${e(vendor.name)}</strong><span>${e(vendor.location || 'Philippines')}</span></div>
          </div>
        </td>
        <td>${e(vendor.email || '—')}<div class="fs-12 text-muted-soft">Joined ${formatDate(vendor.createdAt)}</div></td>
        <td>${statusBadge(vendor.status)}</td>
        <td>${formatNumber(vendor.orders)}</td>
        <td><strong>${formatMoney(vendor.revenueCents)}</strong></td>
        <td><div class="table-actions">${vendorStatusActions(vendor)}</div></td>
      </tr>
    `).join('') : `<tr><td colspan="6">${emptyState({ iconName: 'building', title: 'No vendors found', message: 'Try a different search term.' })}</td></tr>`;

    body.querySelectorAll('[data-vendor-status]').forEach((button) => {
      button.addEventListener('click', async () => {
        const vendor = vendors.find((item) => item.id === Number(button.dataset.vendorId));
        if (!vendor) return;
        const nextStatus = button.dataset.vendorStatus;
        if (nextStatus === 'suspended') {
          const confirmed = await confirmDialog({
            title: `Suspend ${vendor.name}?`,
            message: 'Suspended vendors cannot access their workspace or receive new orders. Existing buyers can still view historical orders.',
            confirmLabel: 'Suspend vendor',
            danger: true,
          });
          if (!confirmed) return;
        }
        button.disabled = true;
        try {
          const response = await api.admin.updateVendorStatus(vendor.id, nextStatus);
          toast(response.message || `Vendor status changed to ${nextStatus}.`, 'success');
          await loadVendors();
        } catch (error) {
          toast(error.message, 'error');
          button.disabled = false;
        }
      });
    });
  }

  async function loadVendors() {
    body.innerHTML = skeletonRows(5);
    try {
      const data = await api.admin.vendors();
      vendors = data.vendors;
      renderRows();
    } catch (error) {
      body.innerHTML = `<tr><td colspan="6">${emptyState({ iconName: 'alert-triangle', title: 'Could not load vendors', message: error.message })}</td></tr>`;
    }
  }

  searchInput.addEventListener('input', debounce(renderRows, 180));
  await loadVendors();
}

export async function renderUsers(container, ctx) {
  container.innerHTML = `
    ${heading('Administration', 'User directory', 'Every buyer, vendor, and administrator account on the platform.')}
    <div class="panel mb-3">
      <div class="panel-body">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-7">
            <label class="form-label" for="userSearch">Search users</label>
            <input class="form-control" id="userSearch" type="search" placeholder="Name, email, company, or role…">
          </div>
          <div class="col-12 col-md-5 text-md-end"><span class="fs-12 text-muted-soft" id="userCount">Loading…</span></div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-body tight scroll-x">
        <table class="table-clean">
          <thead><tr><th>User</th><th>Role</th><th>Company</th><th>Orders</th><th>Vendor profile</th><th>Joined</th></tr></thead>
          <tbody id="adminUserBody">${skeletonRows(6)}</tbody>
        </table>
      </div>
    </div>
  `;

  const body = container.querySelector('#adminUserBody');
  const count = container.querySelector('#userCount');
  const searchInput = container.querySelector('#userSearch');
  let users = [];

  function renderRows() {
    const term = searchInput.value.trim().toLowerCase();
    const rows = term
      ? users.filter((user) => [user.name, user.email, user.companyName, user.role].filter(Boolean).some((value) => String(value).toLowerCase().includes(term)))
      : users;
    count.textContent = `${formatNumber(rows.length)} of ${formatNumber(users.length)} users`;
    body.innerHTML = rows.length ? rows.map((user) => `
      <tr>
        <td>
          <div class="table-product">
            ${avatarHtml(user.name, 'sm', user.role === 'admin' ? 'gold' : '')}
            <div><strong>${e(user.name)}</strong><span>${e(user.email)}</span></div>
          </div>
        </td>
        <td><span class="badge-soft text-capitalize">${e(user.role)}</span></td>
        <td>${e(user.companyName || '—')}</td>
        <td>${formatNumber(user.orderCount)}</td>
        <td>${user.vendorCount ? `<a href="#/admin/vendors">${icon('store', 12)} Vendor</a>` : '<span class="text-muted-soft">—</span>'}</td>
        <td>${formatDate(user.createdAt)}</td>
      </tr>
    `).join('') : `<tr><td colspan="6">${emptyState({ iconName: 'users', title: 'No users found', message: 'Try a different search term.' })}</td></tr>`;
  }

  try {
    const data = await api.admin.users();
    users = data.users;
    renderRows();
  } catch (error) {
    body.innerHTML = `<tr><td colspan="6">${emptyState({ iconName: 'alert-triangle', title: 'Could not load users', message: error.message })}</td></tr>`;
  }

  searchInput.addEventListener('input', debounce(renderRows, 180));
}

function openAdminOrder(order) {
  const body = `
    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
      <div>
        <div class="fs-12 text-muted-soft">${e(order.orderNumber)} · ${formatDateTime(order.createdAt)}</div>
        <strong>${e(order.vendorName)} → ${e(order.customerName)}</strong>
      </div>
      ${statusBadge(order.status)}
    </div>
    <div class="row g-3 mb-3">
      <div class="col-12 col-md-6"><div class="detail-fact h-100"><span>Ship to</span><strong>${e(order.shippingName)}</strong><div class="fs-12 text-muted-soft">${e(order.shippingAddress)}</div><div class="fs-12 text-muted-soft">${e(order.shippingPhone)}</div></div></div>
      <div class="col-12 col-md-6"><div class="detail-fact h-100"><span>Payment</span><strong>${e(order.paymentMethod === 'cash_on_delivery' ? 'Cash on delivery' : 'Bank transfer')}</strong><div class="fs-12 text-muted-soft">${formatNumber(order.items.length)} line item${order.items.length === 1 ? '' : 's'}</div>${order.notes ? `<div class="fs-12 text-muted-soft mt-1">${e(order.notes)}</div>` : ''}</div></div>
    </div>
    <div class="table-responsive scroll-x">
      <table class="table-clean">
        <thead><tr><th>Product</th><th>Unit price</th><th>Qty</th><th class="text-end">Line total</th></tr></thead>
        <tbody>${order.items.map((item) => `<tr><td><strong>${e(item.productName)}</strong><div class="fs-12 text-muted-soft">${e(item.sku)}</div></td><td>${formatMoney(item.unitPriceCents)}</td><td>${formatNumber(item.quantity)} ${e(item.unit)}</td><td class="text-end">${formatMoney(item.lineTotalCents)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="3" class="text-end">Subtotal</td><td class="text-end">${formatMoney(order.subtotalCents)}</td></tr><tr><td colspan="3" class="text-end">Shipping</td><td class="text-end">${formatMoney(order.shippingCents)}</td></tr><tr><td colspan="3" class="text-end"><strong>Total</strong></td><td class="text-end"><strong>${formatMoney(order.totalCents)}</strong></td></tr></tfoot>
      </table>
    </div>
  `;
  showModal({ title: `Platform order #${order.id}`, body, size: 'lg' });
}

export async function renderOrders(container, ctx) {
  let activeStatus = ctx.route.query.status || 'all';
  if (!ORDER_STATUSES.some((status) => status.value === activeStatus)) activeStatus = 'all';

  container.innerHTML = `
    ${heading('Administration', 'Platform orders', 'Inspect every vendor order, customer, and payment method across the marketplace.')}
    <div id="adminOrderTabs">${statusTabsHtml(ORDER_STATUSES, activeStatus)}</div>
    <div class="panel">
      <div class="panel-body tight scroll-x">
        <table class="table-clean">
          <thead><tr><th>Order</th><th>Vendor</th><th>Customer</th><th>Total</th><th>Status</th><th>Created</th><th class="text-end"></th></tr></thead>
          <tbody id="adminOrderBody">${skeletonRows(6)}</tbody>
        </table>
      </div>
    </div>
  `;

  const tabs = container.querySelector('#adminOrderTabs');
  const body = container.querySelector('#adminOrderBody');

  function bindTabs() {
    tabs.querySelectorAll('[data-status]').forEach((button) => {
      button.addEventListener('click', () => {
        activeStatus = button.dataset.status;
        loadOrders();
      });
    });
  }

  async function loadOrders() {
    body.innerHTML = skeletonRows(6);
    try {
      const data = await api.admin.orders(activeStatus === 'all' ? {} : { status: activeStatus });
      tabs.innerHTML = statusTabsHtml(ORDER_STATUSES, activeStatus);
      bindTabs();
      body.innerHTML = data.orders.length ? data.orders.map((order) => `
        <tr>
          <td><strong>#${Number(order.id)}</strong><div class="fs-12 text-muted-soft">${e(order.orderNumber)}</div></td>
          <td>${e(order.vendorName)}</td>
          <td>${e(order.customerName)}<div class="fs-12 text-muted-soft">${e(order.customerCompany || order.customerEmail || '')}</div></td>
          <td><strong>${formatMoney(order.totalCents)}</strong></td>
          <td>${statusBadge(order.status)}</td>
          <td>${formatDate(order.createdAt)}</td>
          <td class="text-end"><button class="btn btn-sm btn-outline-brand" type="button" data-admin-order="${Number(order.id)}">${icon('eye', 12)} View</button></td>
        </tr>
      `).join('') : `<tr><td colspan="7">${emptyState({ iconName: 'orders', title: 'No orders in this view', message: 'Try another status tab.' })}</td></tr>`;

      body.querySelectorAll('[data-admin-order]').forEach((button) => {
        button.addEventListener('click', () => {
          const order = data.orders.find((item) => item.id === Number(button.dataset.adminOrder));
          if (order) openAdminOrder(order);
        });
      });
    } catch (error) {
      body.innerHTML = `<tr><td colspan="7">${emptyState({ iconName: 'alert-triangle', title: 'Could not load orders', message: error.message })}</td></tr>`;
    }
  }

  bindTabs();
  await loadOrders();
}

function auditStatus(code) {
  return `<span class="badge-status ${Number(code) >= 400 ? 'out' : 'in'}">${formatNumber(code)}</span>`;
}

export async function renderSecurity(container, ctx) {
  container.innerHTML = `
    ${heading('Administration', 'Security audit log', 'Automated record of sensitive administrative and vendor mutations, including actor, IP address, timestamp, and outcome.', '<button class="btn btn-outline-brand btn-icon" type="button" id="refreshAudit">' + icon('refresh', 14) + ' Refresh</button>')}
    <div class="kpi-grid" id="auditKpis">
      ${kpi({ label: 'Audit events', value: '—', iconName: 'shield' })}
      ${kpi({ label: 'Failed actions', value: '—', iconName: 'alert-triangle', tone: 'danger' })}
      ${kpi({ label: 'Distinct actors', value: '—', iconName: 'users', tone: 'info' })}
      ${kpi({ label: 'Distinct IPs', value: '—', iconName: 'map-pin', tone: 'gold' })}
    </div>
    <div class="panel mb-3">
      <div class="panel-body">
        <div class="row g-2 align-items-end">
          <div class="col-12 col-md-8">
            <label class="form-label" for="auditSearch">Search audit trail</label>
            <input class="form-control" id="auditSearch" type="search" placeholder="Action, actor email, path, or entity…">
          </div>
          <div class="col-12 col-md-4">
            <label class="form-label" for="auditLimit">Show</label>
            <select class="form-select" id="auditLimit">
              <option value="50">50 most recent</option>
              <option value="100" selected>100 most recent</option>
              <option value="200">200 most recent</option>
            </select>
          </div>
        </div>
      </div>
    </div>
    <div class="panel">
      <div class="panel-header"><div><h2>Security events</h2><p>Rate limiting is active on every API route; audit entries are written after each sensitive mutation.</p></div><span class="badge-soft">${icon('lock', 12)} Tamper-evident workflow</span></div>
      <div class="panel-body tight scroll-x">
        <table class="table-clean audit-table">
          <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Entity</th><th>IP address</th><th>Result</th><th>Path</th></tr></thead>
          <tbody id="auditBody">${skeletonRows(7)}</tbody>
        </table>
      </div>
    </div>
  `;

  const kpis = container.querySelector('#auditKpis');
  const body = container.querySelector('#auditBody');
  const searchInput = container.querySelector('#auditSearch');
  const limitSelect = container.querySelector('#auditLimit');
  let logs = [];

  function renderRows() {
    const term = searchInput.value.trim().toLowerCase();
    const rows = term
      ? logs.filter((log) => [log.action, log.actorEmail, log.path, log.entityType, log.ipAddress].filter(Boolean).some((value) => String(value).toLowerCase().includes(term)))
      : logs;
    body.innerHTML = rows.length ? rows.map((log) => `
      <tr>
        <td>${formatDateTime(log.createdAt)}</td>
        <td><strong>${e(log.actorEmail || 'Anonymous')}</strong><div class="fs-12 text-muted-soft text-capitalize">${e(log.actorRole || 'guest')}</div></td>
        <td><span class="audit-action">${e(log.action)}</span></td>
        <td>${e(log.entityType || '—')}${log.entityId ? `<div class="fs-12 text-muted-soft">#${Number(log.entityId)}</div>` : ''}</td>
        <td><code>${e(log.ipAddress || '—')}</code></td>
        <td>${auditStatus(log.statusCode)}</td>
        <td class="audit-path">${e(log.method)} ${e(log.path)}</td>
      </tr>
    `).join('') : `<tr><td colspan="7">${emptyState({ iconName: 'shield', title: 'No audit events found', message: 'Sensitive actions will appear here automatically.' })}</td></tr>`;
  }

  async function loadLogs() {
    body.innerHTML = skeletonRows(7);
    try {
      const data = await api.admin.auditLogs({ limit: Number(limitSelect.value) });
      logs = data.logs;
      const summary = data.summary || {};
      kpis.innerHTML = [
        kpi({ label: 'Audit events', value: formatNumber(summary.total || logs.length), note: 'All recorded actions', iconName: 'shield' }),
        kpi({ label: 'Failed actions', value: formatNumber(summary.failures || 0), note: 'HTTP 4xx or 5xx outcomes', iconName: 'alert-triangle', tone: 'danger' }),
        kpi({ label: 'Distinct actors', value: formatNumber(summary.actors || 0), note: 'Authenticated users', iconName: 'users', tone: 'info' }),
        kpi({ label: 'Distinct IPs', value: formatNumber(summary.ips || 0), note: 'Source addresses', iconName: 'map-pin', tone: 'gold' }),
      ].join('');
      renderRows();
    } catch (error) {
      body.innerHTML = `<tr><td colspan="7">${emptyState({ iconName: 'alert-triangle', title: 'Could not load the audit log', message: error.message })}</td></tr>`;
    }
  }

  searchInput.addEventListener('input', debounce(renderRows, 180));
  limitSelect.addEventListener('change', loadLogs);
  container.querySelector('#refreshAudit').addEventListener('click', loadLogs);
  await loadLogs();
}
