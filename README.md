# KaaBa Family Restaurant — Backend API & Admin Console

Single-restaurant food delivery, pickup, and bulk order backend for **KaaBa Family Restaurant**, Batlagundu, Tamil Nadu.

- **Address:** Opposite Jio Smart Point, Dindigul Main Road, Kanavaipatti, Batlagundu, Tamil Nadu 624202
- **Phones:** `+91 90258 11793`, `+91 63810 01987`
- **Hours:** Daily `12:00 PM` – `11:00 PM` (`Asia/Kolkata` / IST)
- **Currency:** INR (`₹`)

---

## Tech Stack

- **Runtime:** Node.js 20+ & Express (`module.exports = app`, serverless + Docker compatible)
- **Database:** PostgreSQL + Prisma ORM (Neon or Supabase, pooled `DATABASE_URL` + direct `DIRECT_URL`)
- **Auth & Security:** Customer OTP JWT + Admin Role JWT (`OWNER` / `STAFF`), `bcryptjs`, `zod`, `helmet`, `CORS_ORIGIN`, `express-rate-limit`
- **Optional Integrations:** Razorpay (online payments), Twilio / MSG91 (OTP SMS & WhatsApp alerts), Cloudinary (dish image uploads)
- **Admin Console:** `/admin` with 10-second polling (`GET /api/admin/orders?status=NEW`) + buzzer sound (plus optional `ENABLE_SOCKETS=true` for Render/Railway)
- **API Docs:** Swagger UI at `/api/docs` & Postman collection in `docs/kaaba-postman-collection.json`

---

## Run Locally (Zero Setup Demo or PostgreSQL)

### Option 1: Instant Demo Mode (No Database Required)

```bash
npm install
npm run dev
```

Without `DATABASE_URL`, the server automatically starts in **built-in Demo Mode** pre-loaded with 5 categories, 12 dishes, 3 delivery zones, coupon `KAABA10`, sample orders, fixed demo OTP (`123456`), and Admin Panel access (`+919025811793` / `KaabaOwner@2026`).

### Option 2: With Persistent PostgreSQL (Neon / Supabase)

```bash
npm install
cp .env.example .env
# Edit .env with your DATABASE_URL, DIRECT_URL, JWT_SECRET, and JWT_ADMIN_SECRET

npm run db:migrate
npm run db:seed
npm run dev
```

Open:
- **Health Check:** `http://localhost:5000/api/health`
- **Swagger API Docs:** `http://localhost:5000/api/docs`
- **Admin Panel:** `http://localhost:5000/admin` (owner phone `+919025811793`, password from `SEED_ADMIN_PASSWORD`, default `KaabaOwner@2026`)
- **Run Tests:** `npm test`

---

## Deploy to Vercel step by step

### Quick Client Demo (No Supabase / No Env Vars Needed)
Push the repository to Vercel — with no `DATABASE_URL` set, `api/index.js` automatically runs in **in-memory Demo Mode** so `/api/health`, `/api/menu`, `/api/auth/send-otp` (`123456`), `POST /api/orders` (COD), `/api/docs`, and `/admin` work immediately.

### Full Persistent Production (When Ready for Live Orders)

1. **Create a PostgreSQL database (Neon or Supabase):**
   - **Neon:** Create a project and copy both the **Pooled connection string** (`DATABASE_URL`) and **Direct connection string** (`DIRECT_URL`).
   - **Supabase:** Go to **Project Settings → Database → Connection string** and copy the **Transaction pooler** URI (`?pgbouncer=true&connection_limit=1`) as `DATABASE_URL` and the **Direct/Session** URI as `DIRECT_URL`.
2. **Add Environment Variables in Vercel (Project Settings → Environment Variables):**
   - `DATABASE_URL` (pooled PostgreSQL connection string)
   - `DIRECT_URL` (direct PostgreSQL connection string)
   - `JWT_SECRET` (32+ random characters)
   - `JWT_ADMIN_SECRET` (different 32+ random characters)
   - `CORS_ORIGIN` (e.g. `https://your-website.com,https://kaaba-zeta.vercel.app`)
   - Optional keys if needed: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `TWILIO_*` or `MSG91_*`, `CLOUDINARY_*`, `OWNER_WHATSAPP_NUMBER`.
3. **Automatic Database Migration & Seed on Vercel:**
   - **No terminal commands needed from your computer!** Whenever `DATABASE_URL` is present in Vercel, `vercel.json` runs `npm run vercel-build` (`scripts/vercel-build.js`), which automatically executes `prisma generate`, `prisma migrate deploy`, and `node prisma/seed.js` during deployment.
   - *(The seed script uses `upsert` with no overwrite, so redeploying never duplicates data or overwrites Admin Panel edits.)*
   - *(Optional)* You can still run `npm run db:migrate` and `npm run db:seed` manually from your computer anytime if you prefer.
4. **Redeploy on Vercel:**
   - Push to GitHub or click **Redeploy** in the Vercel Dashboard.
   - Verify `https://your-project.vercel.app/api/health` returns `{ status: "ok", database: "connected", missingEnv: [] }`.

*(For Render or Railway deployments that support WebSockets, set `ENABLE_SOCKETS=true` or use the included `Dockerfile` / `render.yaml`.)*

---

## How Your Website Connects to the API

Set `CORS_ORIGIN` in `.env` / Vercel to your website domain (localhost is automatically permitted for local testing).

### 1. Load Menu on the Website

```js
const API_URL = 'https://your-backend.vercel.app';

const { categories } = await fetch(`${API_URL}/api/menu`).then((res) => res.json());
// Render categories and their available items (each dish has item.id and item.price)
```

### 2. Send Cart to `POST /api/orders`

Authenticate the customer with `POST /api/auth/send-otp` + `POST /api/auth/verify-otp` to get `token`, save a delivery address with `POST /api/addresses`, then submit only item IDs and quantities (the server calculates prices, delivery fee, and coupons from PostgreSQL):

```js
const response = await fetch(`${API_URL}/api/orders`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${customerJwt}`,
  },
  body: JSON.stringify({
    orderType: 'DELIVERY', // 'DELIVERY' | 'PICKUP' | 'BULK'
    paymentMethod: 'COD',  // 'COD' | 'ONLINE'
    addressId: selectedAddress.id,
    deliveryZoneId: selectedZone.id, // optional if address.area matches zone name
    couponCode: appliedCoupon || undefined,
    notes: orderNotes || undefined,
    items: cart.map((item) => ({
      menuItemId: item.id,
      qty: item.qty,
    })),
  }),
});

const data = await response.json();
// data.order.orderNumber -> e.g. "KB-20261206-001"
// If paymentMethod === 'ONLINE', pass data.razorpay to Razorpay Checkout
```

---

## Environment Variables (`.env.example`)

See [.env.example](.env.example) for the full list of required (`DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `JWT_ADMIN_SECRET`) and optional (`CORS_ORIGIN`, `ENABLE_SOCKETS`, `OWNER_WHATSAPP_NUMBER`, `RAZORPAY_*`, `TWILIO_*`, `MSG91_*`, `CLOUDINARY_*`) variables.
