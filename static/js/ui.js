const ICONS = {
  leaf: '<path d="M11 20A7 7 0 0 1 4 13c0-5 4-9 16-9 0 12-4 16-9 16Z"/><path d="M4 20c3-7 8-11 14-14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  cart: '<circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/><path d="M3 4h2l2.4 10.4A2 2 0 0 0 9.4 16h8.9a2 2 0 0 0 1.9-1.4L22 7H6"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  'chevron-left': '<path d="m15 18-6-6 6-6"/>',
  'chevron-right': '<path d="m9 18 6-6-6-6"/>',
  'arrow-right': '<path d="M5 12h14M13 6l6 6-6 6"/>',
  'arrow-up-right': '<path d="M7 17 17 7M7 7h10v10"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6M10 11v6M14 11v6"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  package: '<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/>',
  orders: '<path d="M6 2h12l2 4v16H4V6l2-4Z"/><path d="M4 6h16M8 10h8M8 14h8M8 18h5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  store: '<path d="M3 9 5 3h14l2 6"/><path d="M3 9v11h18V9"/><path d="M9 20v-6h6v6"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1 1.55V21h-4v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3v-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.83-2.83.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3h4v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06A1.7 1.7 0 0 0 19.4 9c.14.61.66 1.05 1.28 1.05H21v4h-.09a1.7 1.7 0 0 0-1.55.95Z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z"/>',
  'star-filled': '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9L12 3Z" fill="currentColor" stroke="none"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  'check-circle': '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  'x-circle': '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  'alert-triangle': '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  truck: '<path d="M10 17h4V5H2v12h3"/><path d="M14 9h4l3 3v5h-3"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  'credit-card': '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  bank: '<path d="M3 21h18M3 10h18M5 6l7-3 7 3M4 10v11M8 10v11M12 10v11M16 10v11M20 10v11"/>',
  'map-pin': '<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  building: '<path d="M3 21h18M5 21V3h9v18M14 8h5v13M8 7h3M8 11h3M8 15h3"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  sparkles: '<path d="m12 3 1.3 4.2L17.5 8.5l-4.2 1.3L12 14l-1.3-4.2L6.5 8.5l4.2-1.3L12 3Z"/><path d="m19 15 .7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7L19 15Z"/><path d="m5 14 .7 2.3L8 17l-2.3.7L5 20l-.7-2.3L2 17l2.3-.7L5 14Z"/>',
  seed: '<path d="M12 22V10"/><path d="M12 14c-4 0-7-3-7-7 4 0 7 3 7 7Z"/><path d="M12 11c0-4 3-7 7-7 0 4-3 7-7 7Z"/>',
  tool: '<path d="M14.7 6.3a4 4 0 0 0-5 5L3 18l3 3 6.7-6.7a4 4 0 0 0 5-5l-2.3 2.3-3-3 2.3-2.3Z"/>',
  drop: '<path d="M12 2s6 7 6 12a6 6 0 0 1-12 0c0-5 6-12 6-12Z"/>',
  layers: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  sprout: '<path d="M12 22V12"/><path d="M12 12C7 12 4 9 4 4c5 0 8 3 8 8Z"/><path d="M12 9c0-4 3-7 8-7 0 4-3 7-8 7Z"/>',
  box: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 7 9 5 9-5"/><path d="M3 7v10l9 5 9-5V7"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>',
  external: '<path d="M15 3h6v6M10 14 21 3"/><path d="M21 14v7H3V3h7"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  money: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/><path d="M6 12h.01M18 12h.01"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  verified: '<path d="m12 2 2.3 2.3 3.2-.4.9 3.1 2.8 1.6-1.4 3 1.4 3-2.8 1.6-.9 3.1-3.2-.4L12 22l-2.3-2.3-3.2.4-.9-3.1L2.8 15l1.4-3-1.4-3 2.8-1.6.9-3.1 3.2.4L12 2Z"/><path d="m8.5 12 2.2 2.2 4.8-5"/>',
  inventory: '<path d="M4 4h16v4H4zM4 8v12h16V8"/><path d="M9 12h6M9 16h6"/>',
  tag: '<path d="M20 13 13 20 3 10V3h7l10 10Z"/><circle cx="7.5" cy="7.5" r="1"/>',
  'bar-chart': '<path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6" rx="1"/><rect x="12" y="8" width="3" height="10" rx="1"/><rect x="17" y="5" width="3" height="13" rx="1"/>',
  'pie-chart': '<path d="M21 12A9 9 0 1 1 12 3v9h9Z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15V3.5Z"/>',
};

export function icon(name, size = 18, className = '') {
  const body = ICONS[name] || ICONS.info;
  return `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character]));
}

export const e = escapeHtml;

export function safeImageUrl(value, fallback = '/static/images/category-soil.png') {
  if (!value || typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (trimmed.startsWith('/static/images/') && !trimmed.includes('..')) return trimmed;
  try {
    const url = new URL(trimmed);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
  } catch {
    // Fall through to the local fallback.
  }
  return fallback;
}

export function safeInternalLink(value) {
  const link = String(value || '');
  return link.startsWith('#/') ? link : '#/';
}

export function initials(name = '') {
  return String(name)
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase() || 'VR';
}

export function avatarHtml(name, size = '', extra = '') {
  return `<span class="avatar ${size} ${extra}" aria-hidden="true">${e(initials(name))}</span>`;
}

export function formatMoney(cents) {
  const value = Number(cents || 0) / 100;
  return `₱${value.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatCompactMoney(cents) {
  const value = Number(cents || 0) / 100;
  if (Math.abs(value) >= 1000000) return `₱${(value / 1000000).toFixed(1)}M`;
  if (Math.abs(value) >= 1000) return `₱${(value / 1000).toFixed(1)}k`;
  return `₱${value.toFixed(0)}`;
}

export function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-PH');
}

export function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-PH', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function formatMonth(value) {
  if (!value) return '';
  const [year, month] = String(value).split('-');
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, 1));
  return date.toLocaleDateString('en-PH', { month: 'short', year: 'numeric' });
}

export function formatRelative(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const formatter = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const ranges = [
    ['year', 31536000],
    ['month', 2592000],
    ['week', 604800],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [unit, secondsInUnit] of ranges) {
    if (Math.abs(seconds) >= secondsInUnit || unit === 'minute') {
      return formatter.format(Math.round(seconds / secondsInUnit), unit);
    }
  }
  return 'just now';
}

export function statusBadge(status) {
  const safe = String(status || '').toLowerCase();
  return `<span class="badge-status ${e(safe)}">${e(safe.replaceAll('-', ' '))}</span>`;
}

export function stockBadge(stock, threshold = 0) {
  if (Number(stock) <= 0) return '<span class="badge-status out">Out of stock</span>';
  if (Number(stock) <= Number(threshold)) return '<span class="badge-status low">Low stock</span>';
  return '<span class="badge-status in">In stock</span>';
}

export function stars(rating = 0, reviewCount = null) {
  const value = Number(rating || 0);
  const filled = Math.round(value);
  let html = '<span class="rating-stars" aria-label="' + e(`${value.toFixed(1)} out of 5`) + '">';
  for (let i = 1; i <= 5; i += 1) {
    html += `<span class="${i <= filled ? '' : 'empty'}">${icon('star-filled', 11)}</span>`;
  }
  html += '</span>';
  if (reviewCount !== null) {
    html += `<span class="rating-value">${value ? value.toFixed(1) : 'New'}${reviewCount ? ` (${formatNumber(reviewCount)})` : ''}</span>`;
  }
  return html;
}

export function toast(message, type = 'success') {
  const root = document.getElementById('toastRoot');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  const iconName = type === 'error' ? 'alert-triangle' : type === 'info' ? 'info' : 'check-circle';
  el.innerHTML = `<div class="toast-body">${icon(iconName, 16)}<span>${e(message)}</span></div>`;
  root.appendChild(el);
  const instance = bootstrap.Toast.getOrCreateInstance(el, { delay: 3800 });
  el.addEventListener('hidden.bs.toast', () => el.remove());
  instance.show();
}

export function showModal({ title, body, footer = '', size = '' }) {
  const root = document.getElementById('modalRoot');
  const id = `modal-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const wrapper = document.createElement('div');
  wrapper.className = 'modal fade';
  wrapper.id = id;
  wrapper.tabIndex = -1;
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.innerHTML = `
    <div class="modal-dialog modal-dialog-centered ${size ? `modal-${size}` : ''}">
      <div class="modal-content">
        <div class="modal-header">
          <h2 class="modal-title">${e(title || '')}</h2>
          <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
        </div>
        <div class="modal-body">${body || ''}</div>
        ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
      </div>
    </div>
  `;
  root.appendChild(wrapper);
  const modal = bootstrap.Modal.getOrCreateInstance(wrapper);
  wrapper.addEventListener('hidden.bs.modal', () => {
    wrapper.remove();
  });
  modal.show();
  return { el: wrapper, modal, close: () => modal.hide() };
}

export function confirmDialog({
  title = 'Are you sure?',
  message = '',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
} = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const { el, modal } = showModal({
      title,
      body: `<p class="mb-0 text-muted-soft" style="font-size:13px">${e(message)}</p>`,
      footer: `
        <button type="button" class="btn btn-outline-brand" data-confirm="false">${e(cancelLabel)}</button>
        <button type="button" class="btn ${danger ? 'btn-danger-soft' : 'btn-brand'}" data-confirm="true">${e(confirmLabel)}</button>
      `,
    });
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
      modal.hide();
    };
    el.querySelectorAll('[data-confirm]').forEach((button) => {
      button.addEventListener('click', () => finish(button.dataset.confirm === 'true'));
    });
    el.addEventListener('hidden.bs.modal', () => {
      if (!settled) {
        settled = true;
        resolve(false);
      }
    });
  });
}

export function debounce(fn, delay = 280) {
  let timer = null;
  return (...args) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), delay);
  };
}

export function setButtonLoading(button, loading, label = 'Working…') {
  if (!button) return;
  if (loading) {
    if (!button.dataset.originalHtml) button.dataset.originalHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="spinner-border spinner-border-sm me-1" aria-hidden="true"></span>${e(label)}`;
  } else {
    button.disabled = false;
    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}

export function clearFieldErrors(form) {
  if (!form) return;
  form.querySelectorAll('.is-invalid').forEach((input) => input.classList.remove('is-invalid'));
  form.querySelectorAll('.invalid-feedback').forEach((feedback) => feedback.remove());
}

export function fieldError(form, field, message) {
  if (!form) return;
  const input = form.querySelector(`[name="${field}"]`);
  if (!input) return;
  input.classList.add('is-invalid');
  let feedback = input.parentElement.querySelector('.invalid-feedback');
  if (!feedback) {
    feedback = document.createElement('div');
    feedback.className = 'invalid-feedback';
    input.parentElement.appendChild(feedback);
  }
  feedback.textContent = message;
}

export function applyApiError(form, error) {
  if (error?.details?.field) {
    fieldError(form, error.details.field, error.message);
  }
  toast(error?.message || 'Something went wrong.', 'error');
}

export function emptyState({ iconName = 'package', title, message, action = '' }) {
  return `
    <div class="empty-state">
      <div class="empty-icon">${icon(iconName, 27)}</div>
      <h3>${e(title)}</h3>
      <p>${e(message)}</p>
      ${action}
    </div>
  `;
}

export function skeletonProductCards(count = 6) {
  return Array.from({ length: count }, () => `
    <div class="col-12 col-sm-6 col-xl-4">
      <div class="skeleton skeleton-card"></div>
    </div>
  `).join('');
}

export function skeletonRows(count = 5) {
  return Array.from({ length: count }, () => `
    <tr><td colspan="6"><div class="skeleton skeleton-line" style="width:100%"></div></td></tr>
  `).join('');
}

export function formatAddress(order) {
  return [order.shippingAddress, order.shippingPhone].filter(Boolean).join(' · ');
}

export function paymentLabel(value) {
  return value === 'cash_on_delivery' ? 'Cash on delivery' : 'Bank transfer';
}

export function renderRevenueChart(canvas, series, options = {}) {
  if (!canvas || typeof Chart === 'undefined') return;
  const existing = Chart.getChart(canvas);
  if (existing) existing.destroy();

  const labels = series.map((row) => {
    if (options.labelFormatter) return options.labelFormatter(row);
    return row.date;
  });
  const values = series.map((row) => Number(row[options.valueKey || 'revenueCents'] || 0) / 100);
  const context = canvas.getContext('2d');
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height || 280);
  gradient.addColorStop(0, 'rgba(47, 125, 90, 0.30)');
  gradient.addColorStop(1, 'rgba(47, 125, 90, 0.01)');

  return new Chart(context, {
    type: options.type || 'line',
    data: {
      labels,
      datasets: [{
        label: options.label || 'Revenue',
        data: values,
        borderColor: '#2f7d5a',
        backgroundColor: options.type === 'bar' ? 'rgba(47, 125, 90, 0.78)' : gradient,
        borderWidth: 2.2,
        pointRadius: 0,
        pointHoverRadius: 5,
        pointHoverBackgroundColor: '#c8a24a',
        pointHoverBorderColor: '#ffffff',
        pointHoverBorderWidth: 2,
        fill: options.type !== 'bar',
        tension: 0.38,
        borderRadius: options.type === 'bar' ? 6 : 0,
        maxBarThickness: 28,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0d3b2c',
          titleColor: '#c9da72',
          bodyColor: '#ffffff',
          padding: 10,
          cornerRadius: 8,
          displayColors: false,
          callbacks: {
            label: (context) => ` ${formatMoney(context.parsed.y * 100)}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: '#8a978f',
            font: { size: 9.5 },
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: options.maxTicks || 7,
          },
        },
        y: {
          beginAtZero: true,
          grid: { color: 'rgba(203, 213, 205, 0.45)', drawTicks: false },
          border: { display: false },
          ticks: {
            color: '#8a978f',
            font: { size: 9.5 },
            padding: 8,
            callback: (value) => formatCompactMoney(value * 100),
          },
        },
      },
    },
  });
}

export function renderDoughnutChart(canvas, labels, values, colors = ['#2f7d5a', '#c8a24a', '#7e9fb8', '#b33a3a', '#9aa69e']) {
  if (!canvas || typeof Chart === 'undefined') return;
  const existing = Chart.getChart(canvas);
  if (existing) existing.destroy();
  return new Chart(canvas.getContext('2d'), {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: colors,
        borderWidth: 2,
        borderColor: '#ffffff',
        hoverOffset: 4,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '68%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 8,
            boxHeight: 8,
            usePointStyle: true,
            pointStyle: 'circle',
            color: '#6d7c73',
            font: { size: 10 },
            padding: 12,
          },
        },
        tooltip: {
          backgroundColor: '#0d3b2c',
          padding: 9,
          cornerRadius: 8,
        },
      },
    },
  });
}

export function productCardHtml(product) {
  const image = safeImageUrl(product.imageUrl);
  const compare = product.compareAtCents && product.compareAtCents > product.priceCents
    ? `<span class="compare-price">${formatMoney(product.compareAtCents)}</span>`
    : '';
  const stockClass = product.stockStatus === 'out' ? 'out' : product.stockStatus === 'low' ? 'low' : '';
  const stockLabel = product.stockStatus === 'out'
    ? 'Out of stock'
    : product.stockStatus === 'low'
      ? `Only ${formatNumber(product.stock)} left`
      : `${formatNumber(product.stock)} in stock`;
  const navUrl = `#/product/${Number(product.id)}`;
  const canBuy = Number(product.stock) > 0;
  const minQty = Math.max(1, Number(product.minOrderQty || 1));
  const maxQty = Math.max(minQty, Number(product.stock || 0));
  const mediaBadge = product.stockStatus === 'out'
    ? '<span class="badge-status out">Out of stock</span>'
    : product.stockStatus === 'low'
      ? '<span class="badge-status low">Low stock</span>'
      : '';
  const quantityControl = canBuy ? `
    <div class="qty-control sm" aria-label="Quantity for ${e(product.name)}">
      <button type="button" data-card-qty="-1" aria-label="Decrease quantity">${icon('minus', 13)}</button>
      <input type="number" data-card-qty-input value="${minQty}" min="${minQty}" max="${maxQty}" step="1" aria-label="Quantity for ${e(product.name)}">
      <button type="button" data-card-qty="1" aria-label="Increase quantity">${icon('plus', 13)}</button>
    </div>
  ` : '';

  return `
    <div class="col-12 col-sm-6 col-xl-4">
      <article class="product-card">
        <div class="product-media">
          <a href="${navUrl}" aria-label="View details for ${e(product.name)}">
            <img src="${e(image)}" alt="${e(product.name)}" loading="lazy" decoding="async">
          </a>
          ${mediaBadge ? `<span class="media-badge">${mediaBadge}</span>` : ''}
        </div>
        <div class="product-body">
          <div class="product-vendor">${icon('store', 12)} ${e(product.vendorName)}</div>
          <h3 class="product-title"><a href="${navUrl}">${e(product.name)}</a></h3>
          <div class="product-meta">
            ${stars(product.rating, product.reviewCount)}
            <span>${e(product.categoryName)} · ${e(product.sku)}</span>
          </div>
          <div class="product-price-row">
            <div>
              <div class="product-price">${formatMoney(product.priceCents)} <small>/ ${e(product.unit)}</small></div>
              ${compare}
            </div>
            <div class="product-stock ${stockClass}">${e(stockLabel)}</div>
          </div>
          <div class="product-actions">
            ${quantityControl}
            <button class="btn btn-brand btn-sm" type="button" data-quick-add="${Number(product.id)}" data-min-qty="${minQty}" ${canBuy ? '' : 'disabled'}>
              ${icon('cart', 14)} ${canBuy ? 'Add to cart' : 'Unavailable'}
            </button>
          </div>
          <a class="product-link" href="${navUrl}">View details ${icon('arrow-right', 13)}</a>
        </div>
      </article>
    </div>
  `;
}

export function vendorCardHtml(vendor) {
  const navUrl = `#/vendors/${encodeURIComponent(vendor.slug)}`;
  return `
    <div class="col-12 col-md-6 col-xl-3">
      <article class="vendor-card">
        <div class="vendor-card-head">
          ${avatarHtml(vendor.name, 'lg')}
          <div class="min-w-0">
            <h3><a href="${navUrl}">${e(vendor.name)}</a></h3>
            <div class="vendor-location">${icon('map-pin', 12)} ${e(vendor.location || 'Philippines')}</div>
          </div>
        </div>
        <p>${e(vendor.description || 'Agricultural supplier listed on Viridian Exchange.')}</p>
        <div class="vendor-card-meta">
          ${stars(vendor.rating, vendor.reviewCount)}
          <span class="badge-soft">${formatNumber(vendor.productCount || 0)} SKUs</span>
        </div>
        <a class="btn btn-outline-brand btn-sm" href="${navUrl}">Visit storefront</a>
      </article>
    </div>
  `;
}

export function kpiCard({ label, value, note = '', iconName = 'chart', tone = '' }) {
  return `
    <div class="kpi-card">
      <span class="kpi-icon ${e(tone)}">${icon(iconName, 18)}</span>
      <div class="kpi-label">${e(label)}</div>
      <div class="kpi-value">${value}</div>
      ${note ? `<div class="kpi-note">${e(note)}</div>` : ''}
    </div>
  `;
}

export function statusTabsHtml(statuses, active, counts = {}) {
  return `
    <div class="status-tabs" role="tablist">
      ${statuses.map(({ value, label }) => `
        <button class="status-tab ${active === value ? 'active' : ''}" type="button" data-status="${e(value)}" role="tab" aria-selected="${active === value}">
          ${e(label)}${counts[value] !== undefined ? `<span class="tab-count">${formatNumber(counts[value])}</span>` : ''}
        </button>
      `).join('')}
    </div>
  `;
}

export function orderCardHtml(order, { perspective = 'customer', actions = '' } = {}) {
  const items = (order.items || []).map((item) => `
    <div class="order-item">
      <img src="${e(safeImageUrl(item.imageUrl))}" alt="" loading="lazy">
      <div class="name">
        <strong>${e(item.productName)}</strong>
        <span>${formatMoney(item.unitPriceCents)} × ${formatNumber(item.quantity)} ${e(item.unit || '')}</span>
      </div>
      <strong>${formatMoney(item.lineTotalCents)}</strong>
    </div>
  `).join('');
  const counterparty = perspective === 'customer'
    ? `<span class="d-inline-flex align-items-center gap-1">${icon('store', 12)} ${e(order.vendorName)}</span>`
    : `<span class="d-inline-flex align-items-center gap-1">${icon('user', 12)} ${e(order.customerName)}${order.customerCompany ? ` · ${e(order.customerCompany)}` : ''}</span>`;

  return `
    <article class="order-card" data-order-id="${Number(order.id)}">
      <div class="order-card-head">
        <div class="order-number">#${Number(order.id)} <span>${e(order.orderNumber)}</span></div>
        ${statusBadge(order.status)}
      </div>
      <div class="order-card-body">
        <div class="order-items">${items}</div>
        <div class="order-total">
          <span>Total</span>
          <strong>${formatMoney(order.totalCents)}</strong>
          <div class="fs-12 text-muted-soft">${formatDate(order.createdAt)}</div>
        </div>
      </div>
      <div class="order-card-foot">
        <div class="d-flex flex-wrap gap-3 align-items-center">
          ${counterparty}
          <span class="d-inline-flex align-items-center gap-1">${icon('credit-card', 12)} ${e(paymentLabel(order.paymentMethod))}</span>
          <span class="d-inline-flex align-items-center gap-1">${icon('map-pin', 12)} ${e(order.shippingAddress)}</span>
        </div>
        <div class="order-actions">${actions}</div>
      </div>
    </article>
  `;
}

export function safeText(value) {
  return e(value ?? '');
}
