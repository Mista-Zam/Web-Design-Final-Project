import { api } from '../api.js';
import {
  icon,
  e,
  toast,
  setButtonLoading,
  clearFieldErrors,
  fieldError,
} from '../ui.js';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@demo.com', note: 'Platform control' },
  { role: 'Vendor', email: 'vendor@demo.com', note: 'Green Valley Supply' },
  { role: 'Buyer', email: 'customer@demo.com', note: 'Acme Retail Co.' },
];

function brandMark() {
  return `
    <a class="auth-brand" href="#/shop">
      <img src="/static/images/logo-gold.png" alt="">
      <span>
        <strong>VIRIDIAN</strong>
        <span>EXCHANGE</span>
      </span>
    </a>
  `;
}

function mobileBrandMark() {
  return `
    <a class="auth-brand" href="#/shop" aria-label="Viridian Exchange home">
      <img src="/static/images/logo-green.png" alt="">
      <span>
        <strong>VIRIDIAN</strong>
        <span>EXCHANGE</span>
      </span>
    </a>
  `;
}

function authHero(mode) {
  const isRegister = mode === 'register';
  return `
    <section class="auth-hero">
      ${brandMark()}
      <div class="auth-hero-content">
        <span class="eyebrow">${isRegister ? 'Join the exchange' : 'B2B agriculture, reimagined'}</span>
        <h1>${isRegister ? 'Grow your business with the <em>right</em> suppliers.' : 'Wholesale sourcing without the <em>friction.</em>'}</h1>
        <p>
          ${isRegister
            ? 'Create a buyer or vendor account to compare catalogues, manage inventory, and transact on a marketplace built for commercial growers.'
            : 'Compare agricultural suppliers, check live stock, and place multi-supplier orders from one workspace.'}
        </p>
        <div class="auth-stats">
          <div class="auth-stat"><strong>Live</strong><span>Stock and pricing</span></div>
          <div class="auth-stat"><strong>One</strong><span>Multi-supplier cart</span></div>
          <div class="auth-stat"><strong>Role</strong><span>Buyer, vendor, admin</span></div>
        </div>
      </div>
      <div class="auth-quote">
        Live availability is confirmed at checkout, so suppliers can keep selling with confidence as orders arrive.
        <strong>Built for daily marketplace operations</strong>
      </div>
    </section>
  `;
}

function authPanel({ title, subtitle, body, footer }) {
  return `
    <section class="auth-panel">
      <div class="auth-card">
        <div class="auth-mobile-brand">${mobileBrandMark()}</div>
        <div class="auth-card-head">
          <span class="eyebrow">Viridian Exchange</span>
          <h2>${e(title)}</h2>
          <p>${e(subtitle)}</p>
        </div>
        <div class="auth-error" id="authError" role="alert"></div>
        ${body}
        ${footer}
      </div>
    </section>
  `;
}

function demoGrid() {
  return `
    <div class="auth-divider">Demo accounts · password demo1234</div>
    <div class="demo-grid">
      ${DEMO_ACCOUNTS.map((account) => `
        <button class="demo-btn" type="button" data-demo-email="${e(account.email)}" data-demo-password="demo1234">
          <strong>${e(account.role)}</strong>
          <span>${e(account.note)}</span>
        </button>
      `).join('')}
    </div>
  `;
}

function safeNext(value) {
  const next = String(value || '');
  return next.startsWith('/') && !next.startsWith('//') ? next : '';
}

function homeForRole(role) {
  if (role === 'vendor') return '/vendor';
  if (role === 'admin') return '/admin';
  return '/shop';
}

function showError(message) {
  const box = document.getElementById('authError');
  if (!box) return;
  box.textContent = message;
  box.classList.add('show');
}

function clearError() {
  const box = document.getElementById('authError');
  if (!box) return;
  box.textContent = '';
  box.classList.remove('show');
}

function bindPasswordToggles(root) {
  root.querySelectorAll('[data-toggle-password]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = root.querySelector(`#${button.dataset.togglePassword}`);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      button.innerHTML = icon(show ? 'x-circle' : 'eye', 15);
    });
  });
}

export async function renderLogin(container, ctx) {
  container.innerHTML = `
    <div class="auth-shell">
      ${authHero('login')}
      ${authPanel({
        title: 'Welcome back',
        subtitle: 'Sign in to manage stock, orders, and sourcing.',
        body: `
          <form class="auth-form" id="loginForm" novalidate>
            <div class="form-group">
              <label class="form-label" for="loginEmail">Work email <span class="required" aria-hidden="true">*</span></label>
              <input class="form-control" id="loginEmail" name="email" type="email" autocomplete="email" required placeholder="you@company.com">
            </div>
            <div class="form-group">
              <label class="form-label" for="loginPassword">Password <span class="required" aria-hidden="true">*</span></label>
              <div class="position-relative">
                <input class="form-control pe-5" id="loginPassword" name="password" type="password" autocomplete="current-password" required minlength="8" placeholder="Your password">
                <button class="btn btn-sm position-absolute top-50 end-0 translate-middle-y text-muted-soft" type="button" data-toggle-password="loginPassword" aria-label="Show password">${icon('eye', 15)}</button>
              </div>
            </div>
            <button class="btn btn-brand btn-submit" type="submit">Sign in ${icon('arrow-right', 15)}</button>
          </form>
          ${demoGrid()}
        `,
        footer: `
          <p class="auth-switch">New to Viridian? <a href="#/register">Create an account</a></p>
        `,
      })}
    </div>
  `;

  bindPasswordToggles(container);
  const form = container.querySelector('#loginForm');
  form.addEventListener('input', clearError);

  container.querySelectorAll('[data-demo-email]').forEach((button) => {
    button.addEventListener('click', () => {
      form.email.value = button.dataset.demoEmail;
      form.password.value = button.dataset.demoPassword;
      form.requestSubmit();
    });
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFieldErrors(form);
    clearError();
    if (!form.reportValidity()) return;

    const submit = form.querySelector('[type="submit"]');
    setButtonLoading(submit, true, 'Signing in…');
    try {
      const payload = await api.auth.login({
        email: form.email.value.trim(),
        password: form.password.value,
      });
      ctx.applySession(payload);
      toast(`Welcome back, ${payload.user.name.split(' ')[0]}.`, 'success');
      const next = safeNext(ctx.route.query.next);
      ctx.navigate(next || homeForRole(payload.user.role), { replace: true });
    } catch (error) {
      if (error.details?.field === 'email' || error.details?.field === 'password') {
        fieldError(form, error.details.field, error.message);
      }
      showError(error.message || 'Could not sign in.');
    } finally {
      setButtonLoading(submit, false);
    }
  });
}

export async function renderRegister(container, ctx) {
  container.innerHTML = `
    <div class="auth-shell">
      ${authHero('register')}
      ${authPanel({
        title: 'Create your account',
        subtitle: 'Buyer and vendor accounts are both free to start.',
        body: `
          <form class="auth-form" id="registerForm" novalidate>
            <div class="form-group">
              <label class="form-label" for="registerRole">Account type <span class="required" aria-hidden="true">*</span></label>
              <select class="form-select" id="registerRole" name="role" required>
                <option value="customer">Buyer — source from agricultural suppliers</option>
                <option value="vendor">Supplier — sell and manage inventory</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="registerName">Full name <span class="required" aria-hidden="true">*</span></label>
              <input class="form-control" id="registerName" name="name" type="text" autocomplete="name" required minlength="2" maxlength="100" placeholder="Ana Villanueva">
            </div>
            <div class="form-group">
              <label class="form-label" for="registerCompany">Company / business</label>
              <input class="form-control" id="registerCompany" name="companyName" type="text" maxlength="150" placeholder="Acme Retail Co.">
            </div>
            <div class="form-group">
              <label class="form-label" for="registerEmail">Work email <span class="required" aria-hidden="true">*</span></label>
              <input class="form-control" id="registerEmail" name="email" type="email" autocomplete="email" required placeholder="you@company.com">
            </div>
            <div class="row g-2">
              <div class="col-12 col-sm-6">
                <div class="form-group">
                  <label class="form-label" for="registerPassword">Password <span class="required" aria-hidden="true">*</span></label>
                  <input class="form-control" id="registerPassword" name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128" placeholder="At least 8 characters">
                </div>
              </div>
              <div class="col-12 col-sm-6">
                <div class="form-group">
                  <label class="form-label" for="registerConfirm">Confirm password <span class="required" aria-hidden="true">*</span></label>
                  <input class="form-control" id="registerConfirm" name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128" placeholder="Repeat password">
                </div>
              </div>
            </div>
            <div id="vendorFields" class="hide">
              <div class="divider"></div>
              <div class="form-group">
                <label class="form-label" for="registerVendorName">Vendor / store name</label>
                <input class="form-control" id="registerVendorName" name="vendorName" type="text" minlength="2" maxlength="150" placeholder="Green Valley Supply">
              </div>
              <div class="form-group">
                <label class="form-label" for="registerVendorLocation">Vendor location</label>
                <input class="form-control" id="registerVendorLocation" name="vendorLocation" type="text" minlength="2" maxlength="150" placeholder="Laguna, Philippines">
              </div>
            </div>
            <button class="btn btn-brand btn-submit" type="submit">Create account ${icon('arrow-right', 15)}</button>
          </form>
        `,
        footer: `
          <p class="auth-switch">Already have an account? <a href="#/login">Sign in</a></p>
        `,
      })}
    </div>
  `;

  const form = container.querySelector('#registerForm');
  const role = form.querySelector('#registerRole');
  const vendorFields = form.querySelector('#vendorFields');
  const vendorName = form.querySelector('#registerVendorName');
  const vendorLocation = form.querySelector('#registerVendorLocation');

  function syncVendorFields() {
    const isVendor = role.value === 'vendor';
    vendorFields.classList.toggle('hide', !isVendor);
    vendorName.required = isVendor;
    vendorLocation.required = isVendor;
  }
  role.addEventListener('change', syncVendorFields);
  syncVendorFields();

  form.addEventListener('input', clearError);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFieldErrors(form);
    clearError();

    if (!form.reportValidity()) return;
    if (form.password.value !== form.confirmPassword.value) {
      fieldError(form, 'confirmPassword', 'Passwords do not match.');
      showError('Passwords do not match.');
      return;
    }
    if (!/[A-Za-z]/.test(form.password.value) || !/[0-9]/.test(form.password.value)) {
      fieldError(form, 'password', 'Use at least one letter and one number.');
      showError('Password must contain at least one letter and one number.');
      return;
    }

    const submit = form.querySelector('[type="submit"]');
    setButtonLoading(submit, true, 'Creating account…');
    try {
      const payload = await api.auth.register({
        name: form.name.value.trim(),
        email: form.email.value.trim(),
        password: form.password.value,
        role: role.value,
        companyName: form.companyName.value.trim(),
        vendorName: role.value === 'vendor' ? vendorName.value.trim() : undefined,
        vendorLocation: role.value === 'vendor' ? vendorLocation.value.trim() : undefined,
      });
      ctx.applySession(payload);
      toast('Account created. Welcome to Viridian Exchange.', 'success');
      ctx.navigate(homeForRole(payload.user.role), { replace: true });
    } catch (error) {
      if (error.details?.field) fieldError(form, error.details.field, error.message);
      showError(error.message || 'Could not create your account.');
    } finally {
      setButtonLoading(submit, false);
    }
  });
}
