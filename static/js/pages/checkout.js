import { api } from '../api.js';
import {
  icon,
  e,
  toast,
  formatMoney,
  formatNumber,
  safeImageUrl,
  emptyState,
  setButtonLoading,
  applyApiError,
} from '../ui.js';

function summaryHtml(cart) {
  return `
    <aside class="cart-summary">
      <div class="panel">
        <div class="panel-header"><h2>Review order</h2><span class="badge-soft">${formatNumber(cart.summary.itemCount)} item${cart.summary.itemCount === 1 ? '' : 's'}</span></div>
        <div class="panel-body">
          <div class="mb-3">
            ${cart.groups.flatMap((group) => group.items.map((item) => `
              <div class="checkout-summary-item">
                <img src="${e(safeImageUrl(item.imageUrl))}" alt="">
                <span class="name">${e(item.name)}</span>
                <span class="qty">×${formatNumber(item.quantity)}</span>
                <strong>${formatMoney(item.lineTotalCents)}</strong>
              </div>
            `)).join('')}
          </div>
          <div class="summary-line"><span>Subtotal</span><span>${formatMoney(cart.summary.subtotalCents)}</span></div>
          <div class="summary-line"><span>Shipping</span><span>${cart.summary.shippingCents ? formatMoney(cart.summary.shippingCents) : 'Free'}</span></div>
          <div class="summary-line"><span>Vendors</span><span>${formatNumber(cart.summary.vendorCount)}</span></div>
          <div class="summary-line total"><span>Total</span><span>${formatMoney(cart.summary.totalCents)}</span></div>
          <div class="summary-note">
            ${icon('shield', 14)}
            <span>Your order is split by supplier. Stock is confirmed for every line before the order is placed.</span>
          </div>
          <a class="btn btn-outline-brand w-100" href="#/cart">${icon('chevron-left', 14)} Back to cart</a>
        </div>
      </div>
    </aside>
  `;
}

export async function render(container, ctx) {
  container.innerHTML = '<div class="d-flex justify-content-center py-5"><div class="spinner-border" style="color:var(--leaf)" role="status"></div></div>';
  let cart;
  try {
    const data = await api.cart.get();
    cart = data.cart;
  } catch (error) {
    container.innerHTML = emptyState({
      iconName: 'alert-triangle',
      title: 'Could not load checkout',
      message: error.message,
      action: '<a class="btn btn-brand" href="#/cart">Back to cart</a>',
    });
    return;
  }

  if (!cart.groups.length) {
    container.innerHTML = emptyState({
      iconName: 'cart',
      title: 'Your cart is empty',
      message: 'Add products before starting checkout.',
      action: '<a class="btn btn-brand" href="#/shop">Browse marketplace</a>',
    });
    return;
  }

  const hasWarnings = cart.groups.some((group) => group.items.some((item) => item.warning));
  if (hasWarnings) {
    container.innerHTML = emptyState({
      iconName: 'alert-triangle',
      title: 'Your cart needs attention',
      message: 'One or more items are unavailable or exceed current stock. Update your cart before checkout.',
      action: '<a class="btn btn-brand" href="#/cart">Review cart</a>',
    });
    return;
  }

  const user = ctx.state.user || {};
  container.innerHTML = `
    <div class="page-heading">
      <div><span class="eyebrow">Secure checkout</span><h1>Complete your order</h1><p>Shipping and payment details apply to every vendor order in this checkout.</p></div>
      <div class="page-heading-actions"><span class="badge-soft">${icon('lock', 12)} Secure checkout</span></div>
    </div>
    <div class="checkout-layout">
      <form id="checkoutForm" class="panel panel-body" novalidate>
        <div class="checkout-section">
          <div class="checkout-section-head"><span class="step-num">1</span><h2>Shipping details</h2></div>
          <div class="row g-3">
            <div class="col-12 col-md-6">
              <label class="form-label" for="shippingName">Recipient name <span class="required" aria-hidden="true">*</span></label>
              <input class="form-control" id="shippingName" name="shippingName" type="text" required minlength="2" maxlength="120" value="${e(user.name || '')}" autocomplete="name">
            </div>
            <div class="col-12 col-md-6">
              <label class="form-label" for="shippingPhone">Phone number <span class="required" aria-hidden="true">*</span></label>
              <input class="form-control" id="shippingPhone" name="shippingPhone" type="tel" required minlength="7" maxlength="40" pattern="[0-9+()\\s-]{7,40}" value="${e(user.phone || '')}" autocomplete="tel" placeholder="0917 000 0000">
            </div>
            <div class="col-12">
              <label class="form-label" for="shippingAddress">Street address <span class="required" aria-hidden="true">*</span></label>
              <input class="form-control" id="shippingAddress" name="shippingAddress" type="text" required minlength="5" maxlength="250" autocomplete="street-address" placeholder="Building, street, barangay">
            </div>
            <div class="col-12 col-md-4">
              <label class="form-label" for="shippingCity">City / municipality <span class="required" aria-hidden="true">*</span></label>
              <input class="form-control" id="shippingCity" name="shippingCity" type="text" required minlength="2" maxlength="100" autocomplete="address-level2">
            </div>
            <div class="col-12 col-md-4">
              <label class="form-label" for="shippingProvince">Province <span class="required" aria-hidden="true">*</span></label>
              <input class="form-control" id="shippingProvince" name="shippingProvince" type="text" required minlength="2" maxlength="100" autocomplete="address-level1">
            </div>
            <div class="col-12 col-md-4">
              <label class="form-label" for="shippingPostalCode">Postal code <span class="required" aria-hidden="true">*</span></label>
              <input class="form-control" id="shippingPostalCode" name="shippingPostalCode" type="text" required minlength="3" maxlength="12" pattern="[A-Za-z0-9\\s-]{3,12}" autocomplete="postal-code">
            </div>
          </div>
        </div>

        <div class="divider"></div>

        <div class="checkout-section">
          <div class="checkout-section-head"><span class="step-num">2</span><h2>Payment method</h2></div>
          <label class="payment-option selected">
            <input type="radio" name="paymentMethod" value="bank_transfer" checked>
            <span><strong>Bank transfer</strong><span>Pay by bank transfer after placing your order.</span></span>
          </label>
          <label class="payment-option">
            <input type="radio" name="paymentMethod" value="cash_on_delivery">
            <span><strong>Cash on delivery</strong><span>Pay the courier when your order arrives.</span></span>
          </label>
        </div>

        <div class="divider"></div>

        <div class="checkout-section">
          <div class="checkout-section-head"><span class="step-num">3</span><h2>Order notes</h2></div>
          <label class="form-label" for="notes">Delivery instructions or purchase order reference (optional)</label>
          <textarea class="form-control" id="notes" name="notes" maxlength="1000" placeholder="Gate code, delivery window, PO number…"></textarea>
        </div>

        <div class="auth-error" id="checkoutError" role="alert"></div>
        <button class="btn btn-brand btn-lg w-100" type="submit">${icon('lock', 16)} Place secure order</button>
        <p class="form-text text-center mt-2 mb-0">Stock is confirmed for every item before your order is placed. Supplier orders are grouped from this single checkout.</p>
      </form>
      ${summaryHtml(cart)}
    </div>
  `;

  const form = container.querySelector('#checkoutForm');
  const errorBox = container.querySelector('#checkoutError');
  const paymentOptions = form.querySelectorAll('.payment-option');
  paymentOptions.forEach((option) => {
    option.querySelector('input')?.addEventListener('change', () => {
      paymentOptions.forEach((item) => item.classList.toggle('selected', item.querySelector('input')?.checked));
    });
  });

  form.addEventListener('input', () => {
    errorBox.textContent = '';
    errorBox.classList.remove('show');
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const submit = form.querySelector('[type="submit"]');
    setButtonLoading(submit, true, 'Placing order…');
    try {
      const payload = {
        shippingName: form.elements.namedItem('shippingName').value.trim(),
        shippingPhone: form.elements.namedItem('shippingPhone').value.trim(),
        shippingAddress: form.elements.namedItem('shippingAddress').value.trim(),
        shippingCity: form.elements.namedItem('shippingCity').value.trim(),
        shippingProvince: form.elements.namedItem('shippingProvince').value.trim(),
        shippingPostalCode: form.elements.namedItem('shippingPostalCode').value.trim(),
        paymentMethod: form.elements.namedItem('paymentMethod').value,
        notes: form.elements.namedItem('notes').value.trim(),
      };
      const response = await api.orders.create(payload);
      ctx.state.cartCount = 0;
      ctx.refreshBadges?.();
      const total = response.orders.reduce((sum, order) => sum + order.totalCents, 0);
      container.innerHTML = `
        <div class="panel success-panel">
          <div class="success-mark">${icon('check-circle', 32)}</div>
          <h1 class="h3 mb-2">Order placed successfully</h1>
          <p class="text-muted-soft mb-4">${e(response.message)} Your stock is reserved and each vendor has been notified.</p>
          <div class="d-flex justify-content-center flex-wrap gap-2 mb-4">
            ${response.orders.map((order) => `<a class="filter-chip" href="#/orders">#${Number(order.id)} · ${e(order.vendorName)} · ${formatMoney(order.totalCents)}</a>`).join('')}
          </div>
          <div class="fs-13 text-muted-soft mb-4">Combined total <strong class="text-ink">${formatMoney(total)}</strong></div>
          <div class="d-flex justify-content-center flex-wrap gap-2">
            <a class="btn btn-brand" href="#/orders">${icon('orders', 15)} View my orders</a>
            <a class="btn btn-outline-brand" href="#/shop">Continue shopping</a>
          </div>
        </div>
      `;
      toast('Order placed. Stock confirmed.', 'success');
    } catch (error) {
      errorBox.textContent = error.message || 'Could not place the order.';
      errorBox.classList.add('show');
      applyApiError(form, error);
    } finally {
      setButtonLoading(submit, false);
    }
  });
}
