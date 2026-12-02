/* MENZ STYLE storefront – hash-routed single page app */
(() => {
  'use strict';

  /* ---------- constants & state ---------- */
  const CATS = [
    { slug: 'tshirts', label: 'T-Shirts', style: 'crew', hex: '#f5f5f5' },
    { slug: 'shirts', label: 'Shirts', style: 'shirt', hex: '#111111' },
    { slug: 'jeans', label: 'Jeans', style: 'jeans', hex: '#2b3a5c' },
    { slug: 'pants', label: 'Pants', style: 'chino', hex: '#4f5b3a' },
    { slug: 'hoodies', label: 'Hoodies', style: 'pullover', hex: '#232323' },
  ];
  const CAT_LABEL = Object.fromEntries(CATS.map((c) => [c.slug, c.label]));
  const STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered'];
  const FREE_SHIP = 999;
  const SHIP_FEE = 79;
  const STATES = ['Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Other'];

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => '₹' + Number(n).toLocaleString('en-IN');
  const app = $('#app');

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
  };
  const session = {
    get(k, d) { try { const v = sessionStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
    set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } },
    del(k) { try { sessionStorage.removeItem(k); } catch { /* ignore */ } },
  };

  const state = {
    token: store.get('menz_token', null),
    user: null,
    cart: store.get('menz_cart', []),
    sel: { color: null, size: null, qty: 1 },
    product: null,
  };

  /* ---------- API ---------- */
  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    let res;
    try {
      res = await fetch(path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    } catch {
      throw new Error('Cannot reach the server. Please check your connection.');
    }
    let data = {};
    try { data = await res.json(); } catch { /* ignore */ }
    if (!res.ok) {
      if (res.status === 401 && state.token && path !== '/api/login') { clearAuth(); }
      const err = new Error(data.error || 'Request failed');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  /* ---------- auth ---------- */
  function setAuth(token, user) {
    state.token = token; state.user = user;
    store.set('menz_token', token);
    renderAccount();
  }
  function clearAuth() {
    state.token = null; state.user = null;
    store.del('menz_token');
    renderAccount();
  }
  async function loadUser() {
    if (!state.token) { renderAccount(); return; }
    try { state.user = (await api('/api/me')).user; if (!state.user) clearAuth(); } catch { /* keep going as guest */ }
    renderAccount();
  }
  function renderAccount() {
    const el = $('#accountArea');
    if (!state.user) {
      el.innerHTML = `<a href="#/login" class="acct-link"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.5-6 8-6s7 1.5 8 6"/></svg><span class="nm">Login</span></a>`;
      return;
    }
    const first = esc(state.user.name.split(' ')[0]);
    el.innerHTML = `<div class="acct" id="acct">
      <button class="acct-link" data-action="toggle-acct" aria-haspopup="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.5-6 8-6s7 1.5 8 6"/></svg><span class="nm">Hi, ${first}</span></button>
      <div class="acct-menu"><div class="who">${esc(state.user.email)}</div>
        <a href="#/orders">My orders</a>
        ${state.user.role === 'admin' ? '<a href="/admin">Admin dashboard</a>' : ''}
        <button data-action="logout">Log out</button></div></div>`;
  }

  /* ---------- cart ---------- */
  const cartKey = (i) => `${i.productId}|${i.size}|${i.color}`;
  function saveCart() { store.set('menz_cart', state.cart); updateCartBadge(); }
  function cartCount() { return state.cart.reduce((n, i) => n + i.qty, 0); }
  function updateCartBadge() {
    const b = $('#cartCount'); const n = cartCount();
    b.textContent = n; b.hidden = n === 0;
  }
  function addToCart(item) {
    const found = state.cart.find((i) => cartKey(i) === cartKey(item));
    if (found) found.qty = Math.min(10, found.qty + item.qty); else state.cart.push(item);
    saveCart();
  }
  const subtotalOf = (items) => items.reduce((s, i) => s + i.price * i.qty, 0);
  const shippingOf = (sub) => (sub === 0 || sub >= FREE_SHIP ? 0 : SHIP_FEE);

  // refresh cart prices from server so shoppers always see current prices
  async function syncCart(items) {
    if (!items.length) return items;
    try {
      const { products } = await api('/api/products');
      const map = new Map(products.map((p) => [p.id, p]));
      const out = [];
      for (const i of items) {
        const p = map.get(i.productId);
        if (!p) continue;
        i.price = p.price; i.mrp = p.mrp; i.name = p.name; i.stock = p.stock;
        if (i.qty > p.stock) i.qty = Math.max(1, p.stock);
        if (p.stock > 0) out.push(i);
      }
      return out;
    } catch { return items; }
  }

  /* ---------- ui helpers ---------- */
  function toast(msg, opts = {}) {
    const t = document.createElement('div');
    t.className = 'toast' + (opts.error ? ' error' : '');
    t.innerHTML = `<span>${esc(msg)}</span>${opts.link ? `<a href="${esc(opts.link.href)}">${esc(opts.link.text)}</a>` : ''}`;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), opts.link ? 4800 : 3400);
  }
  const loader = () => `<div class="loader"><div class="spinner" aria-label="Loading"></div></div>`;
  const star = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M12 2l3 6.9 7.5.7-5.7 5 1.7 7.4L12 18l-6.5 4 1.7-7.4-5.7-5 7.5-.7z"/></svg>';
  const icon = {
    truck: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6h12v10H2zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/></svg>',
    cash: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></svg>',
    ret: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    shield: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
    check: '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>',
  };

  function img(p, hex, view) {
    const color = hex || (p.colors && p.colors[0] && p.colors[0].hex) || '#111';
    return window.garmentSVG({ category: p.category, style: p.style, hex: color, pattern: p.pattern, view: view || 'front', label: p.name });
  }

  function card(p) {
    const low = p.stock > 0 && p.stock <= 10;
    return `<a class="card" href="#/product/${p.id}" aria-label="${esc(p.name)}">
      <div class="pimg">${img(p)}
        <span class="tag off">${p.discount}% OFF</span>
        ${p.stock === 0 ? '<span class="tag low">SOLD OUT</span>' : low ? `<span class="tag low">ONLY ${p.stock} LEFT</span>` : ''}
      </div>
      <h3>${esc(p.name)}</h3>
      <div class="cat">${esc(CAT_LABEL[p.category])}</div>
      <div class="price-row"><span class="price">${money(p.price)}</span><span class="mrp">${money(p.mrp)}</span></div>
      <div class="dots">${p.colors.map((c) => `<span class="dot" title="${esc(c.name)}" style="background:${esc(c.hex)}"></span>`).join('')}</div>
    </a>`;
  }
  const skeletons = (n = 8) => `<div class="grid">${Array.from({ length: n }, () => '<div class="skeleton"></div>').join('')}</div>`;

  function setTitle(t) { document.title = (t ? t + ' | ' : '') + 'MENZ STYLE'; }
  function setActiveNav(key) { $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === key)); }
  function errorPanel(msg) {
    return `<div class="container page"><div class="empty"><h3>Something went wrong</h3><p>${esc(msg)}</p><a class="btn btn-primary" href="#/">Back to home</a></div></div>`;
  }

  /* ---------- pages ---------- */
  async function pageHome() {
    setTitle(''); setActiveNav('home');
    const heroHoodie = window.garmentSVG({ category: 'hoodies', style: 'pullover', hex: '#111111', view: 'none', label: 'Black hoodie' });
    const heroShirt = window.garmentSVG({ category: 'shirts', hex: '#f5f5f5', view: 'none', label: 'White shirt' });
    const heroJeans = window.garmentSVG({ category: 'jeans', hex: '#2b3a5c', pattern: 'denim', view: 'none', label: 'Indigo jeans' });
    app.innerHTML = `
      <section class="hero">
        <div class="hero-inner">
          <div>
            <span class="eyebrow">Winter Collection 2026</span>
            <h1>Dress sharp.<br><em>Own</em> the street.</h1>
            <p>Premium tees, shirts, jeans, pants and hoodies built for the modern man. Flat prices, real fabric, delivered to your door.</p>
            <div class="hero-cta">
              <a class="btn btn-primary" href="#/shop">Shop the collection</a>
              <a class="btn btn-ghost-light" href="#/shop?category=hoodies">Winter hoodies</a>
            </div>
            <div class="hero-stats">
              <div><b>24+</b><span>Styles</span></div>
              <div><b>₹499</b><span>Starting at</span></div>
              <div><b>40%</b><span>Up to off</span></div>
            </div>
          </div>
          <div class="hero-art" aria-hidden="true">
            <div class="piece p1">${heroHoodie}</div>
            <div class="piece p2">${heroShirt}</div>
            <div class="piece p3">${heroJeans}</div>
          </div>
        </div>
      </section>
      <section class="usp"><div class="container usp-grid">
        <div class="usp-item">${icon.truck}<div><b>Free shipping</b><span>On orders above ₹999</span></div></div>
        <div class="usp-item">${icon.cash}<div><b>Cash on delivery</b><span>Pay when it arrives</span></div></div>
        <div class="usp-item">${icon.ret}<div><b>7-day returns</b><span>Hassle-free exchange</span></div></div>
        <div class="usp-item">${icon.shield}<div><b>Quality assured</b><span>Premium fabrics only</span></div></div>
      </div></section>
      <section class="section"><div class="container">
        <div class="section-head"><h2>Shop by <em>category</em></h2></div>
        <div class="cat-grid">${CATS.map((c) => `<a class="cat-tile" href="#/shop?category=${c.slug}" aria-label="${c.label}">${window.garmentSVG({ category: c.slug, style: c.style, hex: c.hex, view: 'dark', label: c.label })}<span>${c.label}</span><small>SHOP →</small></a>`).join('')}</div>
      </div></section>
      <section class="section alt"><div class="container">
        <div class="section-head"><h2>Best <em>sellers</em></h2><a class="link-arrow" href="#/shop?sort=popular">View all →</a></div>
        <div id="featured">${skeletons(4)}</div>
      </div></section>
      <section class="section"><div class="container">
        <div class="promo">
          <div style="position:relative;z-index:1">
            <span class="eyebrow">Limited time</span>
            <h2>Winter sale:<br>up to <em>40% off</em></h2>
            <p>Layer up with our heavyweight fleece hoodies and warm flannel shirts. Free shipping over ₹999.</p>
            <a class="btn btn-primary" href="#/shop?category=hoodies">Shop hoodies</a>
          </div>
          <div class="promo-art" aria-hidden="true">${window.garmentSVG({ category: 'hoodies', style: 'zip', hex: '#111111', view: 'none', label: 'Zip hoodie' })}</div>
        </div>
      </div></section>
      <section class="section"><div class="container">
        <div class="section-head"><h2>New <em>arrivals</em></h2><a class="link-arrow" href="#/shop?sort=newest">View all →</a></div>
        <div id="newest">${skeletons(4)}</div>
      </div></section>`;
    try {
      const [feat, news] = await Promise.all([api('/api/products?sort=popular&limit=4'), api('/api/products?sort=newest&limit=4')]);
      const f = $('#featured'); const n = $('#newest');
      if (f) f.innerHTML = `<div class="grid">${feat.products.map(card).join('')}</div>`;
      if (n) n.innerHTML = `<div class="grid">${news.products.map(card).join('')}</div>`;
    } catch (e) {
      const f = $('#featured'); if (f) f.innerHTML = `<p class="muted">${esc(e.message)}</p>`;
      const n = $('#newest'); if (n) n.innerHTML = '';
    }
  }

  async function pageShop(q) {
    const category = CAT_LABEL[q.get('category')] ? q.get('category') : '';
    const term = (q.get('q') || '').trim();
    const sort = q.get('sort') || '';
    setTitle(category ? CAT_LABEL[category] : term ? `Search: ${term}` : 'Shop All');
    setActiveNav(category || 'shop');
    const heading = category ? `<em>${esc(CAT_LABEL[category])}</em>` : term ? `Results for <em>“${esc(term)}”</em>` : 'Shop <em>all</em>';
    const link = (cat) => {
      const p = new URLSearchParams();
      if (cat) p.set('category', cat);
      if (term) p.set('q', term);
      if (sort) p.set('sort', sort);
      const s = p.toString();
      return '#/shop' + (s ? '?' + s : '');
    };
    app.innerHTML = `
      <div class="page-head"><div class="container"><h1>${heading}</h1><p>Premium men's clothing. Free shipping above ₹999.</p></div></div>
      <div class="container">
        <div class="toolbar">
          <div class="chips">
            <a class="chip ${!category ? 'active' : ''}" href="${link('')}">All</a>
            ${CATS.map((c) => `<a class="chip ${category === c.slug ? 'active' : ''}" href="${link(c.slug)}">${c.label}</a>`).join('')}
          </div>
          <form class="tools-row" id="shopForm">
            <div class="field-search"><input type="search" id="shopSearch" name="q" value="${esc(term)}" placeholder="Search products, colours…" aria-label="Search products"></div>
            <select class="select" id="shopSort" name="sort" aria-label="Sort products">
              <option value="">Featured</option>
              <option value="popular" ${sort === 'popular' ? 'selected' : ''}>Most popular</option>
              <option value="newest" ${sort === 'newest' ? 'selected' : ''}>Newest</option>
              <option value="price_asc" ${sort === 'price_asc' ? 'selected' : ''}>Price: low to high</option>
              <option value="price_desc" ${sort === 'price_desc' ? 'selected' : ''}>Price: high to low</option>
              <option value="rating" ${sort === 'rating' ? 'selected' : ''}>Top rated</option>
            </select>
          </form>
        </div>
        <div id="results" style="padding-bottom:56px">${skeletons(8)}</div>
      </div>`;
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (term) params.set('q', term);
    if (sort) params.set('sort', sort);
    try {
      const { products } = await api('/api/products?' + params);
      const el = $('#results'); if (!el) return;
      el.innerHTML = products.length
        ? `<div class="result-count">${products.length} product${products.length === 1 ? '' : 's'}</div><div class="grid">${products.map(card).join('')}</div>`
        : `<div class="empty"><h3>No products found</h3><p>Try a different search or browse a category.</p><a class="btn btn-primary" href="#/shop">Clear filters</a></div>`;
    } catch (e) { const el = $('#results'); if (el) el.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }

  function updateGallery() {
    const p = state.product; if (!p) return;
    const hex = (p.colors.find((c) => c.name === state.sel.color) || p.colors[0]).hex;
    const views = ['front', 'dark', 'detail'];
    const active = $('.thumb.active') ? Number($('.thumb.active').dataset.v) : 0;
    $('#mainImg').innerHTML = img(p, hex, views[active]);
    $$('.thumb').forEach((t) => { t.innerHTML = img(p, hex, views[Number(t.dataset.v)]); });
  }

  async function pageProduct(id) {
    app.innerHTML = loader();
    let data;
    try { data = await api('/api/products/' + encodeURIComponent(id)); }
    catch (e) { app.innerHTML = errorPanel(e.status === 404 ? 'That product could not be found.' : e.message); return; }
    const p = data.product;
    state.product = p;
    state.sel = { color: p.colors[0].name, size: null, qty: 1 };
    setTitle(p.name); setActiveNav(p.category);
    const soldOut = p.stock === 0;
    app.innerHTML = `
      <div class="container">
        <div class="crumbs"><a href="#/">Home</a> / <a href="#/shop?category=${p.category}">${esc(CAT_LABEL[p.category])}</a> / ${esc(p.name)}</div>
        <div class="pd">
          <div class="gallery">
            <div class="thumbs">${[0, 1, 2].map((v) => `<button class="thumb ${v === 0 ? 'active' : ''}" data-action="view" data-v="${v}" aria-label="View ${v + 1}"></button>`).join('')}</div>
            <div class="main-img" id="mainImg"></div>
          </div>
          <div class="pd-info">
            <span class="cat">${esc(CAT_LABEL[p.category])}</span>
            <h1>${esc(p.name)}</h1>
            <div><span class="rating">${star} ${p.rating.toFixed(1)}</span> <span class="muted" style="font-size:13px;margin-left:6px">${p.reviews.toLocaleString('en-IN')} reviews</span></div>
            <div class="pd-price"><span class="price">${money(p.price)}</span><span class="mrp">${money(p.mrp)}</span><span class="off-text">${p.discount}% off</span></div>
            <div class="tax-note">Inclusive of all taxes. ${p.price >= FREE_SHIP ? 'Free shipping on this item.' : 'Free shipping above ₹999.'}</div>

            <div class="opt">
              <div class="opt-label">Colour <span id="colorName">${esc(p.colors[0].name)}</span></div>
              <div class="swatches" role="radiogroup" aria-label="Colour">
                ${p.colors.map((c, i) => `<button class="swatch ${i === 0 ? 'active' : ''}" role="radio" aria-checked="${i === 0}" aria-label="${esc(c.name)}" title="${esc(c.name)}" data-action="color" data-color="${esc(c.name)}" style="background:${esc(c.hex)}"></button>`).join('')}
              </div>
            </div>
            <div class="opt">
              <div class="opt-label">${p.category === 'jeans' || (p.category === 'pants' && p.sizes[0] === '28') ? 'Waist size' : 'Size'} <span id="sizeName">Select a size</span></div>
              <div class="sizes" role="radiogroup" aria-label="Size">
                ${p.sizes.map((s) => `<button class="size" role="radio" aria-checked="false" data-action="size" data-size="${esc(s)}">${esc(s)}</button>`).join('')}
              </div>
              <div class="size-error" id="sizeErr" hidden>Please select a size to continue.</div>
            </div>
            <div class="opt">
              <div class="opt-label">Quantity</div>
              <div class="qty"><button data-action="qty-dec" aria-label="Decrease">−</button><span id="qtyVal">1</span><button data-action="qty-inc" aria-label="Increase">+</button></div>
              <div class="stock-note ${p.stock <= 10 ? 'low' : 'ok'}">${soldOut ? 'Sold out' : p.stock <= 10 ? `Hurry! Only ${p.stock} left` : 'In stock'}</div>
            </div>
            <div class="buy-row">
              <button class="btn btn-outline" data-action="add-cart" ${soldOut ? 'disabled' : ''}>Add to cart</button>
              <button class="btn btn-primary" data-action="buy-now" ${soldOut ? 'disabled' : ''}>Buy now</button>
            </div>
            <div id="cartNotice"></div>
            <div class="perks">
              <div>${icon.truck.replace('width="28" height="28"', 'width="20" height="20"')} Free delivery above ₹999</div>
              <div>${icon.cash.replace('width="28" height="28"', 'width="20" height="20"')} Cash on delivery available</div>
              <div>${icon.ret.replace('width="28" height="28"', 'width="20" height="20"')} 7-day easy returns</div>
            </div>
            <div class="desc"><h4>Product details</h4><p>${esc(p.description)}</p></div>
          </div>
        </div>
        ${data.related.length ? `<section class="section" style="padding-top:20px"><div class="section-head"><h2>You may also <em>like</em></h2></div><div class="grid">${data.related.map(card).join('')}</div></section>` : ''}
      </div>`;
    updateGallery();
  }

  function selectedItem() {
    const p = state.product;
    if (!state.sel.size) {
      const e = $('#sizeErr'); e.hidden = false;
      const box = $('.sizes'); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      e.scrollIntoView({ behavior: 'smooth', block: 'center' });
      toast('Select a size first', { error: true });
      return null;
    }
    const color = p.colors.find((c) => c.name === state.sel.color);
    return { productId: p.id, name: p.name, category: p.category, style: p.style, pattern: p.pattern, price: p.price, mrp: p.mrp,
      size: state.sel.size, color: color.name, hex: color.hex, qty: state.sel.qty, stock: p.stock };
  }

  async function pageCart() {
    setTitle('Your cart'); setActiveNav('');
    if (!state.cart.length) {
      app.innerHTML = `<div class="container page"><div class="empty"><h3>Your cart is empty</h3><p>Looks like you haven't added anything yet.</p><a class="btn btn-primary" href="#/shop">Start shopping</a></div></div>`;
      return;
    }
    app.innerHTML = loader();
    state.cart = await syncCart(state.cart); saveCart();
    renderCart();
  }

  function lineImg(i) { return window.garmentSVG({ category: i.category, style: i.style, hex: i.hex, pattern: i.pattern, view: 'front', label: i.name }); }

  function summaryHTML(items) {
    const sub = subtotalOf(items); const ship = shippingOf(sub);
    const need = FREE_SHIP - sub;
    const pct = Math.min(100, Math.round((sub / FREE_SHIP) * 100));
    return `${need > 0 ? `<div class="free-ship">Add <b>${money(need)}</b> more for free shipping<div class="progress"><i style="width:${pct}%"></i></div></div>` : '<div class="free-ship">You have unlocked free shipping.</div>'}
      <div class="sum-row"><span>Subtotal (${items.reduce((n, i) => n + i.qty, 0)} items)</span><span>${money(sub)}</span></div>
      <div class="sum-row"><span>Shipping</span><span>${ship === 0 ? '<b style="color:var(--green)">FREE</b>' : money(ship)}</span></div>
      <div class="sum-row total"><span>Total</span><span>${money(sub + ship)}</span></div>`;
  }

  function renderCart() {
    if (!state.cart.length) { pageCart(); return; }
    app.innerHTML = `<div class="container page"><h1>Your <em>cart</em></h1>
      <div class="two-col">
        <div class="panel">${state.cart.map((i, idx) => `
          <div class="line-item">
            <a class="line-img" href="#/product/${i.productId}">${lineImg(i)}</a>
            <div class="line-info"><b>${esc(i.name)}</b>
              <small><span class="dot" style="background:${esc(i.hex)}"></span>${esc(i.color)} · Size ${esc(i.size)}</small>
              <small style="margin-top:4px">${money(i.price)} <span class="mrp">${money(i.mrp)}</span></small>
              <div class="line-actions">
                <div class="qty"><button data-action="cart-dec" data-i="${idx}" aria-label="Decrease">−</button><span>${i.qty}</span><button data-action="cart-inc" data-i="${idx}" aria-label="Increase">+</button></div>
                <button class="link-btn" data-action="cart-remove" data-i="${idx}">Remove</button>
              </div>
            </div>
            <div class="line-total">${money(i.price * i.qty)}</div>
          </div>`).join('')}
        </div>
        <aside class="panel"><h3>Order summary</h3>${summaryHTML(state.cart)}
          <a class="btn btn-primary btn-block" style="margin-top:18px" href="#/checkout">Proceed to checkout</a>
          <a class="btn btn-outline btn-block" style="margin-top:10px" href="#/shop">Continue shopping</a>
        </aside>
      </div></div>`;
  }

  /* checkout */
  function checkoutItems(buyNow) { return buyNow ? session.get('menz_buynow', []) : state.cart; }

  async function pageCheckout(q) {
    setTitle('Checkout'); setActiveNav('');
    const buyNow = q.get('buynow') === '1';
    if (!state.user) {
      session.set('menz_redirect', location.hash);
      session.set('menz_notice', 'Please log in (or create an account) to place your order. Your items are saved.');
      location.hash = '#/login';
      return;
    }
    let items = checkoutItems(buyNow);
    if (!items.length) {
      app.innerHTML = `<div class="container page"><div class="empty"><h3>Nothing to checkout</h3><p>Your cart is empty.</p><a class="btn btn-primary" href="#/shop">Start shopping</a></div></div>`;
      return;
    }
    app.innerHTML = loader();
    items = await syncCart(items);
    if (buyNow) session.set('menz_buynow', items); else { state.cart = items; saveCart(); }
    if (!items.length) { location.hash = '#/cart'; return; }
    const u = state.user;
    const saved = store.get('menz_addr', {}) || {};
    app.innerHTML = `<div class="container page"><h1><em>Checkout</em></h1>
      <div class="two-col">
        <form class="panel" id="checkoutForm" novalidate data-buynow="${buyNow ? 1 : 0}">
          <h3>Delivery details</h3>
          <div id="formError"></div>
          <div class="form-grid">
            <div class="field full"><label for="c_name">Full name</label><input class="input" id="c_name" name="name" autocomplete="name" required maxlength="80" value="${esc(saved.name || u.name)}"><div class="err">Enter your full name</div></div>
            <div class="field"><label for="c_phone">Phone number</label><input class="input" id="c_phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" required maxlength="10" placeholder="10-digit mobile" value="${esc(saved.phone || u.phone || '')}"><div class="err">Enter a valid 10-digit mobile number</div></div>
            <div class="field"><label for="c_email">Email</label><input class="input" id="c_email" name="email" type="email" autocomplete="email" required value="${esc(saved.email || u.email)}"><div class="err">Enter a valid email</div></div>
            <div class="field full"><label for="c_address">Address</label><textarea class="input" id="c_address" name="address" autocomplete="street-address" required maxlength="300" placeholder="House no., street, area, landmark">${esc(saved.address || '')}</textarea><div class="err">Enter your full address (at least 10 characters)</div></div>
            <div class="field"><label for="c_city">City</label><input class="input" id="c_city" name="city" autocomplete="address-level2" required maxlength="60" value="${esc(saved.city || '')}"><div class="err">Enter your city</div></div>
            <div class="field"><label for="c_state">State</label><select class="input" id="c_state" name="state" autocomplete="address-level1" required><option value="">Select state</option>${STATES.map((s) => `<option ${saved.state === s ? 'selected' : ''}>${s}</option>`).join('')}</select><div class="err">Select your state</div></div>
            <div class="field"><label for="c_pin">Pincode</label><input class="input" id="c_pin" name="pincode" inputmode="numeric" autocomplete="postal-code" required maxlength="6" placeholder="6-digit pincode" value="${esc(saved.pincode || '')}"><div class="err">Enter a valid 6-digit pincode</div></div>
          </div>
          <h3 style="margin-top:26px">Payment</h3>
          <label class="pay-opt"><input type="radio" name="pay" checked> <span><b>Cash on delivery</b><small>Pay in cash when your order arrives.</small></span></label>
          <button class="btn btn-primary btn-block" style="margin-top:22px" id="placeBtn" type="submit">Place order</button>
          <p class="muted" style="font-size:12.5px;text-align:center;margin:12px 0 0">By placing your order you agree to our terms and 7-day return policy.</p>
        </form>
        <aside class="panel"><h3>Order summary</h3>
          ${items.map((i) => `<div class="mini-item"><div class="line-img">${lineImg(i)}</div><div style="flex:1"><b>${esc(i.name)}</b><div class="muted" style="font-size:12.5px">${esc(i.color)} · ${esc(i.size)} · Qty ${i.qty}</div></div><b>${money(i.price * i.qty)}</b></div>`).join('')}
          <div style="margin-top:14px">${summaryHTML(items)}</div>
        </aside>
      </div></div>`;
  }

  async function submitOrder(form) {
    const buyNow = form.dataset.buynow === '1';
    const items = checkoutItems(buyNow);
    const val = (n) => form.elements[n].value.trim();
    const data = { name: val('name'), phone: val('phone').replace(/\s+/g, ''), email: val('email'), address: val('address'), city: val('city'), state: val('state'), pincode: val('pincode') };
    const checks = {
      name: data.name.length >= 2,
      phone: /^[6-9]\d{9}$/.test(data.phone),
      email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email),
      address: data.address.length >= 10,
      city: data.city.length >= 2,
      state: data.state.length > 0,
      pincode: /^[1-9]\d{5}$/.test(data.pincode),
    };
    let firstBad = null;
    for (const [k, ok] of Object.entries(checks)) {
      form.elements[k].closest('.field').classList.toggle('invalid', !ok);
      if (!ok && !firstBad) firstBad = form.elements[k];
    }
    if (firstBad) { firstBad.focus(); return; }
    const btn = $('#placeBtn'); btn.disabled = true; btn.textContent = 'Placing order…';
    $('#formError').innerHTML = '';
    try {
      const res = await api('/api/orders', { method: 'POST', body: { ...data, items: items.map((i) => ({ productId: i.productId, size: i.size, color: i.color, qty: i.qty })) } });
      store.set('menz_addr', data);
      if (buyNow) session.del('menz_buynow'); else { state.cart = []; saveCart(); }
      location.hash = '#/order-success/' + res.order.id;
    } catch (e) {
      btn.disabled = false; btn.textContent = 'Place order';
      if (e.status === 401) { session.set('menz_redirect', location.hash); location.hash = '#/login'; return; }
      $('#formError').innerHTML = `<div class="alert error">${esc(e.message)}</div>`;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function stepper(status) {
    const idx = STATUSES.indexOf(status);
    return `<div class="stepper">${STATUSES.map((s, i) => `<div class="st ${i <= idx ? 'done' : ''}">${s}</div>`).join('')}</div>`;
  }
  const fmtDate = (s) => new Date(s.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  function orderItemsHTML(o) {
    return o.items.map((i) => `<div class="mini-item"><div class="line-img">${window.garmentSVG({ category: i.category, style: '', hex: i.color_hex, view: 'front', label: i.name })}</div>
      <div style="flex:1"><b>${esc(i.name)}</b><div class="muted" style="font-size:12.5px">${esc(i.color)} · ${esc(i.size)} · Qty ${i.qty}</div></div><b>${money(i.price * i.qty)}</b></div>`).join('');
  }

  async function pageSuccess(id) {
    setTitle('Order placed'); setActiveNav('');
    if (!state.user) { location.hash = '#/login'; return; }
    app.innerHTML = loader();
    try {
      const { order: o } = await api('/api/orders/' + encodeURIComponent(id));
      app.innerHTML = `<div class="container page"><div class="success">
        <div class="check">${icon.check}</div>
        <h1>Order <em>placed!</em></h1>
        <p class="muted">Thank you, ${esc(o.customer_name.split(' ')[0])}. We've received your order and will confirm it shortly.</p>
        <div class="order-no">${esc(o.order_number)}</div>
        <div class="panel">
          ${stepper(o.status)}
          <h3 style="font-size:22px">Items</h3>${orderItemsHTML(o)}
          <div style="margin-top:10px">
            <div class="sum-row"><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
            <div class="sum-row"><span>Shipping</span><span>${o.shipping ? money(o.shipping) : 'FREE'}</span></div>
            <div class="sum-row total"><span>Total (Cash on delivery)</span><span>${money(o.total)}</span></div>
          </div>
          <h3 style="font-size:22px;margin-top:22px">Delivering to</h3>
          <p style="margin:0;line-height:1.6">${esc(o.customer_name)}<br>${esc(o.address)}<br>${esc(o.city)}, ${esc(o.state)} – ${esc(o.pincode)}<br>Phone: ${esc(o.phone)}</p>
        </div>
        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:24px">
          <a class="btn btn-primary" href="#/orders">View my orders</a><a class="btn btn-outline" href="#/shop">Continue shopping</a>
        </div></div></div>`;
    } catch (e) { app.innerHTML = errorPanel(e.message); }
  }

  async function pageOrders() {
    setTitle('My orders'); setActiveNav('');
    if (!state.user) { session.set('menz_redirect', '#/orders'); location.hash = '#/login'; return; }
    app.innerHTML = loader();
    try {
      const { orders } = await api('/api/orders/mine');
      app.innerHTML = `<div class="container page"><h1>My <em>orders</em></h1>${orders.length ? orders.map((o) => `
        <div class="order-card">
          <div class="order-head"><div><b>${esc(o.order_number)}</b><div class="muted">${fmtDate(o.created_at)}</div></div>
            <div><span class="status ${esc(o.status)}">${esc(o.status)}</span></div><div><div class="muted">Total</div><b style="font-family:var(--font-body);font-size:16px">${money(o.total)}</b></div></div>
          <div class="order-body">${stepper(o.status)}${orderItemsHTML(o)}
            <p class="muted" style="margin:10px 0 0;font-size:13px">Delivering to ${esc(o.address)}, ${esc(o.city)}, ${esc(o.state)} – ${esc(o.pincode)}</p></div>
        </div>`).join('') : `<div class="empty"><h3>No orders yet</h3><p>When you place an order it will show up here.</p><a class="btn btn-primary" href="#/shop">Start shopping</a></div>`}</div>`;
    } catch (e) { app.innerHTML = errorPanel(e.message); }
  }

  /* auth pages */
  function pageLogin() {
    setTitle('Login'); setActiveNav('');
    if (state.user) { location.hash = '#/'; return; }
    app.innerHTML = `<div class="container page"><div class="auth-wrap"><div class="panel">
      <h1>Welcome <em>back</em></h1><p class="auth-sub">Log in to checkout and track your orders.</p>
      <form class="stack" id="loginForm" novalidate>
        ${noticeHTML()}
        <div id="authError"></div>
        <div class="field"><label for="l_email">Email</label><input class="input" id="l_email" name="email" type="email" autocomplete="email" required></div>
        <div class="field"><label for="l_pass">Password</label><input class="input" id="l_pass" name="password" type="password" autocomplete="current-password" required></div>
        <button class="btn btn-primary btn-block" type="submit">Log in</button>
      </form>
      <div class="auth-alt">New to MENZ STYLE? <a href="#/register">Create an account</a></div>
    </div></div></div>`;
  }
  function pageRegister() {
    setTitle('Create account'); setActiveNav('');
    if (state.user) { location.hash = '#/'; return; }
    app.innerHTML = `<div class="container page"><div class="auth-wrap"><div class="panel">
      <h1>Join <em>MENZ STYLE</em></h1><p class="auth-sub">Create an account to order and track deliveries.</p>
      <form class="stack" id="registerForm" novalidate>
        ${noticeHTML()}
        <div id="authError"></div>
        <div class="field"><label for="r_name">Full name</label><input class="input" id="r_name" name="name" autocomplete="name" required maxlength="60"></div>
        <div class="field"><label for="r_email">Email</label><input class="input" id="r_email" name="email" type="email" autocomplete="email" required></div>
        <div class="field"><label for="r_phone">Phone number</label><input class="input" id="r_phone" name="phone" type="tel" inputmode="numeric" maxlength="10" autocomplete="tel-national" placeholder="10-digit mobile" required></div>
        <div class="field"><label for="r_pass">Password</label><input class="input" id="r_pass" name="password" type="password" autocomplete="new-password" minlength="6" required><div class="hint">At least 6 characters</div></div>
        <button class="btn btn-primary btn-block" type="submit">Create account</button>
      </form>
      <div class="auth-alt">Already have an account? <a href="#/login">Log in</a></div>
    </div></div></div>`;
  }
  function noticeHTML() {
    const n = session.get('menz_notice', null);
    return n ? `<div class="alert info">${esc(n)}</div>` : '';
  }
  function afterAuth() {
    const dest = session.get('menz_redirect', null);
    session.del('menz_redirect'); session.del('menz_notice');
    location.hash = dest && dest.startsWith('#/') ? dest : '#/';
  }

  /* ---------- router ---------- */
  async function route() {
    closeMenu();
    const raw = location.hash.slice(1) || '/';
    const [path, qs] = raw.split('?');
    const parts = path.split('/').filter(Boolean);
    const q = new URLSearchParams(qs || '');
    window.scrollTo(0, 0);
    try {
      if (!parts.length) await pageHome();
      else if (parts[0] === 'shop') { await pageShop(q); }
      else if (parts[0] === 'product' && parts[1]) await pageProduct(parts[1]);
      else if (parts[0] === 'cart') await pageCart();
      else if (parts[0] === 'checkout') await pageCheckout(q);
      else if (parts[0] === 'order-success' && parts[1]) await pageSuccess(parts[1]);
      else if (parts[0] === 'orders') await pageOrders();
      else if (parts[0] === 'login') pageLogin();
      else if (parts[0] === 'register') pageRegister();
      else app.innerHTML = `<div class="container page"><div class="empty"><h3>Page not found</h3><p>The page you're looking for doesn't exist.</p><a class="btn btn-primary" href="#/">Back to home</a></div></div>`;
    } catch (e) { console.error(e); app.innerHTML = errorPanel(e.message || 'Unexpected error'); }
    const si = $('#searchInput');
    if (si) si.value = parts[0] === 'shop' ? (q.get('q') || '') : '';
  }

  /* ---------- events ---------- */
  function closeMenu() {
    $('#nav').classList.remove('open');
    const ov = $('#navOverlay'); if (ov) ov.classList.remove('show');
    const mb = $('.menu-btn'); if (mb) mb.setAttribute('aria-expanded', 'false');
  }

  document.addEventListener('click', async (e) => {
    const acct = $('#acct');
    if (acct && !e.target.closest('#acct')) acct.classList.remove('open');
    if (e.target.id === 'navOverlay' || e.target.closest('#nav a')) { closeMenu(); if (e.target.id === 'navOverlay') return; }
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    const p = state.product;

    if (a === 'toggle-menu') {
      const open = $('#nav').classList.toggle('open');
      $('#navOverlay').classList.toggle('show', open);
      t.setAttribute('aria-expanded', String(open));
    } else if (a === 'toggle-acct') { $('#acct').classList.toggle('open'); }
    else if (a === 'logout') {
      try { await api('/api/logout', { method: 'POST' }); } catch { /* ignore */ }
      clearAuth(); toast('You have been logged out');
      location.hash = '#/';
    } else if (a === 'view') {
      $$('.thumb').forEach((x) => x.classList.toggle('active', x === t));
      updateGallery();
    } else if (a === 'color') {
      state.sel.color = t.dataset.color;
      $$('.swatch').forEach((s) => { const on = s === t; s.classList.toggle('active', on); s.setAttribute('aria-checked', String(on)); });
      $('#colorName').textContent = t.dataset.color;
      updateGallery();
    } else if (a === 'size') {
      state.sel.size = t.dataset.size;
      $$('.size').forEach((s) => { const on = s === t; s.classList.toggle('active', on); s.setAttribute('aria-checked', String(on)); });
      $('#sizeName').textContent = (p.category === 'jeans' || (p.category === 'pants' && p.sizes[0] === '28') ? 'Waist ' : '') + t.dataset.size;
      $('#sizeErr').hidden = true;
    } else if (a === 'qty-inc') {
      state.sel.qty = Math.min(10, Math.min(p.stock || 1, state.sel.qty + 1)); $('#qtyVal').textContent = state.sel.qty;
    } else if (a === 'qty-dec') {
      state.sel.qty = Math.max(1, state.sel.qty - 1); $('#qtyVal').textContent = state.sel.qty;
    } else if (a === 'add-cart') {
      const item = selectedItem(); if (!item) return;
      addToCart(item);
      toast('Added to cart', { link: { href: '#/cart', text: 'View cart' } });
      $('#cartNotice').innerHTML = `<div class="cart-notice"><span>✓ Added to cart (${cartCount()} item${cartCount() === 1 ? '' : 's'} in your cart)</span>
        <span><a class="btn btn-sm btn-dark" href="#/cart">View cart</a> <a class="btn btn-sm btn-primary" href="#/checkout">Checkout</a></span></div>`;
    } else if (a === 'buy-now') {
      const item = selectedItem(); if (!item) return;
      session.set('menz_buynow', [item]);
      location.hash = '#/checkout?buynow=1';
    } else if (a === 'cart-inc' || a === 'cart-dec' || a === 'cart-remove') {
      const i = state.cart[Number(t.dataset.i)]; if (!i) return;
      if (a === 'cart-remove') state.cart.splice(Number(t.dataset.i), 1);
      else if (a === 'cart-inc') i.qty = Math.min(10, i.stock ? Math.min(i.stock, i.qty + 1) : i.qty + 1);
      else i.qty = Math.max(1, i.qty - 1);
      saveCart(); renderCart();
    }
  });

  document.addEventListener('submit', async (e) => {
    const f = e.target;
    if (f.id === 'searchForm') {
      e.preventDefault();
      const v = $('#searchInput').value.trim();
      location.hash = '#/shop' + (v ? '?q=' + encodeURIComponent(v) : '');
    } else if (f.id === 'shopForm') {
      e.preventDefault();
      const cur = new URLSearchParams((location.hash.split('?')[1]) || '');
      const params = new URLSearchParams();
      if (cur.get('category')) params.set('category', cur.get('category'));
      const v = f.elements.q.value.trim(); if (v) params.set('q', v);
      if (f.elements.sort.value) params.set('sort', f.elements.sort.value);
      const s = params.toString();
      location.hash = '#/shop' + (s ? '?' + s : '');
    } else if (f.id === 'checkoutForm') {
      e.preventDefault(); submitOrder(f);
    } else if (f.id === 'loginForm' || f.id === 'registerForm') {
      e.preventDefault();
      const isReg = f.id === 'registerForm';
      const body = Object.fromEntries(new FormData(f).entries());
      const btn = $('button[type=submit]', f); btn.disabled = true;
      $('#authError').innerHTML = '';
      try {
        const res = await api(isReg ? '/api/register' : '/api/login', { method: 'POST', body });
        setAuth(res.token, res.user);
        toast(isReg ? 'Account created. Welcome to MENZ STYLE!' : 'Welcome back, ' + res.user.name.split(' ')[0]);
        if (res.user.role === 'admin' && !session.get('menz_redirect', null)) { location.href = '/admin'; return; }
        afterAuth();
      } catch (err) {
        btn.disabled = false;
        $('#authError').innerHTML = `<div class="alert error">${esc(err.message)}</div>`;
      }
    }
  });

  document.addEventListener('change', (e) => { if (e.target.id === 'shopSort') $('#shopForm').requestSubmit(); });
  document.addEventListener('input', (e) => {
    if (e.target.name === 'phone' || e.target.name === 'pincode') e.target.value = e.target.value.replace(/\D/g, '');
    const fld = e.target.closest && e.target.closest('.field.invalid');
    if (fld) fld.classList.remove('invalid');
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeMenu(); const a = $('#acct'); if (a) a.classList.remove('open'); } });

  /* ---------- init ---------- */
  (function init() {
    $('#year').textContent = new Date().getFullYear();
    const ov = document.createElement('div'); ov.id = 'navOverlay'; ov.className = 'nav-overlay';
    $('#header').appendChild(ov);
    updateCartBadge();
    window.addEventListener('hashchange', route);
    window.addEventListener('storage', (e) => { if (e.key === 'menz_cart') { state.cart = store.get('menz_cart', []); updateCartBadge(); } });
    // resolve the saved session first so login-protected pages (orders, checkout) survive a page reload
    if (state.token) app.innerHTML = loader();
    loadUser().finally(route);
  })();
})();
