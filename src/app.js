const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const swaggerUi = require('swagger-ui-express');

const prisma = require('./config/prisma');
const { env, RESTAURANT_INFO } = require('./config/env');
const { logInfo } = require('./utils/logger');
const { globalApiLimiter } = require('./middleware/rateLimiters');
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

// Strict CORS limited to configured website domain(s)
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (env.corsOrigins.includes(origin)) return callback(null, true);
      if (!env.isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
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

// Health checks (Render / Railway / Vercel / Load balancer)
async function healthCheck(_req, res) {
  if (!process.env.DATABASE_URL) {
    return res.status(503).json({
      status: 'degraded',
      restaurant: RESTAURANT_INFO.name,
      database: 'not_configured',
      missingEnvVars: env.missingProdEnvVars,
      timestamp: new Date().toISOString(),
    });
  }
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.json({
      status: 'ok',
      restaurant: RESTAURANT_INFO.name,
      timezone: RESTAURANT_INFO.timezone,
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch {
    return res.status(503).json({
      status: 'degraded',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    });
  }
}

app.get('/healthz', healthCheck);
app.get('/api/health', healthCheck);

// Swagger UI & OpenAPI JSON
app.get('/api/docs.json', (_req, res) => res.json(openapiSpec));
const swaggerOptions = env.isVercel
  ? {
      explorer: true,
      customCssUrl: 'https://unpkg.com/swagger-ui-dist@5/swagger-ui.css',
      customJs: [
        'https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js',
        'https://unpkg.com/swagger-ui-dist@5/swagger-ui-standalone-preset.js',
      ],
    }
  : { explorer: true };
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec, swaggerOptions));

// Graceful fallback for Socket.IO client script on serverless platforms (e.g. Vercel)
if (env.isVercel) {
  app.get('/socket.io/socket.io.js', (_req, res) => {
    res.type('application/javascript').send('/* Socket.IO disabled in serverless mode */');
  });
}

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
app.get('/', (_req, res) => {
  res.json({
    name: RESTAURANT_INFO.name,
    address: RESTAURANT_INFO.address,
    phones: RESTAURANT_INFO.phones,
    docs: '/api/docs',
    adminPanel: '/admin',
    health: '/api/health',
  });
});

// Rate limit all /api routes
app.use('/api', globalApiLimiter);

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api', publicRoutes);
app.use('/api/addresses', addressRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
