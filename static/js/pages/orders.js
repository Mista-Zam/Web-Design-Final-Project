import { api } from '../api.js';
import {
  icon,
  e,
  toast,
  formatMoney,
  formatNumber,
  formatDate,
  formatDateTime,
  safeImageUrl,
  statusBadge,
  paymentLabel,
  orderCardHtml,
  statusTabsHtml,
  emptyState,
  confirmDialog,
  showModal,
} from '../ui.js';

const STATUSES = [
  { value: 'all', label: 'All orders' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

async function openOrderDetail(orderId) {
  try {
    const data = await api.orders.get(orderId);
    const order = data.order;
    const body = `
      <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3">
        <div>
          <div class="fs-12 text-muted-soft">${e(order.orderNumber)} · ${formatDateTime(order.createdAt)}</div>
          <strong>${e(order.vendorName)}</strong>
        </div>
        ${statusBadge(order.status)}
      </div>
      <div class="row g-3 mb-3">
        <div class="col-12 col-md-6">
          <div class="detail-fact h-100">
            <span>Ship to</span>
            <strong>${e(order.shippingName)}</strong>
            <div class="fs-12 text-muted-soft">${e(order.shippingAddress)}</div>
            <div class="fs-12 text-muted-soft">${e(order.shippingPhone)}</div>
          </div>
        </div>
        <div class="col-12 col-md-6">
          <div class="detail-fact h-100">
            <span>Payment</span>
            <strong>${e(paymentLabel(order.paymentMethod))}</strong>
            <div class="fs-12 text-muted-soft">${formatNumber(order.items.length)} line item${order.items.length === 1 ? '' : 's'}</div>
            ${order.notes ? `<div class="fs-12 text-muted-soft mt-1">${e(order.notes)}</div>` : ''}
          </div>
        </div>
      </div>
      <div class="table-responsive scroll-x mb-3">
        <table class="table-clean">
          <thead><tr><th>Product</th><th>Unit price</th><th>Qty</th><th class="text-end">Line total</th></tr></thead>
          <tbody>
            ${order.items.map((item) => `
              <tr>
                <td><div class="table-product"><img src="${e(safeImageUrl(item.imageUrl))}" alt=""><div><strong>${e(item.productName)}</strong><span>${e(item.sku)}</span></div></div></td>
                <td>${formatMoney(item.unitPriceCents)}</td>
                <td>${formatNumber(item.quantity)} ${e(item.unit)}</td>
                <td class="text-end">${formatMoney(item.lineTotalCents)}</td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr><td colspan="3" class="text-end">Subtotal</td><td class="text-end">${formatMoney(order.subtotalCents)}</td></tr>
            <tr><td colspan="3" class="text-end">Shipping</td><td class="text-end">${formatMoney(order.shippingCents)}</td></tr>
            <tr><td colspan="3" class="text-end"><strong>Total</strong></td><td class="text-end"><strong>${formatMoney(order.totalCents)}</strong></td></tr>
          </tfoot>
        </table>
      </div>
      <h3 class="h6 mb-3">Order timeline</h3>
      <div class="timeline">
        ${data.events.map((event) => `
          <div class="timeline-item">
            <strong>${e(event.status)}</strong>
            <span>${formatDateTime(event.createdAt)}${event.actorName ? ` · ${e(event.actorName)}` : ''}</span>
            ${event.note ? `<div class="fs-12 text-muted-soft">${e(event.note)}</div>` : ''}
          </div>
        `).join('')}
      </div>
    `;
    showModal({ title: `Order #${order.id}`, body, size: 'lg' });
  } catch (error) {
    toast(error.message, 'error');
  }
}

export async function render(container, ctx) {
  let activeStatus = ctx.route.query.status || 'all';
  if (!STATUSES.some((status) => status.value === activeStatus)) activeStatus = 'all';

  container.innerHTML = `
    <div class="page-heading">
      <div><span class="eyebrow">Buyer workspace</span><h1>My orders</h1><p>Track every vendor order, review the timeline, or cancel while an order is still pending.</p></div>
      <div class="page-heading-actions"><a class="btn btn-brand" href="#/shop">${icon('store', 14)} Continue shopping</a></div>
    </div>
    <div id="orderTabs">${statusTabsHtml(STATUSES, activeStatus)}</div>
    <div id="orderList"><div class="panel panel-body"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line" style="width:70%"></div></div></div>
  `;

  const tabs = container.querySelector('#orderTabs');
  const list = container.querySelector('#orderList');

  function setActiveTab(status) {
    tabs.querySelectorAll('[data-status]').forEach((button) => {
      const active = button.dataset.status === status;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
  }

  async function loadOrders() {
    list.innerHTML = '<div class="panel panel-body"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line" style="width:70%"></div></div>';
    try {
      const params = activeStatus === 'all' ? {} : { status: activeStatus };
      const data = await api.orders.list(params);
      if (!data.orders.length) {
        list.innerHTML = `<div class="panel">${emptyState({
          iconName: 'orders',
          title: activeStatus === 'all' ? 'No orders yet' : `No ${activeStatus} orders`,
          message: activeStatus === 'all'
            ? 'Your first checkout will appear here with a live status timeline.'
            : 'Try another status tab or view all orders.',
          action: activeStatus === 'all' ? '<a class="btn btn-brand" href="#/shop">Browse marketplace</a>' : '<button class="btn btn-outline-brand" type="button" data-show-all>View all orders</button>',
        })}</div>`;
        list.querySelector('[data-show-all]')?.addEventListener('click', () => {
          activeStatus = 'all';
          setActiveTab(activeStatus);
          loadOrders();
        });
        return;
      }

      list.innerHTML = data.orders.map((order) => orderCardHtml(order, {
        perspective: 'customer',
        actions: `
          <button class="btn btn-sm btn-outline-brand" type="button" data-order-view="${Number(order.id)}">${icon('eye', 12)} Details</button>
          ${order.status === 'pending' ? `<button class="btn btn-sm btn-danger-soft" type="button" data-order-cancel="${Number(order.id)}">${icon('x-circle', 12)} Cancel</button>` : ''}
        `,
      })).join('');

      list.querySelectorAll('[data-order-view]').forEach((button) => {
        button.addEventListener('click', () => openOrderDetail(Number(button.dataset.orderView)));
      });

      list.querySelectorAll('[data-order-cancel]').forEach((button) => {
        button.addEventListener('click', async () => {
          const orderId = Number(button.dataset.orderCancel);
          const confirmed = await confirmDialog({
            title: `Cancel order #${orderId}?`,
            message: 'The reserved stock will be returned to the vendor immediately. This cannot be undone.',
            confirmLabel: 'Cancel order',
            danger: true,
          });
          if (!confirmed) return;
          button.disabled = true;
          try {
            await api.orders.cancel(orderId);
            toast('Order cancelled and stock restored.', 'info');
            await loadOrders();
          } catch (error) {
            toast(error.message, 'error');
            button.disabled = false;
          }
        });
      });
    } catch (error) {
      list.innerHTML = `<div class="panel">${emptyState({
        iconName: 'alert-triangle',
        title: 'Could not load orders',
        message: error.message,
        action: '<button class="btn btn-brand" type="button" data-retry>Try again</button>',
      })}</div>`;
      list.querySelector('[data-retry]')?.addEventListener('click', loadOrders);
    }
  }

  tabs.querySelectorAll('[data-status]').forEach((button) => {
    button.addEventListener('click', () => {
      activeStatus = button.dataset.status;
      setActiveTab(activeStatus);
      loadOrders();
    });
  });

  await loadOrders();
}
