'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { db, hashPassword, verifyPassword } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const STATUSES = ['Pending', 'Confirmed', 'Shipped', 'Delivered'];
const CATEGORIES = ['tshirts', 'shirts', 'jeans', 'pants', 'hoodies'];
const FREE_SHIPPING_ABOVE = 999;
const SHIPPING_FEE = 79;
const SESSION_DAYS = 7;

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---------- helpers ----------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
    "font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > 100 * 1024) { reject(new HttpError(413, 'Request body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'Invalid JSON body')); }
    });
    req.on('error', reject);
  });
}

function text(v, label, min, max) {
  if (typeof v !== 'string') throw new HttpError(400, `${label} is required`);
  const s = v.trim().replace(/\s+/g, ' ');
  if (s.length < min) throw new HttpError(400, `${label} must be at least ${min} characters`);
  if (s.length > max) throw new HttpError(400, `${label} must be at most ${max} characters`);
  return s;
}
const isPhone = (v) => /^[6-9]\d{9}$/.test(v);
const isPincode = (v) => /^[1-9]\d{5}$/.test(v);
const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 120;

function publicUser(u) { return { id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role }; }

function productOut(p) {
  return { ...p, colors: JSON.parse(p.colors), sizes: JSON.parse(p.sizes), featured: !!p.featured,
    discount: Math.round(((p.mrp - p.price) / p.mrp) * 100) };
}

// ---------- auth ----------
function getUser(req) {
  const h = req.headers.authorization || '';
  const m = /^Bearer ([a-f0-9]{64})$/.exec(h);
  if (!m) return null;
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
                          WHERE s.token = ? AND s.expires_at > datetime('now')`).get(m[1]);
  return row || null;
}
function requireUser(ctx) { if (!ctx.user) throw new HttpError(401, 'Please log in to continue'); return ctx.user; }
function requireAdmin(ctx) {
  const u = requireUser(ctx);
  if (u.role !== 'admin') throw new HttpError(403, 'Admin access required');
  return u;
}
function startSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare(`INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', ?))`)
    .run(token, userId, `+${SESSION_DAYS} days`);
  return token;
}

// naive in-memory throttle for login / register
const attempts = new Map();
function throttle(key, limit = 10, windowMs = 15 * 60 * 1000) {
  const now = Date.now();
  const rec = attempts.get(key);
  if (!rec || rec.reset < now) { attempts.set(key, { n: 1, reset: now + windowMs }); return; }
  rec.n++;
  if (rec.n > limit) throw new HttpError(429, 'Too many attempts. Please try again in a few minutes.');
}
setInterval(() => { const now = Date.now(); for (const [k, v] of attempts) if (v.reset < now) attempts.delete(k); }, 10 * 60 * 1000).unref();

// ---------- orders ----------
function orderWithItems(id) {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!order) return null;
  order.items = db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(id);
  order.history = db.prepare('SELECT status, changed_at FROM order_status_history WHERE order_id = ? ORDER BY id').all(id);
  return order;
}

function createOrder(user, body) {
  const name = text(body.name, 'Full name', 2, 80);
  const phone = String(body.phone || '').replace(/\s+/g, '');
  if (!isPhone(phone)) throw new HttpError(400, 'Enter a valid 10-digit Indian mobile number');
  const email = String(body.email || user.email).trim().toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  const address = text(body.address, 'Address', 10, 300);
  const city = text(body.city, 'City', 2, 60);
  const state = text(body.state, 'State', 2, 60);
  const pincode = String(body.pincode || '').trim();
  if (!isPincode(pincode)) throw new HttpError(400, 'Enter a valid 6-digit pincode');

  const items = body.items;
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'Your cart is empty');
  if (items.length > 30) throw new HttpError(400, 'Too many items in one order');

  db.exec('BEGIN IMMEDIATE');
  try {
    const getProduct = db.prepare('SELECT * FROM products WHERE id = ?');
    const need = new Map(); // product_id -> qty (to check stock across lines)
    const lines = [];
    let subtotal = 0;

    for (const it of items) {
      const pid = Number(it.productId);
      const qty = Number(it.qty);
      if (!Number.isInteger(pid) || !Number.isInteger(qty) || qty < 1 || qty > 10)
        throw new HttpError(400, 'Invalid item in cart');
      const p = getProduct.get(pid);
      if (!p) throw new HttpError(400, 'A product in your cart is no longer available');
      const colors = JSON.parse(p.colors);
      const sizes = JSON.parse(p.sizes);
      const color = colors.find((c) => c.name === it.color);
      if (!color) throw new HttpError(400, `Invalid colour selected for ${p.name}`);
      if (!sizes.includes(String(it.size))) throw new HttpError(400, `Invalid size selected for ${p.name}`);
      need.set(pid, (need.get(pid) || 0) + qty);
      if (need.get(pid) > p.stock) throw new HttpError(409, `Sorry, only ${p.stock} left in stock for ${p.name}`);
      subtotal += p.price * qty;
      lines.push({ p, color, size: String(it.size), qty });
    }

    const shipping = subtotal >= FREE_SHIPPING_ABOVE ? 0 : SHIPPING_FEE;
    const total = subtotal + shipping;

    const r = db.prepare(`INSERT INTO orders
      (user_id, customer_name, phone, email, address, city, state, pincode, payment_method, subtotal, shipping, total, status)
      VALUES (?,?,?,?,?,?,?,?, 'COD', ?,?,?, 'Pending')`)
      .run(user.id, name, phone, email, address, city, state, pincode, subtotal, shipping, total);
    const orderId = Number(r.lastInsertRowid);
    db.prepare('UPDATE orders SET order_number = ? WHERE id = ?').run('MZ' + (10000 + orderId), orderId);

    const insItem = db.prepare(`INSERT INTO order_items (order_id, product_id, name, category, size, color, color_hex, qty, price)
                                VALUES (?,?,?,?,?,?,?,?,?)`);
    const dec = db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?');
    for (const l of lines) {
      insItem.run(orderId, l.p.id, l.p.name, l.p.category, l.size, l.color.name, l.color.hex, l.qty, l.p.price);
      dec.run(l.qty, l.p.id);
    }
    db.prepare('INSERT INTO order_status_history (order_id, status, changed_by) VALUES (?, ?, ?)').run(orderId, 'Pending', user.id);
    db.exec('COMMIT');
    return orderWithItems(orderId);
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw e;
  }
}

// ---------- routes ----------
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

route('GET', '/api/health', () => ({ ok: true, time: new Date().toISOString() }));

route('GET', '/api/config', () => ({ freeShippingAbove: FREE_SHIPPING_ABOVE, shippingFee: SHIPPING_FEE, statuses: STATUSES }));

route('GET', '/api/products', ({ query }) => {
  const where = [];
  const args = [];
  const cat = query.get('category');
  if (cat) {
    if (!CATEGORIES.includes(cat)) throw new HttpError(400, 'Unknown category');
    where.push('category = ?'); args.push(cat);
  }
  const q = (query.get('q') || '').trim().slice(0, 60);
  if (q) {
    const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
    where.push("(name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR category LIKE ? ESCAPE '\\' OR colors LIKE ? ESCAPE '\\')");
    args.push(like, like, like, like);
  }
  if (query.get('featured') === '1') where.push('featured = 1');
  const sorts = { price_asc: 'price ASC', price_desc: 'price DESC', popular: 'reviews DESC', rating: 'rating DESC', newest: 'id DESC' };
  const order = sorts[query.get('sort')] || 'id ASC';
  let limit = Number(query.get('limit')) || 100;
  limit = Math.min(Math.max(limit, 1), 100);
  const rows = db.prepare(`SELECT * FROM products ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT ?`).all(...args, limit);
  return { products: rows.map(productOut) };
});

route('GET', '/api/products/:id', ({ params }) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(params.id));
  if (!p) throw new HttpError(404, 'Product not found');
  const related = db.prepare('SELECT * FROM products WHERE category = ? AND id != ? ORDER BY reviews DESC LIMIT 4').all(p.category, p.id);
  return { product: productOut(p), related: related.map(productOut) };
});

route('POST', '/api/register', ({ body, ip }) => {
  throttle('reg:' + ip, 20);
  const name = text(body.name, 'Name', 2, 60);
  const email = String(body.email || '').trim().toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  const phone = String(body.phone || '').replace(/\s+/g, '');
  if (!isPhone(phone)) throw new HttpError(400, 'Enter a valid 10-digit Indian mobile number');
  const password = String(body.password || '');
  if (password.length < 6 || password.length > 100) throw new HttpError(400, 'Password must be 6 to 100 characters');
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) throw new HttpError(409, 'An account with this email already exists');
  const { salt, hash } = hashPassword(password);
  const r = db.prepare('INSERT INTO users (name, email, phone, password_hash, salt) VALUES (?,?,?,?,?)').run(name, email, phone, hash, salt);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(r.lastInsertRowid));
  return { status: 201, data: { token: startSession(user.id), user: publicUser(user) } };
});

route('POST', '/api/login', ({ body, ip }) => {
  const email = String(body.email || '').trim().toLowerCase();
  throttle(`login:${ip}:${email}`, 10);
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const ok = user && verifyPassword(String(body.password || ''), user.salt, user.password_hash);
  if (!ok) throw new HttpError(401, 'Incorrect email or password');
  return { token: startSession(user.id), user: publicUser(user) };
});

route('POST', '/api/logout', (ctx) => {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(ctx.req.headers.authorization || '');
  if (m) db.prepare('DELETE FROM sessions WHERE token = ?').run(m[1]);
  return { ok: true };
});

route('GET', '/api/me', (ctx) => ({ user: ctx.user ? publicUser(ctx.user) : null }));

route('POST', '/api/orders', (ctx) => {
  const user = requireUser(ctx);
  throttle('order:' + user.id, 30);
  return { status: 201, data: { order: createOrder(user, ctx.body) } };
});

route('GET', '/api/orders/mine', (ctx) => {
  const user = requireUser(ctx);
  const rows = db.prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 100').all(user.id);
  return { orders: rows.map((r) => orderWithItems(r.id)) };
});

route('GET', '/api/orders/:id', (ctx) => {
  const user = requireUser(ctx);
  const order = orderWithItems(Number(ctx.params.id));
  if (!order || (order.user_id !== user.id && user.role !== 'admin')) throw new HttpError(404, 'Order not found');
  return { order };
});

// ---- admin ----
route('GET', '/api/admin/orders', (ctx) => {
  requireAdmin(ctx);
  const status = ctx.query.get('status');
  const rows = status && STATUSES.includes(status)
    ? db.prepare('SELECT id FROM orders WHERE status = ? ORDER BY id DESC LIMIT 1000').all(status)
    : db.prepare('SELECT id FROM orders ORDER BY id DESC LIMIT 1000').all();
  return { orders: rows.map((r) => orderWithItems(r.id)) };
});

route('GET', '/api/admin/stats', (ctx) => {
  requireAdmin(ctx);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all()) counts[r.status] = r.n;
  const rev = db.prepare('SELECT COALESCE(SUM(total),0) AS revenue, COUNT(*) AS orders FROM orders').get();
  const customers = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'customer'").get().n;
  const units = db.prepare('SELECT COALESCE(SUM(qty),0) AS n FROM order_items').get().n;
  const delivered = db.prepare("SELECT COALESCE(SUM(total),0) AS n FROM orders WHERE status = 'Delivered'").get().n;
  return { counts, revenue: rev.revenue, delivered, orders: rev.orders, customers, units };
});

route('PATCH', '/api/admin/orders/:id/status', (ctx) => {
  const admin = requireAdmin(ctx);
  const status = ctx.body.status;
  if (!STATUSES.includes(status)) throw new HttpError(400, 'Status must be one of: ' + STATUSES.join(', '));
  const id = Number(ctx.params.id);
  const existing = db.prepare('SELECT status FROM orders WHERE id = ?').get(id);
  if (!existing) throw new HttpError(404, 'Order not found');
  if (existing.status !== status) {
    db.exec('BEGIN');
    try {
      db.prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);
      db.prepare('INSERT INTO order_status_history (order_id, status, changed_by) VALUES (?,?,?)').run(id, status, admin.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  return { order: orderWithItems(id) };
});

// ---------- static files ----------
function serveStatic(req, res, pathname) {
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/admin' || pathname === '/admin/') pathname = '/admin.html';
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { res.writeHead(400, SECURITY_HEADERS); return res.end('Bad request'); }
  const file = path.normalize(path.join(PUBLIC_DIR, decoded));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403, SECURITY_HEADERS); return res.end('Forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      return res.end('Not found');
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-cache',
      ...SECURITY_HEADERS,
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

// ---------- server ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  try {
    if (pathname.startsWith('/api/')) {
      const r = routes.find((x) => x.method === req.method && x.re.test(pathname));
      if (!r) {
        if (routes.some((x) => x.re.test(pathname))) throw new HttpError(405, 'Method not allowed');
        throw new HttpError(404, 'API route not found');
      }
      const m = r.re.exec(pathname);
      const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
      const body = ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readBody(req) : {};
      const ctx = { req, res, params, query: url.searchParams, body, user: getUser(req), ip: req.socket.remoteAddress || 'unknown' };
      const out = r.handler(ctx);
      if (out && out.status && out.data) return sendJSON(res, out.status, out.data);
      return sendJSON(res, 200, out);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
    serveStatic(req, res, pathname);
  } catch (e) {
    if (e instanceof HttpError) return sendJSON(res, e.status, { error: e.message });
    console.error(e);
    sendJSON(res, 500, { error: 'Something went wrong on our side. Please try again.' });
  }
});

// purge expired sessions periodically
setInterval(() => { try { db.exec("DELETE FROM sessions WHERE expires_at <= datetime('now')"); } catch { /* ignore */ } }, 60 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log(`\nMENZ STYLE is running:`);
  console.log(`  Store : http://localhost:${PORT}/`);
  console.log(`  Admin : http://localhost:${PORT}/admin`);
});
