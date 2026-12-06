# KaaBa Family Restaurant — Backend API & Admin Console

Single-restaurant food delivery, pickup, and bulk order backend for **KaaBa Family Restaurant**, Batlagundu, Tamil Nadu.

- **Address:** Opposite Jio Smart Point, Dindigul Main Road, Kanavaipatti, Batlagundu, Tamil Nadu 624202
- **Phones:** `+91 90258 11793`, `+91 63810 01987`
- **Hours:** Daily `12:00 PM` – `11:00 PM` (`Asia/Kolkata` / IST)
- **Currency:** INR (`₹`)

---

## Tech Stack

- **Runtime:** Node.js 20+ & Express
- **Database:** PostgreSQL + Prisma ORM (works with Supabase, Neon, or local Postgres)
- **Auth & Security:** Customer OTP JWT + Admin Role JWT (`OWNER` / `STAFF`), `bcrypt`, `zod`, `helmet`, strict `cors`, `express-rate-limit`
- **Payments:** Razorpay (UPI, Cards, Netbanking + Webhook signature verification) & Cash on Delivery (COD)
- **Messaging:** Twilio (SMS / WhatsApp) or MSG91 (Indian DLT OTP SMS)
- **Media:** Cloudinary (`POST /api/admin/upload-image`)
- **Real-time Admin Console:** Socket.IO live orders board + Web Audio buzzer + printable KOT/bill
- **Docs:** Swagger UI at `/api/docs` & Postman collection in `docs/kaaba-postman-collection.json`

---

## Folder Structure

```text
├── prisma/
│   ├── schema.prisma          # PostgreSQL models
│   ├── seed.js                # 5 categories, 12 dishes, 3 zones, coupon, owner admin
│   └── migrations/            # Initial SQL migration
├── public/admin/              # Mobile-friendly Admin & Kitchen Panel (/admin)
├── src/
│   ├── config/                # env, prisma, socket.io, razorpay, cloudinary
│   ├── controllers/           # HTTP handlers
│   ├── docs/                  # OpenAPI 3.0 spec (/api/docs)
│   ├── middleware/            # auth, role check, zod validation, rate limits, multer, errors
│   ├── routes/                # Express routers
│   ├── services/              # Order pricing, transitions, OTP, Razorpay, reports, bills
│   ├── utils/                 # IST time, phone normalization, currency math, redacted logger
│   ├── validators/            # Zod schemas
│   ├── app.js
│   └── server.js
├── tests/                     # Automated unit & API tests (node --test)
├── Dockerfile
├── render.yaml
└── .env.example
```

---

## Run Locally (Simple Commands)

### 1. Install dependencies & configure `.env`

```bash
npm install
cp .env.example .env
```

Edit `.env` and set your PostgreSQL `DATABASE_URL` (e.g. free Supabase or Neon connection string), `JWT_SECRET`, and `JWT_ADMIN_SECRET`.

### 2. Push schema & seed initial restaurant data

```bash
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed
```

This seeds:
- **5 Categories:** Biryani, Starters, Parotta and Gravy, Meals, Seafood
- **12 Dishes** with INR pricing
- **3 Delivery Zones:** Kanavaipatti, Batlagundu Town, Dindigul Main Road & Outskirts
- **Default Settings:** `12:00` to `23:00` IST, Shop Open
- **Sample Coupon:** `KAABA10` (10% off on orders ≥ ₹250)
- **Owner Admin:** `+919025811793` / password from `SEED_ADMIN_PASSWORD` (default `KaabaOwner@2026` — change immediately in production!)

### 3. Start the server

```bash
npm run dev
```

- API Base URL: `http://localhost:5000`
- Swagger API Docs: `http://localhost:5000/api/docs`
- Admin Panel: `http://localhost:5000/admin`
- Health Check: `http://localhost:5000/api/health`

### 4. Run Automated Tests

```bash
npm test
```

> **Tip for testing outside 12:00 PM – 11:00 PM IST:** Set `ENFORCE_OPERATING_HOURS=false` in `.env` during local testing, or update `openTime` / `closeTime` inside the Admin Panel under **Hours & Fees**.

---

## Connecting Your Existing Website Cart to `POST /api/orders`

Your frontend website only needs to send **IDs and quantities** — never send prices, discounts, or totals (the backend always loads authoritative prices from PostgreSQL and recalculates everything).

### Step 1: Load Menu, Shop Status, and Delivery Zones on Page Load

```js
const API = 'https://your-api.onrender.com';

const [settingsRes, menuRes, zonesRes] = await Promise.all([
  fetch(`${API}/api/settings/public`).then((r) => r.json()),
  fetch(`${API}/api/menu`).then((r) => r.json()),
  fetch(`${API}/api/delivery-zones`).then((r) => r.json()),
]);

if (!settingsRes.isCurrentlyOpenNow) {
  alert(settingsRes.closedReason);
}
```

### Step 2: Authenticate Customer via OTP

```js
// 1. Send OTP (limit: 3 per 10 min per phone)
await fetch(`${API}/api/auth/send-otp`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: '+919876543210' }),
});

// 2. Verify OTP and store JWT
const auth = await fetch(`${API}/api/auth/verify-otp`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ phone: '+919876543210', otp: '123456', name: 'Karthik' }),
}).then((r) => r.json());

localStorage.setItem('kaaba_token', auth.token);
```

### Step 3: Save Customer Delivery Address & Validate Optional Coupon

```js
const token = localStorage.getItem('kaaba_token');

// Create address (skip if orderType === 'PICKUP')
const { address } = await fetch(`${API}/api/addresses`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({
    line1: '18 Anna Nagar',
    landmark: 'Near Jio Smart Point',
    area: 'Batlagundu Town',
    pincode: '624202',
  }),
}).then((r) => r.json());

// Optional: preview coupon discount before placing order
const couponPreview = await fetch(`${API}/api/coupons/validate`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ code: 'KAABA10', subtotal: cartSubtotal }),
}).then((r) => r.json());
```

### Step 4: Submit Cart to `POST /api/orders` (COD or Online Razorpay)

```js
// Map your website cart items -> [{ menuItemId, qty }]
const payload = {
  orderType: 'DELIVERY', // 'DELIVERY' | 'PICKUP' | 'BULK'
  paymentMethod: 'ONLINE', // 'COD' | 'ONLINE'
  addressId: address.id,
  deliveryZoneId: selectedZone.id, // optional if address.area matches zone areaName
  couponCode: 'KAABA10', // optional
  notes: 'Less spicy, ring bell twice',
  items: cart.map((item) => ({
    menuItemId: item.id,
    qty: item.quantity,
  })),
};

const result = await fetch(`${API}/api/orders`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify(payload),
}).then((r) => r.json());

// If COD -> Done! Show result.order.orderNumber
// If ONLINE -> Open Razorpay Checkout using result.razorpay:
if (result.razorpay) {
  const rzp = new window.Razorpay({
    key: result.razorpay.keyId,
    amount: result.razorpay.amount, // in paise
    currency: 'INR',
    name: 'KaaBa Family Restaurant',
    description: `Order ${result.order.orderNumber}`,
    order_id: result.razorpay.razorpayOrderId,
    handler: () => {
      // Backend marks order PAID strictly via verified Razorpay webhook;
      // poll GET /api/orders/${result.order.id} until paymentStatus === 'PAID'
      window.location.href = `/order-status?id=${result.order.id}`;
    },
  });
  rzp.open();
}
```

---

## Environment Variables (`.env`)

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string (Supabase / Neon / local) |
| `JWT_SECRET` | Yes | Secret for customer JWTs |
| `JWT_ADMIN_SECRET` | Yes | Separate secret for admin JWTs |
| `CORS_ORIGINS` | Yes | Comma-separated frontend domains (e.g. `https://kaaba.in`) |
| `PORT` | No | Server port (default `5000`) |
| `TZ` | No | `Asia/Kolkata` |
| `OWNER_NOTIFY_PHONE` | No | Owner alert number (default `+919025811793`) |
| `ENFORCE_OPERATING_HOURS` | No | `true` (default) enforces `openTime`–`closeTime` IST |
| `RAZORPAY_KEY_ID` | For Online Pay | Razorpay key ID |
| `RAZORPAY_KEY_SECRET` | For Online Pay | Razorpay key secret |
| `RAZORPAY_WEBHOOK_SECRET` | For Online Pay | Webhook secret configured in Razorpay Dashboard |
| `OTP_PROVIDER` | No | `twilio`, `msg91`, or `mock` (default) |
| `TWILIO_ACCOUNT_SID` / `AUTH_TOKEN` / `PHONE_NUMBER` / `WHATSAPP_NUMBER` | For Twilio | SMS/WhatsApp credentials |
| `MSG91_AUTH_KEY` / `TEMPLATE_ID` / `SENDER_ID` | For MSG91 | DLT OTP SMS credentials |
| `CLOUDINARY_CLOUD_NAME` / `API_KEY` / `API_SECRET` | For Image Upload | Cloudinary dish image credentials |

---

## Deploying to Supabase + Render (Free Tier Ready)

### Step 1: Create PostgreSQL Database on Supabase
1. Create a free project on [Supabase](https://supabase.com).
2. Go to **Project Settings -> Database -> Connection string**.
3. Copy the **Session pooler** (port `5432`, IPv4 compatible for Render free tier) or **Direct connection** URI, replacing `[YOUR-PASSWORD]` with your DB password.

### Step 2: Deploy Backend on Render
1. Push this repository to GitHub.
2. On [Render](https://render.com), click **New -> Web Service** (or **New -> Blueprint** using `render.yaml`).
3. Select **Docker** runtime (uses the included `Dockerfile`).
4. Add environment variables from `.env.example`:
   - `NODE_ENV=production`
   - `TZ=Asia/Kolkata`
   - `DATABASE_URL=<your-supabase-uri>`
   - `CORS_ORIGINS=https://your-website-domain.com`
   - `JWT_SECRET`, `JWT_ADMIN_SECRET` (generate 32+ char random strings)
   - `SEED_ADMIN_PASSWORD=<strong-password>`
   - Razorpay, Twilio/MSG91, and Cloudinary keys
5. Set Health Check Path to `/api/health`.
6. Once deployed, open the Render Shell (or run once locally with `DATABASE_URL` pointing to Supabase) and run:
   ```bash
   npm run prisma:seed
   ```
7. Configure Razorpay Webhook in Razorpay Dashboard:
   - **URL:** `https://your-render-app.onrender.com/api/payments/razorpay/webhook`
   - **Secret:** match `RAZORPAY_WEBHOOK_SECRET`
   - **Events:** `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`
8. Access your Admin Panel at `https://your-render-app.onrender.com/admin`!

---

## Deploying to Vercel (Serverless)

If deploying to Vercel (e.g. `*.vercel.app`):
1. The repository includes [`vercel.json`](vercel.json) and [`api/index.js`](api/index.js), plus `"postinstall": "prisma generate"` and `"rhel-openssl-3.0.x"` in `prisma/schema.prisma`.
2. Add **Environment Variables** in **Vercel Project Settings -> Environment Variables**:
   - `DATABASE_URL` (use Supabase **Transaction pooler** URI with `?pgbouncer=true&connection_limit=1` or Neon pooled URI)
   - `JWT_SECRET` and `JWT_ADMIN_SECRET`
   - `CORS_ORIGINS` (your website domain and `https://your-project.vercel.app`)
   - Razorpay, Twilio/MSG91, and Cloudinary keys as needed.
3. Run database migrations & seed once from your local terminal against that `DATABASE_URL`:
   ```bash
   npx prisma migrate deploy
   npm run prisma:seed
   ```
4. **Note on Socket.IO vs Serverless:** Vercel Serverless Functions do not maintain long-lived WebSocket connections; the Admin Panel automatically switches to 10-second polling with buzzer alerts on Vercel, while Render/Railway/Docker uses instant Socket.IO push.
