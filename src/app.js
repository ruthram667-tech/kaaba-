const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const swaggerUi = require('swagger-ui-express');

const prisma = require('./config/prisma');
const { env, RESTAURANT_INFO } = require('./config/env');
const { logInfo, logError } = require('./utils/logger');
const { globalApiLimiter } = require('./middleware/rateLimiters');
const { requireDatabase } = require('./middleware/requireDatabase');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const authRoutes = require('./routes/auth.routes');
const publicRoutes = require('./routes/public.routes');
const addressRoutes = require('./routes/address.routes');
const orderRoutes = require('./routes/order.routes');
const paymentRoutes = require('./routes/payment.routes');
const adminRoutes = require('./routes/admin.routes');
const openapiSpec = require('./docs/openapi');

const app = express();

app.set('trust proxy', env.trustProxy);

// Security headers (allow Swagger inline scripts on /api/docs and Cloudinary images on /admin)
const baseHelmet = helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com', 'https:'],
      connectSrc: ["'self'", 'ws:', 'wss:'],
    },
  },
});

const docsHelmet = helmet({
  contentSecurityPolicy: false,
});

app.use((req, res, next) => {
  if (req.path.startsWith('/api/docs')) {
    return docsHelmet(req, res, next);
  }
  return baseHelmet(req, res, next);
});

// CORS limited to CORS_ORIGIN list + localhost for local development/testing
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (env.corsOrigins.includes(origin)) return callback(null, true);
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return callback(null, true);
      }
      if (env.isDemoStore && /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-razorpay-signature'],
    credentials: true,
  })
);

// Capture exact rawBody ONLY for Razorpay webhook signature verification
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      if (req.originalUrl && req.originalUrl.startsWith('/api/payments/razorpay/webhook')) {
        req.rawBody = buf;
      }
    },
  })
);
app.use(express.urlencoded({ extended: false }));

// Safe minimal HTTP access log (never logs bodies, OTPs, auth headers, or payment payloads)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (req.path === '/api/health' || req.path === '/healthz') return;
    logInfo('HTTP request', {
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      durationMs: Date.now() - start,
    });
  });
  next();
});

// Health checks (always respond even when DB is not configured)
async function healthCheck(_req, res) {
  const time = new Date().toISOString();
  const missingEnv = ['DATABASE_URL', 'JWT_SECRET', 'JWT_ADMIN_SECRET'].filter(
    (key) => !process.env[key]
  );

  if (!process.env.DATABASE_URL) {
    if (process.env.REQUIRE_DATABASE === 'true') {
      return res.status(200).json({
        status: 'degraded',
        time,
        database: 'not configured',
        missingEnv,
      });
    }
    return res.status(200).json({
      status: 'ok',
      mode: 'demo',
      time,
      database: 'in-memory demo (no external DB needed)',
      missingEnv,
    });
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({
      status: missingEnv.length === 0 ? 'ok' : 'degraded',
      mode: 'postgres',
      time,
      database: 'connected',
      missingEnv,
    });
  } catch (err) {
    logError('Health check DB query failed', err);
    return res.status(200).json({
      status: 'degraded',
      mode: 'postgres',
      time,
      database: 'error',
      missingEnv,
    });
  }
}

app.get('/healthz', healthCheck);
app.get('/api/health', healthCheck);

// Swagger UI & OpenAPI JSON
app.get('/api/docs.json', (_req, res) => res.json(openapiSpec));
app.get('/api/docs', (req, res, next) => {
  if (!req.originalUrl.endsWith('/')) {
    return res.redirect(301, '/api/docs/');
  }
  return next();
});
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec, { explorer: true }));

// Graceful fallback for Socket.IO script when Socket.IO is disabled (e.g. Vercel serverless)
if (!env.enableSockets) {
  app.get('/socket.io/socket.io.js', (_req, res) => {
    res.type('application/javascript').send('/* Socket.IO disabled; admin panel uses 10s polling */');
  });
}

// Silence automatic browser /favicon.ico 404 log noise
app.get('/favicon.ico', (_req, res) => res.status(204).end());
app.get('/favicon.png', (_req, res) => res.status(204).end());

// Static Admin Panel
const candidateAdminDirs = [
  path.resolve(__dirname, '..', 'public', 'admin'),
  path.join(process.cwd(), 'public', 'admin'),
];
const adminStaticDir = candidateAdminDirs.find((dir) => fs.existsSync(dir)) || candidateAdminDirs[0];
app.get('/admin', (_req, res) => {
  res.sendFile(path.join(adminStaticDir, 'index.html'));
});
app.use('/admin', express.static(adminStaticDir));

app.get('/', (req, res) => {
  const payload = {
    name: RESTAURANT_INFO.name,
    address: RESTAURANT_INFO.address,
    phones: RESTAURANT_INFO.phones,
    docs: '/api/docs',
    adminPanel: '/admin',
    health: '/api/health',
  };

  if (req.headers.accept && req.headers.accept.includes('text/html')) {
    return res.type('html').send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KaaBa Family Restaurant — Backend API</title>
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #fbf6ee; color: #2b140d; display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 20px; }
    .card { max-width: 520px; width: 100%; background: #fff; border: 2px solid #c08f55; border-radius: 14px; padding: 28px; box-shadow: 0 12px 30px rgba(43,20,13,.12); }
    h1 { margin: 0 0 6px; color: #5a1f1a; font-size: 1.5rem; }
    p { margin: 0 0 16px; color: #765c53; line-height: 1.5; font-size: 0.94rem; }
    .links { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 16px; }
    a { display: block; text-align: center; padding: 11px 14px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 0.9rem; }
    .primary { background: #5a1f1a; color: #fbf6ee; }
    .gold { background: #c08f55; color: #2b140d; }
    .outline { border: 1px solid #c08f55; color: #5a1f1a; background: #fbf6ee; }
    .note { margin-top: 16px; font-size: 0.82rem; color: #765c53; background: #fbf6ee; padding: 10px 12px; border-radius: 8px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${RESTAURANT_INFO.name}</h1>
    <p>${RESTAURANT_INFO.address}<br/>Ph: ${RESTAURANT_INFO.phones.join(' | ')}</p>
    <div class="links">
      <a class="primary" href="/admin">Open Admin Panel</a>
      <a class="gold" href="/api/docs/">API Docs (Swagger)</a>
      <a class="outline" href="/api/menu">View Menu JSON</a>
      <a class="outline" href="/api/health">Health Check</a>
    </div>
    <div class="note">
      <strong>Admin Demo Login:</strong> +919025811793 / KaabaOwner@2026<br/>
      <strong>Customer Demo OTP:</strong> 123456
    </div>
  </div>
</body>
</html>`);
  }

  return res.json(payload);
});

// Rate limit all /api routes
app.use('/api', globalApiLimiter);

// Database-dependent API routes (return clean 503 if DATABASE_URL is not configured)
app.use('/api/auth', requireDatabase, authRoutes);
app.use('/api', requireDatabase, publicRoutes);
app.use('/api/addresses', requireDatabase, addressRoutes);
app.use('/api/orders', requireDatabase, orderRoutes);
app.use('/api/payments', requireDatabase, paymentRoutes);
app.use('/api/admin', requireDatabase, adminRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
