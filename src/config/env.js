const dotenv = require('dotenv');
const { logWarn } = require('../utils/logger');

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const isVercel = Boolean(process.env.VERCEL);
const requireDatabase = process.env.REQUIRE_DATABASE === 'true';
const hasDatabase = Boolean(process.env.DATABASE_URL);
const isDemoStore = !hasDatabase && !requireDatabase;

// Check required environment variables without crashing startup
const REQUIRED_ENV_VARS = ['DATABASE_URL', 'JWT_SECRET', 'JWT_ADMIN_SECRET'];
const missingEnv = REQUIRED_ENV_VARS.filter((key) => !process.env[key]);

if (process.env.NODE_ENV !== 'test') {
  if (isDemoStore) {
    logWarn(
      'Running in built-in DEMO mode (in-memory seeded data, no Supabase/PostgreSQL needed). Set DATABASE_URL later for persistent storage.',
      { missingEnv }
    );
  } else if (missingEnv.length > 0) {
    logWarn('Missing environment variables; dependent routes will return 503 until configured', {
      missingEnv,
    });
  }
}

// Optional services: warn once and disable gracefully when keys are missing
const hasRazorpay = Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
const hasTwilio = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
const hasMsg91 = Boolean(process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID);
const hasCloudinary = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
);

if (process.env.NODE_ENV !== 'test') {
  if (!hasRazorpay) {
    logWarn('Razorpay keys missing; ONLINE payments are disabled');
  }
  if (!hasTwilio && !hasMsg91) {
    logWarn('SMS/WhatsApp keys missing; OTPs use demo code 123456 and order notifications are disabled');
  }
  if (!hasCloudinary) {
    logWarn('Cloudinary keys missing; dish image upload is disabled');
  }
}

const rawCors =
  process.env.CORS_ORIGIN ||
  process.env.CORS_ORIGINS ||
  'http://localhost:3000,http://localhost:5173';

const RESTAURANT_INFO = {
  name: 'KaaBa Family Restaurant',
  address: 'Opposite Jio Smart Point, Dindigul Main Road, Kanavaipatti, Batlagundu, Tamil Nadu 624202',
  phones: ['+91 90258 11793', '+91 63810 01987'],
  ownerNotifyPhone:
    process.env.OWNER_WHATSAPP_NUMBER ||
    process.env.OWNER_NOTIFY_PHONE ||
    '+919025811793',
  currency: 'INR',
  currencySymbol: '₹',
  timezone: 'Asia/Kolkata',
  services: ['Dine-in', 'Door Delivery', 'Bulk Orders'],
};

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  isVercel,
  requireDatabase,
  isDemoStore,
  missingEnv,
  hasDatabase,
  enableSockets: process.env.ENABLE_SOCKETS === 'true' && !isVercel,
  port: Number(process.env.PORT || 5000),
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : 1,
  corsOrigins: rawCors
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  // In zero-config demo mode (no DB), allow built-in demo signing keys so /admin & OTP work immediately;
  // when a real DB is configured in production, require explicit JWT_SECRET & JWT_ADMIN_SECRET.
  jwtSecret:
    process.env.JWT_SECRET ||
    (!isProduction || isDemoStore ? 'kaaba-demo-customer-jwt-secret-change-for-prod' : ''),
  jwtAdminSecret:
    process.env.JWT_ADMIN_SECRET ||
    (!isProduction || isDemoStore ? 'kaaba-demo-admin-jwt-secret-change-for-prod' : ''),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  jwtAdminExpiresIn: process.env.JWT_ADMIN_EXPIRES_IN || '12h',
  enforceOperatingHours: process.env.ENFORCE_OPERATING_HOURS === 'true',

  razorpay: {
    enabled: hasRazorpay,
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },

  otp: {
    provider: (process.env.OTP_PROVIDER || 'mock').toLowerCase(),
    isDemoMode:
      (process.env.OTP_PROVIDER || 'mock').toLowerCase() === 'mock' ||
      (!hasTwilio && !hasMsg91),
    demoOtp: process.env.DEMO_OTP || process.env.DEV_FIXED_OTP || '123456',
    ttlMinutes: Number(process.env.OTP_TTL_MINUTES || 10),
    maxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
    devFixedOtp: process.env.DEV_FIXED_OTP || '',
  },

  twilio: {
    enabled: hasTwilio,
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    phoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
    whatsappNumber: process.env.TWILIO_WHATSAPP_NUMBER || '',
    notifyChannel: (process.env.NOTIFY_CHANNEL || 'sms').toLowerCase(),
  },

  msg91: {
    enabled: hasMsg91,
    authKey: process.env.MSG91_AUTH_KEY || '',
    templateId: process.env.MSG91_TEMPLATE_ID || '',
    senderId: process.env.MSG91_SENDER_ID || 'KAABAR',
  },

  cloudinary: {
    enabled: hasCloudinary,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
};

module.exports = {
  env,
  RESTAURANT_INFO,
};
