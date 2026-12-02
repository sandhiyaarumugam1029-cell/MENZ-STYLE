/* MENZ STYLE admin dashboard */
(() => {
  'use strict';
  const STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered'];
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => '₹' + Number(n).toLocaleString('en-IN');
  const root = $('#admin');

  const state = { token: null, user: null, orders: [], stats: null, filter: 'All', q: '', timer: null, openId: null };

  try { const t = localStorage.getItem('menz_token'); state.token = t ? JSON.parse(t) : null; } catch { state.token = null; }

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    let res;
    try { res = await fetch(path, { method: opts.method || 'GET', headers, body: opts.body ? JSON.stringify(opts.body) : undefined }); }
    catch { throw new Error('Cannot reach the server.'); }
    let data = {};
    try { data = await res.json(); } catch { /* ignore */ }
    if (!res.ok) { const e = new Error(data.error || 'Request failed'); e.status = res.status; throw e; }
    return data;
  }

  function toast(msg, error) {
    const t = document.createElement('div');
    t.className = 'toast' + (error ? ' error' : '');
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  const fmtDate = (s) => new Date(s.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  /* ---------- login ---------- */
  function showLogin(msg) {
    clearInterval(state.timer);
    $('#adminActions').hidden = true;
    root.innerHTML = `<div class="admin-login panel">
      <h1 style="text-align:center;font-size:44px;margin-bottom:6px">Admin <em style="font-style:normal;color:var(--orange)">login</em></h1>
      <p class="auth-sub">Sign in to manage customer orders.</p>
      <form class="stack" id="adminLogin" novalidate>
        <div id="loginErr">${msg ? `<div class="alert error">${esc(msg)}</div>` : ''}</div>
        <div class="field"><label for="a_email">Email</label><input class="input" id="a_email" name="email" type="email" autocomplete="username" required></div>
        <div class="field"><label for="a_pass">Password</label><input class="input" id="a_pass" name="password" type="password" autocomplete="current-password" required></div>
        <button class="btn btn-primary btn-block" type="submit">Log in</button>
      </form></div>`;
    $('#adminLogin').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target; const btn = $('button', f); btn.disabled = true;
      try {
        const res = await api('/api/login', { method: 'POST', body: { email: f.email.value, password: f.password.value } });
        if (res.user.role !== 'admin') {
          try { await fetch('/api/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + res.token } }); } catch { /* ignore */ }
          throw new Error('This account does not have admin access.');
        }
        state.token = res.token; state.user = res.user;
        localStorage.setItem('menz_token', JSON.stringify(res.token));
        start();
      } catch (err) { btn.disabled = false; $('#loginErr').innerHTML = `<div class="alert error">${esc(err.message)}</div>`; }
    });
  }

  /* ---------- dashboard ---------- */
  async function start() {
    root.innerHTML = '<div class="loader"><div class="spinner"></div></div>';
    try {
      if (!state.token) return showLogin();
      const me = (await api('/api/me')).user;
      if (!me) { state.token = null; return showLogin(); }
      if (me.role !== 'admin') return showLogin('You are logged in as a customer. Please log in with an admin account.');
      state.user = me;
      $('#adminUser').textContent = me.email;
      $('#adminActions').hidden = false;
      await refresh(true);
      clearInterval(state.timer);
      state.timer = setInterval(() => { if (!state.openId && !document.hidden) refresh(false); }, 30000);
    } catch (e) { showLogin(e.message); }
  }

  async function refresh(first) {
    try {
      const [o, s] = await Promise.all([api('/api/admin/orders'), api('/api/admin/stats')]);
      state.orders = o.orders; state.stats = s;
      if (first || !$('#ordersBody')) render(); else { renderStats(); renderFilters(); renderRows(); }
    } catch (e) {
      if (e.status === 401 || e.status === 403) { state.token = null; showLogin('Your session has expired. Please log in again.'); }
      else if (first) root.innerHTML = `<div class="alert error">${esc(e.message)}</div>`;
      else toast(e.message, true);
    }
  }

  function render() {
    root.innerHTML = `
      <div class="admin-title"><h1>Customer <em>orders</em></h1>
        <div class="row"><button class="btn btn-sm btn-outline" id="refreshBtn" type="button">Refresh</button><button class="btn btn-sm btn-dark" id="csvBtn" type="button">Export CSV</button></div></div>
      <div class="stats" id="stats"></div>
      <div class="filters"><div class="chips" id="chips"></div><input type="search" id="orderSearch" placeholder="Search order no., name, phone, city, pincode…" aria-label="Search orders" value="${esc(state.q)}"></div>
      <div class="table-wrap"><table class="orders"><thead><tr><th>Order</th><th>Customer</th><th>Location</th><th>Items</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody id="ordersBody"></tbody></table></div>
      <div class="modal" id="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle"></div>`;
    renderStats(); renderFilters(); renderRows();
  }

  function renderStats() {
    const s = state.stats; if (!s) return;
    $('#stats').innerHTML = `
      <div class="stat"><small>Total orders</small><b>${s.orders}</b></div>
      <div class="stat"><small>Pending</small><b>${s.counts.Pending}</b></div>
      <div class="stat hl"><small>Total revenue</small><b>${money(s.revenue)}</b></div>
      <div class="stat"><small>Customers</small><b>${s.customers}</b></div>`;
  }

  function renderFilters() {
    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    state.orders.forEach((o) => { counts[o.status]++; });
    const all = ['All', ...STATUSES];
    $('#chips').innerHTML = all.map((s) => `<button type="button" class="chip ${state.filter === s ? 'active' : ''}" data-filter="${s}">${s}<span class="n">${s === 'All' ? state.orders.length : counts[s]}</span></button>`).join('');
  }

  function filtered() {
    const q = state.q.trim().toLowerCase();
    return state.orders.filter((o) => {
      if (state.filter !== 'All' && o.status !== state.filter) return false;
      if (!q) return true;
      return [o.order_number, o.customer_name, o.phone, o.email, o.city, o.state, o.pincode].some((v) => String(v).toLowerCase().includes(q));
    });
  }

  const statusSelect = (o, id) => `<select class="status-select ${esc(o.status)}" data-status-for="${o.id}" ${id ? `id="${id}"` : ''} aria-label="Order status">${STATUSES.map((s) => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select>`;

  function renderRows() {
    const rows = filtered();
    $('#ordersBody').innerHTML = rows.length ? rows.map((o) => {
      const qty = o.items.reduce((n, i) => n + i.qty, 0);
      return `<tr>
        <td data-label="Order"><span class="ono">${esc(o.order_number)}</span><span class="sub">${fmtDate(o.created_at)}</span></td>
        <td data-label="Customer"><span>${esc(o.customer_name)}</span><span class="sub">${esc(o.phone)}</span></td>
        <td data-label="Location"><span>${esc(o.city)}</span><span class="sub">${esc(o.state)} – ${esc(o.pincode)}</span></td>
        <td data-label="Items">${qty} item${qty === 1 ? '' : 's'}</td>
        <td data-label="Total" class="amt">${money(o.total)}</td>
        <td data-label="Status">${statusSelect(o)}</td>
        <td><button class="btn btn-sm btn-outline" data-view="${o.id}" type="button">Details</button></td>
      </tr>`;
    }).join('') : `<tr><td colspan="7" class="empty-row">${state.orders.length ? 'No orders match your filters.' : 'No orders yet. They will appear here as customers place them.'}</td></tr>`;
  }

  async function updateStatus(id, status, selectEl) {
    const order = state.orders.find((o) => o.id === id);
    const prev = order ? order.status : null;
    if (selectEl) selectEl.disabled = true;
    try {
      const res = await api(`/api/admin/orders/${id}/status`, { method: 'PATCH', body: { status } });
      const i = state.orders.findIndex((o) => o.id === id);
      if (i >= 0) state.orders[i] = res.order;
      toast(`${res.order.order_number} marked ${status}`);
      api('/api/admin/stats').then((s) => { state.stats = s; renderStats(); }).catch(() => {});
      renderFilters(); renderRows();
      if (state.openId === id) openModal(id);
    } catch (e) {
      toast(e.message, true);
      if (selectEl && prev) { selectEl.value = prev; selectEl.disabled = false; }
    }
  }

  function openModal(id) {
    const o = state.orders.find((x) => x.id === id); if (!o) return;
    state.openId = id;
    const m = $('#modal');
    m.innerHTML = `<div class="modal-box">
      <div class="modal-head"><h2>Order <em>${esc(o.order_number)}</em></h2><button type="button" data-close aria-label="Close">×</button></div>
      <div class="modal-body">
        <div class="info-grid">
          <div class="info-box"><h4>Customer</h4><b>${esc(o.customer_name)}</b><br>Phone: ${esc(o.phone)}<br>Email: ${esc(o.email)}</div>
          <div class="info-box"><h4>Order</h4>Placed: ${fmtDate(o.created_at)}<br>Payment: ${esc(o.payment_method === 'COD' ? 'Cash on delivery' : o.payment_method)}<br>Status: <span class="status ${esc(o.status)}">${esc(o.status)}</span></div>
          <div class="info-box full"><h4>Delivery address</h4>${esc(o.address)}<br>${esc(o.city)}, ${esc(o.state)} – ${esc(o.pincode)}</div>
        </div>
        <div class="modal-items">${o.items.map((i) => `<div class="mini-item"><span class="dot" style="background:${esc(i.color_hex)};width:18px;height:18px"></span>
          <div style="flex:1"><b>${esc(i.name)}</b><div class="muted" style="font-size:12.5px">${esc(i.color)} · Size ${esc(i.size)} · Qty ${i.qty} × ${money(i.price)}</div></div><b>${money(i.price * i.qty)}</b></div>`).join('')}</div>
        <div style="margin-top:12px">
          <div class="sum-row"><span>Subtotal</span><span>${money(o.subtotal)}</span></div>
          <div class="sum-row"><span>Shipping</span><span>${o.shipping ? money(o.shipping) : 'FREE'}</span></div>
          <div class="sum-row total"><span>Total to collect</span><span>${money(o.total)}</span></div>
        </div>
        <div class="history">${o.history.map((h) => `<div><b>${esc(h.status)}</b> · ${fmtDate(h.changed_at)}</div>`).join('')}</div>
      </div>
      <div class="modal-foot"><label for="modalStatus">Update status</label>${statusSelect(o, 'modalStatus')}<span class="muted" style="font-size:13px">Changes save instantly.</span></div>
    </div>`;
    m.classList.add('show');
    document.body.style.overflow = 'hidden';
    $('[data-close]', m).focus();
  }
  function closeModal() {
    state.openId = null;
    const m = $('#modal'); if (m) { m.classList.remove('show'); m.innerHTML = ''; }
    document.body.style.overflow = '';
  }

  function exportCsv() {
    const rows = filtered();
    if (!rows.length) { toast('No orders to export', true); return; }
    const safe = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const head = ['Order', 'Date', 'Status', 'Customer', 'Phone', 'Email', 'Address', 'City', 'State', 'Pincode', 'Items', 'Subtotal', 'Shipping', 'Total'];
    const lines = [head.map(safe).join(',')];
    rows.forEach((o) => lines.push([o.order_number, o.created_at + ' UTC', o.status, o.customer_name, o.phone, o.email, o.address, o.city, o.state, o.pincode,
      o.items.map((i) => `${i.name} (${i.color}, ${i.size}) x${i.qty}`).join('; '), o.subtotal, o.shipping, o.total].map(safe).join(',')));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `menz-style-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------- events ---------- */
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('#logoutBtn')) {
      api('/api/logout', { method: 'POST' }).catch(() => {});
      state.token = null; try { localStorage.removeItem('menz_token'); } catch { /* ignore */ }
      showLogin(); return;
    }
    if (t.closest('#refreshBtn')) { refresh(false).then(() => toast('Orders refreshed')); return; }
    if (t.closest('#csvBtn')) { exportCsv(); return; }
    const f = t.closest('[data-filter]'); if (f) { state.filter = f.dataset.filter; renderFilters(); renderRows(); return; }
    const v = t.closest('[data-view]'); if (v) { openModal(Number(v.dataset.view)); return; }
    if (t.closest('[data-close]') || t.id === 'modal') closeModal();
  });
  document.addEventListener('change', (e) => {
    const s = e.target.closest('[data-status-for]');
    if (s) updateStatus(Number(s.dataset.statusFor), s.value, s);
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'orderSearch') { state.q = e.target.value; renderRows(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.openId) closeModal(); });

  start();
})();
