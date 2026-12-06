import { api } from '../api.js';
import {
  icon,
  e,
  toast,
  formatMoney,
  formatNumber,
  safeImageUrl,
  emptyState,
  confirmDialog,
  setButtonLoading,
} from '../ui.js';

function summaryPanel(cart) {
  const summary = cart.summary;
  const hasWarnings = cart.groups.some((group) => group.items.some((item) => item.warning));
  return `
    <aside class="cart-summary">
      <div class="panel">
        <div class="panel-header"><h2>Order summary</h2><span class="badge-soft">${formatNumber(summary.itemCount)} item${summary.itemCount === 1 ? '' : 's'}</span></div>
        <div class="panel-body">
          <div class="summary-line"><span>Subtotal</span><span>${formatMoney(summary.subtotalCents)}</span></div>
          <div class="summary-line"><span>Shipping</span><span>${summary.shippingCents ? formatMoney(summary.shippingCents) : 'Free'}</span></div>
          <div class="summary-line"><span>Vendors</span><span>${formatNumber(summary.vendorCount)}</span></div>
          <div class="summary-line total"><span>Total</span><span>${formatMoney(summary.totalCents)}</span></div>
          <div class="summary-note">
            ${icon('shield', 14)}
            <span>Checkout checks live stock across every supplier. If an item cannot be fulfilled, no order is created.</span>
          </div>
          ${hasWarnings ? '<div class="auth-error show mb-2">Some items need attention before checkout.</div>' : ''}
          <a class="btn btn-brand w-100 btn-lg ${hasWarnings ? 'disabled' : ''}" href="${hasWarnings ? '#/cart' : '#/checkout'}" ${hasWarnings ? 'aria-disabled="true" tabindex="-1"' : ''}>Proceed to checkout ${icon('arrow-right', 15)}</a>
          <a class="btn btn-outline-brand w-100 mt-2" href="#/shop">Continue shopping</a>
        </div>
      </div>
    </aside>
  `;
}

function cartGroupHtml(group) {
  return `
    <section class="cart-group">
      <div class="cart-group-head">
        <div class="vendor-name">${icon('store', 14)} <a href="#/vendors/${encodeURIComponent(group.vendor.slug)}" class="text-reset">${e(group.vendor.name)}</a></div>
        <div class="ship-note">${group.shippingCents ? `Shipping ${formatMoney(group.shippingCents)}` : 'Free shipping'} · ${e(group.vendor.location || 'Philippines')}</div>
      </div>
      ${group.items.map((item) => `
        <div class="cart-item" data-item-id="${Number(item.id)}">
          <div class="cart-thumb"><a href="#/product/${Number(item.productId)}"><img src="${e(safeImageUrl(item.imageUrl))}" alt="${e(item.name)}"></a></div>
          <div class="cart-item-info">
            <h3><a href="#/product/${Number(item.productId)}">${e(item.name)}</a></h3>
            <div class="sku">${e(item.sku)} · ${formatMoney(item.unitPriceCents)} / ${e(item.unit)}</div>
            ${item.warning ? `<div class="warning">${icon('alert-triangle', 11)} ${e(item.warning)}</div>` : ''}
          </div>
          <div class="qty-control" aria-label="Quantity for ${e(item.name)}">
            <button type="button" data-cart-action="dec" data-item-id="${Number(item.id)}" data-quantity="${Number(item.quantity)}" data-min="${Number(item.minOrderQty)}" ${item.quantity <= item.minOrderQty ? 'disabled' : ''} aria-label="Decrease quantity">${icon('minus', 13)}</button>
            <input type="number" value="${Number(item.quantity)}" min="${Number(item.minOrderQty)}" max="${Math.max(Number(item.minOrderQty), Number(item.stock))}" data-cart-input="${Number(item.id)}" aria-label="Quantity">
            <button type="button" data-cart-action="inc" data-item-id="${Number(item.id)}" data-quantity="${Number(item.quantity)}" data-max="${Number(item.stock)}" ${item.quantity >= item.stock ? 'disabled' : ''} aria-label="Increase quantity">${icon('plus', 13)}</button>
          </div>
          <div class="cart-item-total">${formatMoney(item.lineTotalCents)}</div>
          <div class="cart-item-actions">
            <button type="button" data-cart-remove="${Number(item.id)}" aria-label="Remove ${e(item.name)}">${icon('trash', 11)} Remove</button>
          </div>
        </div>
      `).join('')}
      <div class="cart-group-foot">
        <span>Supplier subtotal</span>
        <strong>${formatMoney(group.subtotalCents)}</strong>
      </div>
    </section>
  `;
}

export async function render(container, ctx) {
  container.innerHTML = '<div class="d-flex justify-content-center py-5"><div class="spinner-border" style="color:var(--leaf)" role="status"></div></div>';

  async function loadCart() {
    try {
      const data = await api.cart.get();
      const cart = data.cart;
      ctx.state.cartCount = cart.summary.itemCount;
      ctx.refreshBadges?.();

      if (!cart.groups.length) {
        container.innerHTML = `
          <div class="page-heading">
            <div><span class="eyebrow">Buyer workspace</span><h1>Shopping cart</h1><p>Your multi-vendor cart is ready when you are.</p></div>
          </div>
          <div class="panel">${emptyState({
            iconName: 'cart',
            title: 'Your cart is empty',
            message: 'Browse the marketplace and add products from one or more suppliers.',
            action: '<a class="btn btn-brand" href="#/shop">Browse marketplace</a>',
          })}</div>
        `;
        return;
      }

      container.innerHTML = `
        <div class="page-heading">
          <div><span class="eyebrow">Buyer workspace</span><h1>Shopping cart</h1><p>${formatNumber(cart.summary.itemCount)} item${cart.summary.itemCount === 1 ? '' : 's'} from ${formatNumber(cart.summary.vendorCount)} vendor${cart.summary.vendorCount === 1 ? '' : 's'}.</p></div>
          <div class="page-heading-actions">
            <button class="btn btn-outline-brand" type="button" id="clearCartBtn">${icon('trash', 14)} Clear cart</button>
            <a class="btn btn-brand" href="#/shop">${icon('store', 14)} Continue shopping</a>
          </div>
        </div>
        <div class="cart-layout">
          <div>${cart.groups.map(cartGroupHtml).join('')}</div>
          ${summaryPanel(cart)}
        </div>
      `;

      container.querySelector('#clearCartBtn')?.addEventListener('click', async () => {
        const confirmed = await confirmDialog({
          title: 'Clear your cart?',
          message: 'This removes every item from your cart. You can add them again from the marketplace.',
          confirmLabel: 'Clear cart',
          danger: true,
        });
        if (!confirmed) return;
        try {
          const response = await api.cart.clear();
          ctx.state.cartCount = response.cart.summary.itemCount;
          ctx.refreshBadges?.();
          toast('Cart cleared.', 'info');
          await loadCart();
        } catch (error) {
          toast(error.message, 'error');
        }
      });

      container.querySelectorAll('[data-cart-action]').forEach((button) => {
        button.addEventListener('click', async () => {
          const itemId = Number(button.dataset.itemId);
          const current = Number(button.dataset.quantity);
          const next = button.dataset.cartAction === 'inc' ? current + 1 : current - 1;
          const min = Number(button.dataset.min || 1);
          const max = Number(button.dataset.max || Number.MAX_SAFE_INTEGER);
          if (next < min || next > max) return;
          await updateQuantity(itemId, next, button);
        });
      });

      container.querySelectorAll('[data-cart-input]').forEach((input) => {
        input.addEventListener('change', async () => {
          const itemId = Number(input.dataset.cartInput);
          const min = Number(input.min || 1);
          const max = Number(input.max || Number.MAX_SAFE_INTEGER);
          const next = Math.min(max, Math.max(min, Number(input.value) || min));
          input.value = String(next);
          await updateQuantity(itemId, next, input);
        });
      });

      container.querySelectorAll('[data-cart-remove]').forEach((button) => {
        button.addEventListener('click', async () => {
          const itemId = Number(button.dataset.cartRemove);
          button.disabled = true;
          try {
            const response = await api.cart.removeItem(itemId);
            ctx.state.cartCount = response.cart.summary.itemCount;
            ctx.refreshBadges?.();
            toast('Item removed from cart.', 'info');
            await loadCart();
          } catch (error) {
            toast(error.message, 'error');
            button.disabled = false;
          }
        });
      });
    } catch (error) {
      container.innerHTML = emptyState({
        iconName: 'alert-triangle',
        title: 'Could not load your cart',
        message: error.message || 'Please try again.',
        action: '<button class="btn btn-brand" type="button" data-retry>Retry</button>',
      });
      container.querySelector('[data-retry]')?.addEventListener('click', loadCart);
    }
  }

  async function updateQuantity(itemId, quantity, trigger) {
    if (trigger) trigger.disabled = true;
    try {
      const response = await api.cart.updateItem(itemId, quantity);
      ctx.state.cartCount = response.cart.summary.itemCount;
      ctx.refreshBadges?.();
      await loadCart();
    } catch (error) {
      toast(error.message, 'error');
      if (trigger) trigger.disabled = false;
    }
  }

  await loadCart();
}
