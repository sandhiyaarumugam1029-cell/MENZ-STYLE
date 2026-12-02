# MENZ STYLE – Men's Clothing Store

Full-stack e-commerce site: HTML + CSS + JavaScript frontend, Node.js backend, SQLite database.
Black / white / orange theme, mobile-first. No npm dependencies.

## Run it

Requires **Node.js 22.5 or newer** (uses the built-in `node:sqlite`).

```bash
cd menz-style
npm start
```

- Store: http://localhost:3000/
- Admin: http://localhost:3000/admin

The database (`data/menzstyle.db`) is created automatically on first start with 24 products
and an admin account.

**Default admin login:** `admin@menzstyle.com` / `Admin@123`
Change it before going live by setting environment variables on the *first* start:

```bash
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-strong-password' PORT=8080 npm start
```

(`npm run reset-db` deletes the database so it is re-created.)

## Features

| # | Feature | Where |
|---|---------|-------|
| 1 | Home page with fashion banner, categories, best sellers, new arrivals, winter sale | `#/` |
| 2 | Product page: gallery, price, discount, size and colour selection, quantity, stock | `#/product/:id` |
| 3 | Add to Cart and Buy Now | product page |
| 4 | Customer registration and login (scrypt-hashed passwords, 7-day sessions) | `#/register`, `#/login` |
| 5 | Checkout: name, phone, email, address, city, state, pincode (validated) | `#/checkout` |
| 6 | Place Order button (cash on delivery) | checkout |
| 7 | Customer and order details saved to SQLite (`users`, `orders`, `order_items`) | server |
| 8 | Admin dashboard: all orders, customer details, items, totals, search, CSV export | `/admin` |
| 9 | Admin updates status: Pending, Confirmed, Shipped, Delivered (history kept) | `/admin` |
| 10 | Search and category filter, plus sorting | header + `#/shop` |
| 11 | Responsive, mobile menu, black/white/orange design | everywhere |

Customers can also track their orders under **My orders**.

## Project layout

```
server.js        HTTP server + JSON API + static files
db.js            SQLite schema, seeding, password hashing
products.js      Product catalogue (edit to change products / prices)
public/          index.html, admin.html, css/, js/
data/            SQLite database (created at runtime)
```

## Notes

- Prices are in INR. Free shipping above ₹999, otherwise ₹79.
- The server recalculates every price and checks stock when an order is placed, so the
  browser cannot tamper with totals. Stock is reduced on each order.
- Product images are generated vector illustrations that recolour to the selected colour.
  To use photos instead, add an image field to `products` and swap the `img()` helper in `public/js/app.js`.
- Payment is cash on delivery only. For online payments, integrate a gateway (e.g. Razorpay)
  in `POST /api/orders`.
- Behind HTTPS in production, put the app behind a reverse proxy such as Nginx or Caddy.
