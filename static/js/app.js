import { api, state, applySession, resetSession, ApiError } from './api.js';
import {
  icon,
  e,
  avatarHtml,
  formatRelative,
  safeInternalLink,
  showModal,
  toast,
  setButtonLoading,
  applyApiError,
  emptyState,
} from './ui.js';
import * as authPage from './pages/auth.js';
import * as shopPage from './pages/shop.js';
import * as cartPage from './pages/cart.js';
import * as checkoutPage from './pages/checkout.js';
import * as ordersPage from './pages/orders.js';
import * as vendorPage from './pages/vendor.js';
import * as adminPage from './pages/admin.js';

const app = document.getElementById('app');
let shellEventsBound = false;
let notificationStream = null;

const TITLES = {
  '/login': 'Sign in',
  '/register': 'Create account',
  '/shop': 'Discover products',
  '/vendors': 'Vendor directory',
  '/cart': 'Shopping cart',
  '/checkout': 'Checkout',
  '/orders': 'My orders',
  '/vendor': 'Vendor overview',
  '/vendor/products': 'Product catalog',
  '/vendor/inventory': 'Inventory',
  '/vendor/orders': 'Incoming orders',
  '/vendor/analytics': 'Sales analytics',
  '/vendor/settings': 'Store settings',
  '/admin': 'Platform overview',
  '/admin/vendors': 'Vendor management',
  '/admin/users': 'User directory',
  '/admin/orders': 'Platform orders',
  '/admin/security': 'Security audit log',
};

function parseRoute() {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [pathPart, queryPart = ''] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  const segments = path.split('/').filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(queryPart));
  return { path, segments, query };
}

export function navigate(path, { replace = false } = {}) {
  const target = path.startsWith('#') ? path : `#${path}`;
  if (window.location.hash === target) {
    handleRoute();
    return;
  }
  if (replace) {
    window.history.replaceState(null, '', target);
    handleRoute();
  } else {
    window.location.hash = target;
  }
}

function homeForRole(role) {
  if (role === 'vendor') return '/vendor';
  if (role === 'admin') return '/admin';
  return '/shop';
}

function roleLabel(role) {
  return role === 'vendor' ? 'Vendor workspace' : role === 'admin' ? 'Platform admin' : 'Buyer workspace';
}

function setTitle(title) {
  document.title = title ? `${title} · Viridian Exchange` : 'Viridian Exchange';
}

function navItem({ href, label, iconName, active, count = null }) {
  return `
    <a class="side-link ${active ? 'active' : ''}" href="#${e(href)}">
      ${icon(iconName, 18)}
      <span>${e(label)}</span>
      ${count !== null && count > 0 ? `<span class="side-count">${Number(count)}</span>` : ''}
    </a>
  `;
}

function roleNavItems(route) {
  const role = state.user.role;
  if (role === 'vendor') {
    return [
      navItem({ href: '/vendor', label: 'Overview', iconName: 'home', active: route.path === '/vendor' }),
      navItem({ href: '/vendor/products', label: 'Products', iconName: 'package', active: route.path === '/vendor/products' }),
      navItem({ href: '/vendor/inventory', label: 'Inventory', iconName: 'inventory', active: route.path === '/vendor/inventory' }),
      navItem({ href: '/vendor/orders', label: 'Orders', iconName: 'orders', active: route.path === '/vendor/orders' }),
      navItem({ href: '/vendor/analytics', label: 'Analytics', iconName: 'chart', active: route.path === '/vendor/analytics' }),
      navItem({ href: '/vendor/settings', label: 'Store settings', iconName: 'settings', active: route.path === '/vendor/settings' }),
    ].join('');
  }
  if (role === 'admin') {
    return [
      navItem({ href: '/admin', label: 'Overview', iconName: 'home', active: route.path === '/admin' }),
      navItem({ href: '/admin/vendors', label: 'Vendors', iconName: 'building', active: route.path === '/admin/vendors' }),
      navItem({ href: '/admin/orders', label: 'Orders', iconName: 'orders', active: route.path === '/admin/orders' }),
      navItem({ href: '/admin/users', label: 'Users', iconName: 'users', active: route.path === '/admin/users' }),
      navItem({ href: '/admin/security', label: 'Security log', iconName: 'lock', active: route.path === '/admin/security' }),
    ].join('');
  }
  return '';
}

function sidebarMarkup(route) {
  const user = state.user;
  const role = user.role;
  const vendor = state.vendor;
  const displayName = user.name;
  const company = user.companyName || vendor?.name || roleLabel(role);
  const nav = roleNavItems(route);
  const tip = role === 'vendor'
    ? { title: 'Keep stock in sync', text: 'Low-stock alerts and live stock movements keep your storefront accurate as orders arrive.' }
    : { title: 'Marketplace oversight', text: 'Approve suppliers, monitor order volume, and keep marketplace operations running smoothly.' };

  return `
    <aside class="sidebar" id="sidebar">
      <a class="brand" href="#${e(homeForRole(role))}">
        <img class="brand-logo" src="/static/images/logo-gold.png" alt="">
        <span class="brand-copy">
          <strong>VIRIDIAN</strong>
          <span>EXCHANGE</span>
        </span>
      </a>
      <div class="sidebar-label">${role === 'vendor' ? 'Vendor workspace' : 'Administration'}</div>
      <nav class="side-nav" aria-label="Primary">${nav}</nav>
      <div class="sidebar-label">Marketplace</div>
      <nav class="side-nav" aria-label="Marketplace">
        <a class="side-link" href="#/shop">${icon('store', 18)}<span>Browse products</span></a>
        <a class="side-link" href="#/vendors">${icon('building', 18)}<span>Supplier directory</span></a>
      </nav>
      <div class="sidebar-label">Account</div>
      <nav class="side-nav" aria-label="Account">
        <button class="side-link" type="button" data-action="profile">
          ${icon('user', 18)}<span>Account profile</span>
        </button>
        ${role === 'vendor' ? `<a class="side-link" href="#/vendor/settings">${icon('settings', 18)}<span>Store profile</span></a>` : ''}
        <button class="side-link" type="button" data-action="logout">
          ${icon('logout', 18)}<span>Sign out</span>
        </button>
      </nav>
      <div class="sidebar-foot">
        <div class="sidebar-tip">
          <strong>${e(tip.title)}</strong>
          <p>${e(tip.text)}</p>
        </div>
        <div class="sidebar-user">
          ${avatarHtml(displayName, '', role === 'admin' ? 'gold' : '')}
          <div class="sidebar-user-copy">
            <strong>${e(displayName)}</strong>
            <span>${e(company)}</span>
          </div>
          <button class="icon-btn" type="button" data-action="logout" title="Sign out" aria-label="Sign out">${icon('logout', 16)}</button>
        </div>
      </div>
    </aside>
    <div class="sidebar-backdrop" id="sidebarBackdrop"></div>
  `;
}

function topnavMarkup(route) {
  const onShop = route.path === '/shop' || route.segments[0] === 'product';
  const onVendors = route.path === '/vendors' || route.segments[0] === 'vendors';
  return `
    <nav class="topnav" aria-label="Marketplace">
      <a class="topnav-link ${onShop ? 'active' : ''}" href="#/shop">Marketplace</a>
      <a class="topnav-link ${onVendors ? 'active' : ''}" href="#/vendors">Suppliers</a>
    </nav>
  `;
}

function topbarMarkup(route) {
  const user = state.user;
  const searchValue = route.query.q || '';
  const unread = Number(state.unreadNotifications || 0);
  const cartCount = Number(state.cartCount || 0);
  const isCustomer = user.role === 'customer';

  return `
    <header class="topbar">
      <div class="topbar-inner">
        <button class="icon-btn mobile-only" type="button" ${isCustomer ? 'data-bs-toggle="offcanvas" data-bs-target="#mobileNav" aria-controls="mobileNav"' : 'id="sidebarToggle" aria-controls="sidebar" aria-expanded="false"'} aria-label="Open navigation">${icon('menu', 20)}</button>
        <a class="brand topbar-brand" href="#${e(homeForRole(user.role))}" aria-label="Viridian Exchange home">
          <img class="brand-logo" src="/static/images/logo-green.png" alt="">
          <span class="brand-copy"><strong>VIRIDIAN</strong><span>EXCHANGE</span></span>
        </a>
        ${topnavMarkup(route)}
        <form class="topbar-search" id="globalSearchForm" role="search">
          ${icon('search', 16)}
          <input type="search" name="q" value="${e(searchValue)}" placeholder="Search products, SKUs, or suppliers…" aria-label="Search products">
        </form>
        <div class="topbar-actions">
          ${isCustomer ? '' : `<span class="badge-soft d-none d-xxl-inline-flex">${icon(roleIcon(user.role), 12)} ${e(roleLabel(user.role))}</span>`}
          <button class="icon-btn" type="button" id="notifBtn" aria-label="Notifications" aria-expanded="false" aria-controls="notifPanel">
            ${icon('bell', 18)}
            <span class="badge-dot ${unread > 0 ? '' : 'hide'}" id="notifBadge">${unread > 99 ? '99+' : unread}</span>
          </button>
          ${isCustomer ? `
            <a class="cart-button" href="#/cart" id="cartBtn" aria-label="Cart">
              ${icon('cart', 18)}
              <span class="cart-label">Cart</span>
              <span class="cart-count ${cartCount > 0 ? '' : 'hide'}" id="cartBadge">${cartCount > 99 ? '99+' : cartCount}</span>
            </a>
          ` : ''}
          <div class="dropdown">
            <button class="user-chip" type="button" data-bs-toggle="dropdown" aria-expanded="false" aria-label="Account menu">
              ${avatarHtml(user.name, 'sm', user.role === 'admin' ? 'gold' : '')}
              <span class="user-chip-copy">
                <strong>${e(user.name)}</strong>
                <span>${e(user.role)}</span>
              </span>
              ${icon('chevron-down', 14)}
            </button>
            <ul class="dropdown-menu dropdown-menu-end shadow-sm">
              <li><div class="px-3 py-2"><strong class="d-block">${e(user.name)}</strong><span class="text-muted-soft fs-12">${e(user.email)}</span></div></li>
              <li><hr class="dropdown-divider"></li>
              <li><button class="dropdown-item" type="button" data-action="profile">${icon('user', 14)} Account profile</button></li>
              ${user.role === 'vendor' ? `<li><a class="dropdown-item" href="#/vendor/settings">${icon('settings', 14)} Store settings</a></li>` : ''}
              ${user.role === 'customer' ? `<li><a class="dropdown-item" href="#/orders">${icon('orders', 14)} My orders</a></li>` : ''}
              <li><button class="dropdown-item text-danger" type="button" data-action="logout">${icon('logout', 14)} Sign out</button></li>
            </ul>
          </div>
        </div>
      </div>
    </header>
    <div class="notif-panel" id="notifPanel" aria-label="Notifications">
      <div class="notif-head">
        <strong>Notifications</strong>
        <button type="button" id="notifReadAll">Mark all as read</button>
      </div>
      <div class="notif-list" id="notifList">
        <div class="p-4 text-center text-muted-soft fs-12">Loading…</div>
      </div>
    </div>
  `;
}

function roleIcon(role) {
  return role === 'vendor' ? 'store' : role === 'admin' ? 'shield' : 'user';
}

function accountLinksMarkup() {
  if (!state.user) {
    return `
      <a class="btn btn-brand w-100" href="#/login">Sign in</a>
      <a class="btn btn-outline-brand w-100" href="#/register">Create account</a>
    `;
  }
  return `
    <button class="mobile-nav-item" type="button" data-action="profile">${icon('user', 18)} Account profile</button>
    <button class="mobile-nav-item" type="button" data-action="logout">${icon('logout', 18)} Sign out</button>
  `;
}

function mobileNavMarkup(route) {
  const user = state.user;
  const isCustomer = user?.role === 'customer';
  const onShop = route.path === '/shop' || route.segments[0] === 'product';
  const onVendors = route.path === '/vendors' || route.segments[0] === 'vendors';
  return `
    <div class="offcanvas offcanvas-end mobile-nav" tabindex="-1" id="mobileNav" aria-labelledby="mobileNavTitle">
      <div class="offcanvas-header">
        <h2 class="offcanvas-title" id="mobileNavTitle">Menu</h2>
        <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Close navigation"></button>
      </div>
      <div class="offcanvas-body">
        <form class="mobile-search" id="mobileSearchForm" role="search">
          ${icon('search', 16)}
          <input type="search" name="q" placeholder="Search products, SKUs, suppliers…" aria-label="Search products">
        </form>
        <div>
          <div class="mobile-nav-label">Marketplace</div>
          <nav class="mobile-nav-links" aria-label="Marketplace">
            <a class="${onShop ? 'active' : ''}" href="#/shop">${icon('store', 18)} Marketplace</a>
            <a class="${onVendors ? 'active' : ''}" href="#/vendors">${icon('building', 18)} Suppliers</a>
            ${isCustomer ? `<a class="${route.path === '/cart' ? 'active' : ''}" href="#/cart">${icon('cart', 18)} Cart${state.cartCount ? ` (${Number(state.cartCount)})` : ''}</a>` : ''}
            ${isCustomer ? `<a class="${route.path === '/orders' ? 'active' : ''}" href="#/orders">${icon('orders', 18)} My orders</a>` : ''}
          </nav>
        </div>
        ${user && user.role !== 'customer' ? `
          <div>
            <div class="mobile-nav-label">${user.role === 'vendor' ? 'Vendor workspace' : 'Administration'}</div>
            <nav class="mobile-nav-links" aria-label="Workspace">
              ${roleNavItems(route)}
            </nav>
          </div>
        ` : ''}
        <div class="mobile-nav-account">
          ${accountLinksMarkup()}
        </div>
      </div>
    </div>
  `;
}

function guestTopbar(route) {
  const searchValue = route.query.q || '';
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <a class="brand topbar-brand" href="#/shop" aria-label="Viridian Exchange home">
          <img class="brand-logo" src="/static/images/logo-green.png" alt="">
          <span class="brand-copy"><strong>VIRIDIAN</strong><span>EXCHANGE</span></span>
        </a>
        ${topnavMarkup(route)}
        <form class="topbar-search" id="globalSearchForm" role="search">
          ${icon('search', 16)}
          <input type="search" name="q" value="${e(searchValue)}" placeholder="Search products, SKUs, or suppliers…" aria-label="Search products">
        </form>
        <div class="topbar-actions">
          <a class="btn btn-outline-brand btn-sm d-none d-md-inline-flex" href="#/login">Sign in</a>
          <a class="btn btn-brand btn-sm d-none d-md-inline-flex" href="#/register">Create account</a>
          <button class="icon-btn mobile-only" type="button" data-bs-toggle="offcanvas" data-bs-target="#mobileNav" aria-controls="mobileNav" aria-label="Open navigation">${icon('menu', 20)}</button>
        </div>
      </div>
    </header>
  `;
}

function footerMarkup() {
  const user = state.user;
  const accountLinks = !user
    ? '<a href="#/login">Sign in</a><a href="#/register">Create account</a>'
    : user.role === 'customer'
      ? '<a href="#/orders">My orders</a><a href="#/cart">Shopping cart</a>'
      : user.role === 'vendor'
        ? '<a href="#/vendor">Vendor workspace</a><a href="#/vendor/settings">Store settings</a>'
        : '<a href="#/admin">Platform overview</a><a href="#/admin/security">Security log</a>';
  return `
    <footer class="site-footer">
      <div class="footer-inner">
        <div class="footer-brand">
          <a class="brand" href="#${e(homeForRole(user?.role || 'customer'))}">
            <img class="brand-logo" src="/static/images/logo-gold.png" alt="">
            <span class="brand-copy"><strong>VIRIDIAN</strong><span>EXCHANGE</span></span>
          </a>
          <p>A multi-vendor marketplace for agricultural supplies, built for commercial growers and the suppliers who serve them.</p>
        </div>
        <nav class="footer-col" aria-label="Marketplace">
          <h2>Marketplace</h2>
          <a href="#/shop">Browse products</a>
          <a href="#/vendors">Supplier directory</a>
        </nav>
        <nav class="footer-col" aria-label="Account">
          <h2>Account</h2>
          ${accountLinks}
        </nav>
      </div>
      <div class="footer-base">
        <span>© 2026 Viridian Exchange</span>
        <span>Live catalogues, stock, and multi-vendor ordering.</span>
      </div>
    </footer>
  `;
}

function shellMarkup(route) {
  if (!state.user) {
    return `
      ${guestTopbar(route)}
      ${mobileNavMarkup(route)}
      <main id="pageContent" class="page-content"></main>
      ${footerMarkup()}
    `;
  }
  const dashboard = state.user.role === 'vendor' || state.user.role === 'admin';
  return `
    <div class="app-shell">
      ${dashboard ? sidebarMarkup(route) : ''}
      <div class="main-shell">
        ${topbarMarkup(route)}
        <main id="pageContent" class="page-content"></main>
        ${footerMarkup()}
      </div>
    </div>
    ${mobileNavMarkup(route)}
  `;
}

function renderShell(route) {
  app.innerHTML = shellMarkup(route);
  bindShellEvents(route);
  if (state.user) ensureNotificationStream();
}

function bindShellEvents(route) {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const toggle = document.getElementById('sidebarToggle');

  const closeSidebar = () => {
    sidebar?.classList.remove('open');
    backdrop?.classList.remove('open');
    toggle?.setAttribute('aria-expanded', 'false');
  };

  toggle?.addEventListener('click', () => {
    const open = sidebar?.classList.toggle('open');
    backdrop?.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(Boolean(open)));
  });
  backdrop?.addEventListener('click', closeSidebar);
  sidebar?.querySelectorAll('a, button').forEach((element) => {
    element.addEventListener('click', () => {
      if (window.innerWidth < 992) closeSidebar();
    });
  });

  document.querySelectorAll('[data-action="logout"]').forEach((button) => {
    button.addEventListener('click', logout);
  });
  document.querySelectorAll('[data-action="profile"]').forEach((button) => {
    button.addEventListener('click', openProfileModal);
  });

  const submitSearch = (form) => {
    const value = new FormData(form).get('q')?.toString().trim() || '';
    const offcanvas = bootstrap.Offcanvas.getInstance(document.getElementById('mobileNav'));
    offcanvas?.hide();
    navigate(`/shop${value ? `?q=${encodeURIComponent(value)}` : ''}`);
  };

  const searchForm = document.getElementById('globalSearchForm');
  searchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    submitSearch(searchForm);
  });

  const mobileSearchForm = document.getElementById('mobileSearchForm');
  mobileSearchForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    submitSearch(mobileSearchForm);
  });

  document.getElementById('notifBtn')?.addEventListener('click', toggleNotifications);
  document.getElementById('notifReadAll')?.addEventListener('click', markAllNotificationsRead);

  if (!shellEventsBound) {
    document.addEventListener('click', (event) => {
      const panel = document.getElementById('notifPanel');
      const button = document.getElementById('notifBtn');
      if (panel?.classList.contains('open') && !panel.contains(event.target) && !button?.contains(event.target)) {
        panel.classList.remove('open');
      }
    });
    window.addEventListener('auth:expired', () => {
      closeNotificationStream();
      resetSession();
      toast('Your session expired. Please sign in again.', 'info');
      navigate(`/login?next=${encodeURIComponent(window.location.hash.slice(1) || '/shop')}`);
    });
    shellEventsBound = true;
  }
}

function refreshBadges() {
  const cartBadge = document.getElementById('cartBadge');
  if (cartBadge) {
    cartBadge.textContent = state.cartCount > 99 ? '99+' : String(state.cartCount || 0);
    cartBadge.classList.toggle('hide', !state.cartCount);
  }
  const notifBadge = document.getElementById('notifBadge');
  if (notifBadge) {
    notifBadge.textContent = state.unreadNotifications > 99 ? '99+' : String(state.unreadNotifications || 0);
    notifBadge.classList.toggle('hide', !state.unreadNotifications);
  }
}

export function refreshShell() {
  const route = parseRoute();
  if (route.path === '/login' || route.path === '/register') return;
  renderShell(route);
  handleRoute();
}

function closeNotificationStream() {
  if (notificationStream) {
    notificationStream.close();
    notificationStream = null;
  }
}

function ensureNotificationStream() {
  if (!state.user || notificationStream || typeof EventSource === 'undefined') return;
  notificationStream = new EventSource('/api/notifications/stream');
  notificationStream.addEventListener('ready', () => {
    // The stream is connected; the browser will reconnect automatically.
  });
  notificationStream.addEventListener('notification', (event) => {
    let notification = null;
    try {
      notification = JSON.parse(event.data);
    } catch {
      return;
    }
    state.unreadNotifications = Number(state.unreadNotifications || 0) + 1;
    refreshBadges();
    const summary = notification.message ? `${notification.title} — ${notification.message}` : notification.title;
    toast(summary, 'info');
    const panel = document.getElementById('notifPanel');
    if (panel?.classList.contains('open')) loadNotifications();
  });
}

function notificationIconName(type) {
  return type === 'order' || type === 'order_status'
    ? 'orders'
    : type === 'low_stock'
      ? 'alert-triangle'
      : type === 'review'
        ? 'star'
        : 'bell';
}

async function loadNotifications() {
  const panel = document.getElementById('notifPanel');
  const list = document.getElementById('notifList');
  if (!list) return;
  list.innerHTML = '<div class="p-4 text-center text-muted-soft fs-12">Loading…</div>';
  try {
    const data = await api.notifications.list();
    state.unreadNotifications = data.unread || 0;
    refreshBadges();
    if (!data.notifications.length) {
      list.innerHTML = '<div class="p-4 text-center text-muted-soft fs-12">You are all caught up.</div>';
      return;
    }
    list.innerHTML = data.notifications.map((notification) => `
      <a class="notif-item ${notification.isRead ? '' : 'unread'}" href="${e(safeInternalLink(notification.link))}" data-notif-id="${Number(notification.id)}">
        <span class="notif-icon">${icon(notificationIconName(notification.type), 14)}</span>
        <span class="notif-copy">
          <strong>${e(notification.title)}</strong>
          <p>${e(notification.message || '')}</p>
          <span>${e(formatRelative(notification.createdAt))}</span>
        </span>
      </a>
    `).join('');
    list.querySelectorAll('[data-notif-id]').forEach((link) => {
      link.addEventListener('click', async () => {
        panel?.classList.remove('open');
        try {
          await api.notifications.markRead(link.dataset.notifId);
          state.unreadNotifications = Math.max(0, state.unreadNotifications - 1);
          refreshBadges();
        } catch {
          // Navigation should still work if the read receipt fails.
        }
      });
    });
  } catch (error) {
    list.innerHTML = `<div class="p-4 text-center text-muted-soft fs-12">${e(error.message || 'Could not load notifications.')}</div>`;
  }
}

async function toggleNotifications() {
  const panel = document.getElementById('notifPanel');
  const button = document.getElementById('notifBtn');
  if (!panel) return;
  if (panel.classList.contains('open')) {
    panel.classList.remove('open');
    button?.setAttribute('aria-expanded', 'false');
    return;
  }
  panel.classList.add('open');
  button?.setAttribute('aria-expanded', 'true');
  await loadNotifications();
}

async function markAllNotificationsRead() {
  try {
    await api.notifications.markAllRead();
    state.unreadNotifications = 0;
    refreshBadges();
    document.querySelectorAll('.notif-item.unread').forEach((item) => item.classList.remove('unread'));
    toast('All notifications marked as read.', 'info');
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function logout() {
  try {
    await api.auth.logout();
  } catch {
    // Clear local state even if the session was already gone.
  }
  closeNotificationStream();
  resetSession();
  toast('You have been signed out.', 'info');
  navigate('/login');
}

function openProfileModal() {
  if (!state.user) return;
  const user = state.user;
  const { el, modal } = showModal({
    title: 'Account profile',
    body: `
      <form id="profileForm" class="row g-3" novalidate>
        <div class="col-12">
          <label class="form-label" for="profileName">Full name</label>
          <input class="form-control" id="profileName" name="name" value="${e(user.name)}" required minlength="2" maxlength="100">
        </div>
        <div class="col-12">
          <label class="form-label" for="profileCompany">Company / business</label>
          <input class="form-control" id="profileCompany" name="companyName" value="${e(user.companyName || '')}" maxlength="150">
        </div>
        <div class="col-12">
          <label class="form-label" for="profilePhone">Phone</label>
          <input class="form-control" id="profilePhone" name="phone" value="${e(user.phone || '')}" maxlength="40">
        </div>
        <div class="col-12">
          <label class="form-label">Email</label>
          <input class="form-control" value="${e(user.email)}" disabled>
          <div class="form-text">Email changes are managed by the platform administrator.</div>
        </div>
        <div class="col-12 d-flex justify-content-end gap-2">
          <button class="btn btn-outline-brand" type="button" data-bs-dismiss="modal">Cancel</button>
          <button class="btn btn-brand" type="submit">Save changes</button>
        </div>
      </form>
    `,
  });
  const form = el.querySelector('#profileForm');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type="submit"]');
    if (!form.reportValidity()) return;
    setButtonLoading(button, true, 'Saving…');
    try {
      const payload = await api.auth.updateProfile({
        name: form.name.value.trim(),
        companyName: form.companyName.value.trim(),
        phone: form.phone.value.trim(),
      });
      applySession(payload);
      modal.hide();
      toast('Profile updated.', 'success');
      refreshShell();
    } catch (error) {
      applyApiError(form, error);
    } finally {
      setButtonLoading(button, false);
    }
  });
}

function accessDenied(container, message = 'Your account does not have access to this workspace.') {
  container.innerHTML = emptyState({
    iconName: 'lock',
    title: 'Access denied',
    message,
    action: `<a class="btn btn-brand" href="#${e(homeForRole(state.user?.role || 'customer'))}">Go to my workspace</a>`,
  });
}

async function renderNotFound(container) {
  container.innerHTML = emptyState({
    iconName: 'search',
    title: 'Page not found',
    message: 'The page you are looking for may have moved or no longer exists.',
    action: '<a class="btn btn-brand" href="#/shop">Browse marketplace</a>',
  });
}

function loadingMarkup() {
  return `
    <div class="d-flex flex-column align-items-center justify-content-center py-5" style="min-height:320px">
      <div class="spinner-border" style="color:var(--leaf);width:2rem;height:2rem" role="status"></div>
      <p class="mt-3 mb-0 text-muted-soft fs-12">Loading workspace…</p>
    </div>
  `;
}

async function renderPage(route, pageRenderer, options = {}) {
  renderShell(route);
  const container = document.getElementById('pageContent');
  if (!container) return;
  container.innerHTML = loadingMarkup();
  const ctx = {
    state,
    route,
    navigate,
    refreshShell,
    refreshBadges,
    setTitle,
    openProfileModal,
    options: options.options || {},
  };
  try {
    await pageRenderer(container, ctx);
    setTitle(options.title || TITLES[route.path] || 'Viridian Exchange');
    window.scrollTo({ top: 0, behavior: 'instant' });
  } catch (error) {
    console.error(error);
    if (error instanceof ApiError && error.status === 401) return;
    container.innerHTML = emptyState({
      iconName: 'alert-triangle',
      title: 'Something went wrong',
      message: error?.message || 'The page could not be loaded.',
      action: '<button class="btn btn-brand" type="button" data-page-reload>Reload page</button>',
    });
    container.querySelector('[data-page-reload]')?.addEventListener('click', () => window.location.reload());
  }
}

async function handleRoute() {
  const route = parseRoute();

  if (!window.location.hash) {
    navigate(state.user ? homeForRole(state.user.role) : '/shop', { replace: true });
    return;
  }

  if (route.path === '/login' || route.path === '/register') {
    if (state.user) {
      navigate(homeForRole(state.user.role), { replace: true });
      return;
    }
    const renderer = route.path === '/login' ? authPage.renderLogin : authPage.renderRegister;
    setTitle(TITLES[route.path]);
    await renderer(app, {
      state,
      route,
      navigate,
      applySession,
      setTitle,
    });
    return;
  }

  if (route.path === '/') {
    navigate(state.user ? homeForRole(state.user.role) : '/shop', { replace: true });
    return;
  }

  const publicPaths = new Set(['/shop', '/vendors']);
  const isPublic = publicPaths.has(route.path) || route.segments[0] === 'product' || route.segments[0] === 'vendors';
  const requiresCustomer = ['/cart', '/checkout', '/orders'].includes(route.path);
  const requiresVendor = route.segments[0] === 'vendor';
  const requiresAdmin = route.segments[0] === 'admin';

  if (!state.user && !isPublic) {
    navigate(`/login?next=${encodeURIComponent(`${route.path}${window.location.search || ''}`)}`);
    return;
  }

  if (requiresCustomer) {
    if (state.user.role !== 'customer') {
      renderShell(route);
      accessDenied(document.getElementById('pageContent'), 'This area is reserved for buyer accounts.');
      return;
    }
  }

  if (requiresVendor) {
    if (state.user.role !== 'vendor') {
      renderShell(route);
      accessDenied(document.getElementById('pageContent'), 'This workspace is reserved for vendor accounts.');
      return;
    }
    if (state.vendor?.status !== 'active') {
      renderShell(route);
      document.getElementById('pageContent').innerHTML = emptyState({
        iconName: 'alert-triangle',
        title: 'Vendor account unavailable',
        message: 'Your vendor account is not active. Contact the platform administrator to restore access.',
        action: '<button class="btn btn-outline-brand" type="button" data-action="logout">Sign out</button>',
      });
      document.querySelectorAll('[data-action="logout"]').forEach((button) => button.addEventListener('click', logout));
      return;
    }
  }

  if (requiresAdmin && state.user.role !== 'admin') {
    renderShell(route);
    accessDenied(document.getElementById('pageContent'), 'This area is reserved for platform administrators.');
    return;
  }

  if (route.path === '/shop') {
    await renderPage(route, shopPage.renderCatalog, { title: TITLES['/shop'] });
    return;
  }
  if (route.path === '/vendors' && !route.segments[1]) {
    await renderPage(route, shopPage.renderVendors, { title: TITLES['/vendors'] });
    return;
  }
  if (route.segments[0] === 'vendors' && route.segments[1]) {
    await renderPage(route, shopPage.renderStorefront, { title: 'Vendor storefront', options: { slug: route.segments[1] } });
    return;
  }
  if (route.segments[0] === 'product' && route.segments[1]) {
    await renderPage(route, shopPage.renderProduct, { title: 'Product details', options: { id: route.segments[1] } });
    return;
  }
  if (route.path === '/cart') {
    await renderPage(route, cartPage.render, { title: TITLES['/cart'] });
    return;
  }
  if (route.path === '/checkout') {
    await renderPage(route, checkoutPage.render, { title: TITLES['/checkout'] });
    return;
  }
  if (route.path === '/orders') {
    await renderPage(route, ordersPage.render, { title: TITLES['/orders'] });
    return;
  }
  if (route.path === '/vendor') {
    await renderPage(route, vendorPage.renderOverview, { title: TITLES['/vendor'] });
    return;
  }
  if (route.path === '/vendor/products') {
    await renderPage(route, vendorPage.renderProducts, { title: TITLES['/vendor/products'] });
    return;
  }
  if (route.path === '/vendor/inventory') {
    await renderPage(route, vendorPage.renderInventory, { title: TITLES['/vendor/inventory'] });
    return;
  }
  if (route.path === '/vendor/orders') {
    await renderPage(route, vendorPage.renderOrders, { title: TITLES['/vendor/orders'] });
    return;
  }
  if (route.path === '/vendor/analytics') {
    await renderPage(route, vendorPage.renderAnalytics, { title: TITLES['/vendor/analytics'] });
    return;
  }
  if (route.path === '/vendor/settings') {
    await renderPage(route, vendorPage.renderSettings, { title: TITLES['/vendor/settings'] });
    return;
  }
  if (route.path === '/admin') {
    await renderPage(route, adminPage.renderOverview, { title: TITLES['/admin'] });
    return;
  }
  if (route.path === '/admin/vendors') {
    await renderPage(route, adminPage.renderVendors, { title: TITLES['/admin/vendors'] });
    return;
  }
  if (route.path === '/admin/users') {
    await renderPage(route, adminPage.renderUsers, { title: TITLES['/admin/users'] });
    return;
  }
  if (route.path === '/admin/orders') {
    await renderPage(route, adminPage.renderOrders, { title: TITLES['/admin/orders'] });
    return;
  }
  if (route.path === '/admin/security') {
    await renderPage(route, adminPage.renderSecurity, { title: TITLES['/admin/security'] });
    return;
  }

  renderShell(route);
  await renderNotFound(document.getElementById('pageContent'));
}

async function boot() {
  try {
    const payload = await api.auth.me();
    applySession(payload);
    if (state.user) ensureNotificationStream();
  } catch (error) {
    console.error(error);
    resetSession();
  }
  window.addEventListener('hashchange', handleRoute);
  await handleRoute();
}

boot();
