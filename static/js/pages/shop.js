import { api } from '../api.js';
import {
  icon,
  e,
  toast,
  formatMoney,
  formatNumber,
  formatDate,
  safeImageUrl,
  stars,
  statusBadge,
  productCardHtml,
  vendorCardHtml,
  emptyState,
  skeletonProductCards,
  debounce,
  setButtonLoading,
  applyApiError,
  avatarHtml,
  fieldError,
  clearFieldErrors,
} from '../ui.js';

function pageHeading(eyebrow, title, subtitle, actions = '') {
  return `
    <div class="page-heading">
      <div>
        <span class="eyebrow">${e(eyebrow)}</span>
        <h1>${e(title)}</h1>
        <p>${e(subtitle)}</p>
      </div>
      ${actions ? `<div class="page-heading-actions">${actions}</div>` : ''}
    </div>
  `;
}

function shopHero() {
  return `
    <section class="shop-hero">
      <div class="shop-hero-content">
        <span class="eyebrow">Agricultural marketplace</span>
        <h1>Better sourcing. <em>Stronger businesses.</em></h1>
        <p>Compare live catalogues from independent agricultural suppliers, filter by category, price and availability, then check out across suppliers in one order.</p>
        <div class="shop-hero-actions">
          <button class="btn btn-gold btn-icon" type="button" id="exploreProductsBtn">${icon('store', 15)} Explore products</button>
          <a class="btn btn-outline-brand btn-icon" href="#/vendors">${icon('building', 15)} Browse suppliers</a>
        </div>
      </div>
      <div class="shop-hero-side" aria-label="Marketplace statistics">
        <div class="hero-metric"><span>Products listed</span><strong id="heroProducts">—</strong></div>
        <div class="hero-metric"><span>Active suppliers</span><strong id="heroVendors">—</strong></div>
        <div class="hero-metric"><span>Categories</span><strong id="heroCategories">—</strong></div>
      </div>
    </section>
  `;
}

function ratingFilterHtml(value, checked) {
  return `
    <label class="filter-option">
      <input type="radio" name="ratingFilter" value="${e(value)}" ${checked ? 'checked' : ''}>
      ${value === '' ? 'Any rating' : `${e(value)}★ & up`}
    </label>
  `;
}

function buildFilterPanel(facets, query) {
  const categories = facets?.categories || [];
  const vendors = facets?.vendors || [];
  const priceRange = facets?.priceRange || { minCents: 0, maxCents: 0 };
  return `
    <aside class="panel filter-panel" id="filterPanel" aria-label="Catalog filters">
      <div class="filter-head">
        <strong class="filter-head-title">${icon('filter', 15)} Filters</strong>
        <button class="btn btn-sm btn-outline-brand" type="button" id="clearFilters">Reset all</button>
      </div>
      <div class="filter-group">
        <div class="filter-title">Search</div>
        <input class="form-control" type="search" id="catalogSearch" value="${e(query.q)}" placeholder="Product, SKU, vendor…" aria-label="Search products">
      </div>
      <div class="filter-group">
        <div class="filter-title">Category</div>
        ${categories.map((category) => `
          <label class="filter-option">
            <input type="checkbox" data-filter="category" value="${e(category.slug)}" ${query.category.includes(category.slug) ? 'checked' : ''}>
            <span>${e(category.name)}</span>
            <span class="count">${formatNumber(category.count)}</span>
          </label>
        `).join('') || '<div class="fs-12 text-muted-soft">No categories yet.</div>'}
      </div>
      <div class="filter-group">
        <div class="filter-title">Vendor</div>
        ${vendors.map((vendor) => `
          <label class="filter-option">
            <input type="checkbox" data-filter="vendor" value="${e(vendor.slug)}" ${query.vendor.includes(vendor.slug) ? 'checked' : ''}>
            <span class="text-truncate">${e(vendor.name)}</span>
            <span class="count">${formatNumber(vendor.count)}</span>
          </label>
        `).join('') || '<div class="fs-12 text-muted-soft">No vendors yet.</div>'}
      </div>
      <div class="filter-group">
        <div class="filter-title">Price range</div>
        <div class="filter-price">
          <input class="form-control" type="number" min="0" step="1" id="minPrice" value="${e(query.minPrice)}" placeholder="Min ₱" aria-label="Minimum price">
          <input class="form-control" type="number" min="0" step="1" id="maxPrice" value="${e(query.maxPrice)}" placeholder="Max ₱" aria-label="Maximum price">
        </div>
        <div class="form-text mt-1">Catalog range ${formatMoney(priceRange.minCents)} – ${formatMoney(priceRange.maxCents)}</div>
      </div>
      <div class="filter-group">
        <div class="filter-title">Rating</div>
        ${['', '4', '3', '2', '1'].map((value) => ratingFilterHtml(value, String(query.minRating) === value)).join('')}
      </div>
      <div class="filter-group">
        <label class="filter-option">
          <input type="checkbox" id="inStockOnly" ${query.inStock ? 'checked' : ''}>
          <span>In stock only</span>
        </label>
      </div>
    </aside>
  `;
}

function paginationHtml(pagination) {
  const { page, pages, total, limit } = pagination;
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);
  const pageNumbers = [];
  const first = Math.max(1, page - 2);
  const last = Math.min(pages, page + 2);
  for (let i = first; i <= last; i += 1) pageNumbers.push(i);
  if (first > 1) pageNumbers.unshift(1);
  if (last < pages) pageNumbers.push(pages);

  return `
    <div class="pagination-row">
      <div class="page-info">Showing ${formatNumber(start)}–${formatNumber(end)} of ${formatNumber(total)} products</div>
      <div class="page-buttons">
        <button class="page-btn" type="button" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="Previous page">${icon('chevron-left', 13)}</button>
        ${[...new Set(pageNumbers)].map((number) => `
          <button class="page-btn ${number === page ? 'active' : ''}" type="button" data-page="${number}" ${number === page ? 'aria-current="page"' : ''}>${number}</button>
        `).join('')}
        <button class="page-btn" type="button" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="Next page">${icon('chevron-right', 13)}</button>
      </div>
    </div>
  `;
}

function readCardQuantity(button) {
  const input = button.closest('.product-actions')?.querySelector('[data-card-qty-input]');
  if (!input) return Math.max(1, Number(button.dataset.minQty || 1));
  const min = Math.max(1, Number(input.min || 1));
  const max = Math.max(min, Number(input.max || min));
  const next = Math.min(max, Math.max(min, Number(input.value) || min));
  input.value = String(next);
  return next;
}

function bindQuickAdd(root, ctx) {
  root.querySelectorAll('[data-card-qty]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = button.closest('.qty-control')?.querySelector('[data-card-qty-input]');
      if (!input) return;
      const min = Math.max(1, Number(input.min || 1));
      const max = Math.max(min, Number(input.max || min));
      const next = Math.min(max, Math.max(min, (Number(input.value) || min) + Number(button.dataset.cardQty)));
      input.value = String(next);
    });
  });

  root.querySelectorAll('[data-quick-add]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!ctx.state.user) {
        ctx.navigate(`/login?next=${encodeURIComponent('/shop')}`);
        return;
      }
      if (ctx.state.user.role !== 'customer') {
        toast('Use a buyer account to add products to a cart.', 'info');
        return;
      }
      const quantity = readCardQuantity(button);
      setButtonLoading(button, true, 'Adding…');
      try {
        const data = await api.cart.addItem(Number(button.dataset.quickAdd), quantity);
        ctx.state.cartCount = data.cart.summary.itemCount;
        ctx.refreshBadges?.();
        toast(`${quantity} × item added to your cart.`, 'success');
      } catch (error) {
        toast(error.message, 'error');
      } finally {
        setButtonLoading(button, false);
      }
    });
  });
}

function chipsForQuery(query, facets) {
  const chips = [];
  if (query.q) chips.push({ kind: 'q', value: '', label: `Search: “${query.q}”` });
  for (const slug of query.category) {
    const match = facets?.categories?.find((item) => item.slug === slug);
    chips.push({ kind: 'category', value: slug, label: match?.name || slug });
  }
  for (const slug of query.vendor) {
    const match = facets?.vendors?.find((item) => item.slug === slug);
    chips.push({ kind: 'vendor', value: slug, label: match?.name || slug });
  }
  if (query.minPrice || query.maxPrice) {
    const min = query.minPrice ? formatMoney(Number(query.minPrice) * 100) : null;
    const max = query.maxPrice ? formatMoney(Number(query.maxPrice) * 100) : null;
    chips.push({
      kind: 'price',
      value: '',
      label: min && max ? `${min} – ${max}` : min ? `From ${min}` : `Up to ${max}`,
    });
  }
  if (query.minRating) chips.push({ kind: 'rating', value: query.minRating, label: `${query.minRating}★ & up` });
  if (query.inStock) chips.push({ kind: 'stock', value: '', label: 'In stock only' });
  return chips;
}

function chipsHtml(chips) {
  return chips.map((chip) => `
    <button class="filter-chip" type="button" data-chip="${e(chip.kind)}" data-value="${e(chip.value)}" aria-label="Remove filter ${e(chip.label)}">
      ${e(chip.label)} <span class="chip-x" aria-hidden="true">×</span>
    </button>
  `).join('');
}

export async function renderCatalog(container, ctx) {
  const initial = ctx.route.query;
  const query = {
    q: initial.q || '',
    category: initial.category ? String(initial.category).split(',').filter(Boolean) : [],
    vendor: initial.vendor ? String(initial.vendor).split(',').filter(Boolean) : [],
    minPrice: initial.minPrice || '',
    maxPrice: initial.maxPrice || '',
    minRating: initial.minRating || '',
    inStock: initial.inStock === 'true',
    sort: initial.sort || 'featured',
    page: Number(initial.page) > 0 ? Number(initial.page) : 1,
  };

  container.innerHTML = `
    ${shopHero()}
    <div class="row g-3 align-items-start">
      <div class="col-12 col-lg-3" id="filterColumn">
        <div class="panel filter-panel"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line" style="width:70%"></div></div>
      </div>
      <div class="col-12 col-lg-9">
        <div class="mobile-filter-bar">
          <span class="results-count">Refine your results</span>
          <button class="btn btn-outline-brand btn-sm btn-icon" type="button" id="openFilters" aria-controls="filterOffcanvas">${icon('filter', 14)} Filters</button>
        </div>
        <div class="filter-chips" id="filterChips" hidden></div>
        <div class="results-bar">
          <div class="results-count" id="resultsCount" aria-live="polite">Loading catalog…</div>
          <select class="form-select sort-select" id="sortSelect" aria-label="Sort products">
            <option value="featured">Featured</option>
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
            <option value="rating">Top rated</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
        <div class="row g-3 product-grid" id="productGrid">${skeletonProductCards(6)}</div>
        <div id="paginationRoot"></div>
      </div>
    </div>
    <div class="offcanvas offcanvas-end filter-offcanvas" tabindex="-1" id="filterOffcanvas" aria-labelledby="filterOffcanvasTitle">
      <div class="offcanvas-header">
        <h2 class="offcanvas-title" id="filterOffcanvasTitle">Filters</h2>
        <button type="button" class="btn-close" data-bs-dismiss="offcanvas" aria-label="Close filters"></button>
      </div>
      <div class="offcanvas-body" id="filterOffcanvasBody"></div>
    </div>
  `;

  const filterColumn = container.querySelector('#filterColumn');
  const filterOffcanvas = container.querySelector('#filterOffcanvas');
  const offcanvasBody = container.querySelector('#filterOffcanvasBody');
  const grid = container.querySelector('#productGrid');
  const count = container.querySelector('#resultsCount');
  const chipsRoot = container.querySelector('#filterChips');
  const paginationRoot = container.querySelector('#paginationRoot');
  const sortSelect = container.querySelector('#sortSelect');
  sortSelect.value = query.sort;
  let requestId = 0;
  let lastFacets = null;

  function params() {
    return {
      q: query.q,
      category: query.category,
      vendor: query.vendor,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      minRating: query.minRating,
      inStock: query.inStock ? 'true' : '',
      sort: query.sort,
      page: query.page,
      limit: 12,
    };
  }

  function syncFilterPanel() {
    const html = buildFilterPanel(lastFacets, query);
    if (filterOffcanvas.classList.contains('show')) {
      offcanvasBody.innerHTML = html;
    } else {
      filterColumn.innerHTML = html;
    }
    bindFilters();
  }

  function bindFilters() {
    const panel = container.querySelector('#filterPanel');
    if (!panel) return;

    panel.querySelector('#clearFilters')?.addEventListener('click', () => {
      query.q = '';
      query.category = [];
      query.vendor = [];
      query.minPrice = '';
      query.maxPrice = '';
      query.minRating = '';
      query.inStock = false;
      query.page = 1;
      syncFilterPanel();
      loadProducts();
    });

    panel.querySelector('#catalogSearch')?.addEventListener('input', debounce((event) => {
      query.q = event.target.value.trim();
      query.page = 1;
      loadProducts();
    }, 320));

    panel.querySelectorAll('[data-filter]').forEach((input) => {
      input.addEventListener('change', () => {
        const list = input.dataset.filter === 'category' ? query.category : query.vendor;
        const value = input.value;
        const index = list.indexOf(value);
        if (input.checked && index === -1) list.push(value);
        if (!input.checked && index !== -1) list.splice(index, 1);
        query.page = 1;
        loadProducts();
      });
    });

    const minPrice = panel.querySelector('#minPrice');
    const maxPrice = panel.querySelector('#maxPrice');
    const updatePrice = debounce(() => {
      query.minPrice = minPrice.value;
      query.maxPrice = maxPrice.value;
      query.page = 1;
      loadProducts();
    }, 420);
    minPrice?.addEventListener('input', updatePrice);
    maxPrice?.addEventListener('input', updatePrice);

    panel.querySelectorAll('input[name="ratingFilter"]').forEach((input) => {
      input.addEventListener('change', () => {
        query.minRating = input.value;
        query.page = 1;
        loadProducts();
      });
    });

    panel.querySelector('#inStockOnly')?.addEventListener('change', (event) => {
      query.inStock = event.target.checked;
      query.page = 1;
      loadProducts();
    });
  }

  function resetFilters() {
    query.q = '';
    query.category = [];
    query.vendor = [];
    query.minPrice = '';
    query.maxPrice = '';
    query.minRating = '';
    query.inStock = false;
    query.page = 1;
    syncFilterPanel();
    loadProducts();
  }

  function renderChips() {
    const chips = chipsForQuery(query, lastFacets);
    chipsRoot.innerHTML = chipsHtml(chips);
    chipsRoot.hidden = chips.length === 0;
  }

  chipsRoot.addEventListener('click', (event) => {
    const chip = event.target.closest('[data-chip]');
    if (!chip) return;
    const { chipKind, value } = { chipKind: chip.dataset.chip, value: chip.dataset.value };
    if (chipKind === 'q') query.q = '';
    if (chipKind === 'category') query.category = query.category.filter((item) => item !== value);
    if (chipKind === 'vendor') query.vendor = query.vendor.filter((item) => item !== value);
    if (chipKind === 'price') { query.minPrice = ''; query.maxPrice = ''; }
    if (chipKind === 'rating') query.minRating = '';
    if (chipKind === 'stock') query.inStock = false;
    query.page = 1;
    syncFilterPanel();
    loadProducts();
  });

  container.querySelector('#openFilters')?.addEventListener('click', () => {
    const panel = filterColumn.querySelector('#filterPanel');
    if (panel) offcanvasBody.appendChild(panel);
    bootstrap.Offcanvas.getOrCreateInstance(filterOffcanvas).show();
  });

  filterOffcanvas.addEventListener('hidden.bs.offcanvas', () => {
    offcanvasBody.innerHTML = '';
    syncFilterPanel();
  });

  container.querySelector('#exploreProductsBtn')?.addEventListener('click', () => {
    grid.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  function renderResults(data) {
    const items = data.items || [];
    const pagination = data.pagination || { page: 1, pages: 1, total: 0, limit: 12 };
    count.innerHTML = `<strong>${formatNumber(pagination.total)}</strong> product${pagination.total === 1 ? '' : 's'} found`;
    grid.innerHTML = items.length
      ? items.map(productCardHtml).join('')
      : `<div class="col-12">${emptyState({
        iconName: 'search',
        title: 'No products match those filters',
        message: 'Try widening your price range, clearing a category, or searching for a different term.',
        action: '<button class="btn btn-brand" type="button" data-clear-empty>Clear filters</button>',
      })}</div>`;
    paginationRoot.innerHTML = items.length ? paginationHtml(pagination) : '';
    bindQuickAdd(grid, ctx);
    renderChips();

    grid.querySelector('[data-clear-empty]')?.addEventListener('click', resetFilters);

    paginationRoot.querySelectorAll('[data-page]').forEach((button) => {
      button.addEventListener('click', () => {
        const page = Number(button.dataset.page);
        if (!page || page < 1 || page > pagination.pages) return;
        query.page = page;
        loadProducts();
        container.querySelector('.shop-hero')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  async function loadHeroStats() {
    try {
      const data = await api.catalog.products({ limit: 1 });
      const set = (selector, value) => {
        const node = container.querySelector(selector);
        if (node) node.textContent = formatNumber(value);
      };
      set('#heroProducts', data.pagination?.total || 0);
      set('#heroVendors', data.facets?.vendors?.length || 0);
      set('#heroCategories', data.facets?.categories?.length || 0);
    } catch {
      // Hero statistics stay as em dashes if the summary request fails.
    }
  }

  async function loadProducts() {
    const current = ++requestId;
    grid.innerHTML = skeletonProductCards(6);
    paginationRoot.innerHTML = '';
    count.textContent = 'Updating results…';
    try {
      const data = await api.catalog.products(params());
      if (current !== requestId) return;
      lastFacets = data.facets;
      if (!container.querySelector('#filterPanel')) {
        syncFilterPanel();
      }
      renderResults(data);
    } catch (error) {
      if (current !== requestId) return;
      grid.innerHTML = `<div class="col-12">${emptyState({
        iconName: 'alert-triangle',
        title: 'Could not load the catalog',
        message: error.message || 'Please try again in a moment.',
        action: '<button class="btn btn-brand" type="button" data-retry>Try again</button>',
      })}</div>`;
      grid.querySelector('[data-retry]')?.addEventListener('click', loadProducts);
      count.textContent = 'Catalog unavailable';
    }
  }

  sortSelect.addEventListener('change', () => {
    query.sort = sortSelect.value;
    query.page = 1;
    loadProducts();
  });

  loadHeroStats();
  await loadProducts();
}

export async function renderVendors(container, ctx) {
  container.innerHTML = `
    ${pageHeading('Supplier directory', 'Suppliers on the exchange', 'Growers, tool makers, and input suppliers serving commercial agriculture across the Philippines.')}
    <div class="row g-3" id="vendorGrid">
      ${Array.from({ length: 4 }, () => '<div class="col-12 col-md-6 col-xl-3"><div class="skeleton skeleton-card" style="height:260px"></div></div>').join('')}
    </div>
  `;
  const grid = container.querySelector('#vendorGrid');
  try {
    const data = await api.catalog.vendors();
    grid.innerHTML = data.vendors.length
      ? data.vendors.map(vendorCardHtml).join('')
      : `<div class="col-12">${emptyState({ iconName: 'building', title: 'No vendors yet', message: 'Vendor storefronts will appear here once approved.' })}</div>`;
  } catch (error) {
    grid.innerHTML = `<div class="col-12">${emptyState({ iconName: 'alert-triangle', title: 'Could not load vendors', message: error.message })}</div>`;
  }
}

export async function renderStorefront(container, ctx) {
  const slug = ctx.options.slug;
  container.innerHTML = '<div class="d-flex justify-content-center py-5"><div class="spinner-border" style="color:var(--leaf)" role="status"></div></div>';
  try {
    const data = await api.catalog.vendor(slug);
    const vendor = data.vendor;
    container.innerHTML = `
      <div class="breadcrumb-line">
        <a href="#/shop">Shop</a> ${icon('chevron-right', 11)}
        <a href="#/vendors">Vendors</a> ${icon('chevron-right', 11)}
        <span>${e(vendor.name)}</span>
      </div>
      <section class="vendor-banner">
        ${avatarHtml(vendor.name)}
        <div>
          <h1>${e(vendor.name)}</h1>
          <p>${icon('map-pin', 12)} ${e(vendor.location || 'Philippines')} · ${formatNumber(vendor.productCount || 0)} active SKUs</p>
        </div>
        <div class="banner-actions">
          ${stars(vendor.rating, vendor.reviewCount)}
        </div>
      </section>
      <div class="panel panel-body mb-3">
        <div class="row g-3 align-items-center">
          <div class="col-12 col-lg-8">
            <p class="mb-0 text-muted-soft fs-13">${e(vendor.description || 'Agricultural supplier on Viridian Exchange.')}</p>
          </div>
          <div class="col-12 col-lg-4">
            <div class="pill-row justify-content-lg-end">
              ${data.categories.map((category) => `<a class="filter-chip" href="#/shop?vendor=${encodeURIComponent(vendor.slug)}&category=${encodeURIComponent(category.slug)}">${e(category.name)} <span>${formatNumber(category.productCount)}</span></a>`).join('')}
            </div>
          </div>
        </div>
      </div>
      <div class="page-heading">
        <div><h2 class="h4 mb-1">Storefront catalogue</h2><p class="mb-0">Live pricing and stock from ${e(vendor.name)}.</p></div>
        <a class="btn btn-outline-brand btn-icon" href="#/shop?vendor=${encodeURIComponent(vendor.slug)}">${icon('filter', 14)} Filter in marketplace</a>
      </div>
      <div class="row g-3 product-grid" id="storefrontGrid">
        ${data.products.length ? data.products.map(productCardHtml).join('') : `<div class="col-12">${emptyState({ iconName: 'package', title: 'No active products', message: 'This vendor has not published any products yet.' })}</div>`}
      </div>
    `;
    bindQuickAdd(container, ctx);
  } catch (error) {
    container.innerHTML = emptyState({
      iconName: 'alert-triangle',
      title: 'Vendor not found',
      message: error.message || 'This storefront is unavailable.',
      action: '<a class="btn btn-brand" href="#/vendors">Back to vendors</a>',
    });
  }
}

function reviewBars(ratingCounts, total) {
  return [5, 4, 3, 2, 1].map((rating) => {
    const count = Number(ratingCounts[rating] || 0);
    const percent = total ? Math.round((count / total) * 100) : 0;
    return `
      <div class="review-bar">
        <span>${rating}★</span>
        <span class="bar"><span style="width:${percent}%"></span></span>
        <span>${formatNumber(count)}</span>
      </div>
    `;
  }).join('');
}

function reviewFormHtml() {
  return `
    <div class="divider"></div>
    <h3 class="h6 mb-3">Write a verified review</h3>
    <form id="reviewForm" class="row g-2" novalidate>
      <div class="col-12 col-sm-3">
        <label class="form-label" for="reviewRating">Rating</label>
        <select class="form-select" id="reviewRating" name="rating" required>
          <option value="5">5 — Excellent</option>
          <option value="4">4 — Good</option>
          <option value="3">3 — Average</option>
          <option value="2">2 — Poor</option>
          <option value="1">1 — Bad</option>
        </select>
      </div>
      <div class="col-12 col-sm-9">
        <label class="form-label" for="reviewTitle">Title</label>
        <input class="form-control" id="reviewTitle" name="title" maxlength="120" placeholder="Summarize your experience">
      </div>
      <div class="col-12">
        <label class="form-label" for="reviewBody">Review</label>
        <textarea class="form-control" id="reviewBody" name="body" required minlength="5" maxlength="1500" placeholder="How did the product perform for your operation?"></textarea>
      </div>
      <div class="col-12">
        <button class="btn btn-brand" type="submit">Publish review</button>
      </div>
    </form>
  `;
}

export async function renderProduct(container, ctx) {
  const id = Number(ctx.options.id);
  container.innerHTML = '<div class="d-flex justify-content-center py-5"><div class="spinner-border" style="color:var(--leaf)" role="status"></div></div>';
  let data;
  try {
    data = await api.catalog.product(id);
  } catch (error) {
    container.innerHTML = emptyState({
      iconName: 'alert-triangle',
      title: 'Product unavailable',
      message: error.message || 'This product may have been archived.',
      action: '<a class="btn btn-brand" href="#/shop">Back to marketplace</a>',
    });
    return;
  }

  const product = data.product;
  const totalReviews = Object.values(data.ratingCounts || {}).reduce((sum, value) => sum + Number(value || 0), 0);
  const maxQty = Math.max(1, Number(product.stock || 0));
  const minQty = Math.max(1, Number(product.minOrderQty || 1));
  const canBuy = product.stock > 0 && product.status === 'active';
  const image = safeImageUrl(product.imageUrl);

  container.innerHTML = `
    <div class="breadcrumb-line">
      <a href="#/shop">Shop</a> ${icon('chevron-right', 11)}
      <a href="#/shop?category=${encodeURIComponent(product.categorySlug)}">${e(product.categoryName)}</a> ${icon('chevron-right', 11)}
      <span>${e(product.name)}</span>
    </div>
    <div class="product-detail-grid">
      <div class="product-detail-media">
        <img src="${e(image)}" alt="${e(product.name)}" loading="eager" decoding="async">
      </div>
      <div class="product-detail-info">
        <div class="product-vendor">${icon('store', 12)} <a href="#/vendors/${encodeURIComponent(product.vendorSlug)}">${e(product.vendorName)}</a></div>
        <h1>${e(product.name)}</h1>
        <div class="product-detail-vendor">
          ${stars(product.rating, product.reviewCount)}
          <span>${icon('map-pin', 12)} ${e(product.vendorLocation || 'Philippines')}</span>
          <span>${icon('tag', 12)} ${e(product.sku)}</span>
        </div>
        <div class="detail-price-row">
          <div class="detail-price">${formatMoney(product.priceCents)} <small>/ ${e(product.unit)}</small></div>
          ${product.compareAtCents && product.compareAtCents > product.priceCents ? `<div class="text-muted-soft"><s>${formatMoney(product.compareAtCents)}</s></div>` : ''}
          ${statusBadge(product.stockStatus === 'out' ? 'out' : product.stockStatus === 'low' ? 'low' : 'in')}
        </div>
        <p>${e(product.description || 'No description has been provided for this product yet.')}</p>
        <div class="detail-facts">
          <div class="detail-fact"><span>Availability</span><strong>${formatNumber(product.stock)} ${e(product.unit)}${product.stock === 1 ? '' : 's'}</strong></div>
          <div class="detail-fact"><span>Minimum order</span><strong>${formatNumber(product.minOrderQty)} ${e(product.unit)}${product.minOrderQty === 1 ? '' : 's'}</strong></div>
          <div class="detail-fact"><span>Category</span><strong>${e(product.categoryName)}</strong></div>
        </div>
        <div class="detail-buy-row">
          <div class="qty-control" aria-label="Quantity">
            <button type="button" data-qty="-1" ${!canBuy ? 'disabled' : ''} aria-label="Decrease quantity">${icon('minus', 14)}</button>
            <input id="detailQty" type="number" min="${minQty}" max="${maxQty}" step="1" value="${minQty}" ${!canBuy ? 'disabled' : ''} aria-label="Quantity">
            <button type="button" data-qty="1" ${!canBuy ? 'disabled' : ''} aria-label="Increase quantity">${icon('plus', 14)}</button>
          </div>
          <button class="btn btn-brand btn-lg btn-icon" type="button" id="addToCartBtn" ${!canBuy ? 'disabled' : ''}>
            ${icon('cart', 17)} ${canBuy ? 'Add to cart' : 'Out of stock'}
          </button>
          <a class="btn btn-outline-brand btn-lg" href="#/cart">View cart</a>
        </div>
        <div class="vendor-mini-card">
          ${avatarHtml(product.vendorName)}
          <div class="flex-grow-1 min-w-0">
            <strong>${e(product.vendorName)}</strong>
            <span>${e(product.vendorLocation || 'Supplier')} · ${stars(product.vendorRating)}</span>
          </div>
          <a class="btn btn-sm btn-outline-brand" href="#/vendors/${encodeURIComponent(product.vendorSlug)}">Storefront</a>
        </div>
        <div class="detail-specs">
          <h2>Product information</h2>
          <dl class="spec-list">
            <dt>SKU</dt><dd>${e(product.sku)}</dd>
            <dt>Category</dt><dd>${e(product.categoryName)}</dd>
            <dt>Sold by</dt><dd><a href="#/vendors/${encodeURIComponent(product.vendorSlug)}">${e(product.vendorName)}</a></dd>
            <dt>Pricing unit</dt><dd>${e(product.unit)}</dd>
            <dt>Minimum order</dt><dd>${formatNumber(product.minOrderQty)} ${e(product.unit)}${product.minOrderQty === 1 ? '' : 's'}</dd>
            <dt>Multi-supplier checkout</dt><dd>Items from different suppliers are grouped into separate supplier orders within one checkout.</dd>
          </dl>
        </div>
      </div>
    </div>

    <section class="panel mt-4">
      <div class="panel-header">
        <div><h2>Customer reviews</h2><p>Verified buyer feedback for this product.</p></div>
        <span class="badge-soft">${formatNumber(totalReviews)} review${totalReviews === 1 ? '' : 's'}</span>
      </div>
      <div class="panel-body">
        <div class="review-summary">
          <div class="review-score">
            <strong>${Number(product.rating || 0).toFixed(1)}</strong>
            ${stars(product.rating)}
            <div class="fs-12 text-muted-soft mt-1">${formatNumber(totalReviews)} verified review${totalReviews === 1 ? '' : 's'}</div>
          </div>
          <div class="review-bars">${reviewBars(data.ratingCounts || {}, totalReviews)}</div>
        </div>
        <div class="mt-3">
          ${data.reviews.length
            ? data.reviews.map((review) => `
              <article class="review-item">
                <div class="review-head">
                  <strong>${e(review.customerName)}${review.customerCompany ? ` · ${e(review.customerCompany)}` : ''}</strong>
                  <span>${formatDate(review.createdAt)}</span>
                </div>
                ${stars(review.rating)}
                ${review.title ? `<div class="fw-650 mt-1" style="font-size:12.5px">${e(review.title)}</div>` : ''}
                <p>${e(review.body)}</p>
              </article>
            `).join('')
            : '<p class="fs-12 text-muted-soft mb-0">No reviews yet. Completed buyers can be the first to review this product.</p>'}
        </div>
        ${data.canReview ? reviewFormHtml() : ''}
      </div>
    </section>

    ${data.related.length ? `
      <section class="mt-4">
        <div class="page-heading"><div><h2 class="h4 mb-1">Related products</h2><p class="mb-0">More from ${e(product.categoryName)}.</p></div></div>
        <div class="row g-3 product-grid">${data.related.map(productCardHtml).join('')}</div>
      </section>
    ` : ''}
  `;

  const qtyInput = container.querySelector('#detailQty');
  container.querySelectorAll('[data-qty]').forEach((button) => {
    button.addEventListener('click', () => {
      const current = Number(qtyInput.value) || minQty;
      const next = Math.min(maxQty, Math.max(minQty, current + Number(button.dataset.qty)));
      qtyInput.value = String(next);
    });
  });

  container.querySelector('#addToCartBtn')?.addEventListener('click', async (event) => {
    if (!ctx.state.user) {
      ctx.navigate(`/login?next=${encodeURIComponent(`/product/${id}`)}`);
      return;
    }
    if (ctx.state.user.role !== 'customer') {
      toast('Use a buyer account to add products to a cart.', 'info');
      return;
    }
    const quantity = Math.min(maxQty, Math.max(minQty, Number(qtyInput.value) || minQty));
    qtyInput.value = String(quantity);
    const button = event.currentTarget;
    setButtonLoading(button, true, 'Adding…');
    try {
      const response = await api.cart.addItem(product.id, quantity);
      ctx.state.cartCount = response.cart.summary.itemCount;
      ctx.refreshBadges?.();
      toast(`${quantity} × ${product.name} added to cart.`, 'success');
    } catch (error) {
      toast(error.message, 'error');
    } finally {
      setButtonLoading(button, false);
    }
  });

  bindQuickAdd(container, ctx);

  const reviewForm = container.querySelector('#reviewForm');
  reviewForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFieldErrors(reviewForm);
    if (!reviewForm.reportValidity()) return;
    const submit = reviewForm.querySelector('[type="submit"]');
    setButtonLoading(submit, true, 'Publishing…');
    try {
      await api.catalog.review(product.id, {
        rating: Number(reviewForm.rating.value),
        title: reviewForm.title.value.trim(),
        body: reviewForm.body.value.trim(),
      });
      toast('Review published. Thank you for the verified feedback.', 'success');
      await renderProduct(container, ctx);
    } catch (error) {
      applyApiError(reviewForm, error);
    } finally {
      setButtonLoading(submit, false);
    }
  });
}
