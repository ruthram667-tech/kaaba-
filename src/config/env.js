const dotenv = require('dotenv');

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';

const missingProdEnvVars = isProduction
  ? ['DATABASE_URL', 'JWT_SECRET', 'JWT_ADMIN_SECRET'].filter((key) => !process.env[key])
  : [];

if (missingProdEnvVars.length > 0) {
  console.error(
    JSON.stringify({
      level: 'error',
      ts: new Date().toISOString(),
      message: `Missing required environment variables in production: ${missingProdEnvVars.join(', ')}`,
    })
  );
}

const RESTAURANT_INFO = {
  name: 'KaaBa Family Restaurant',
  address: 'Opposite Jio Smart Point, Dindigul Main Road, Kanavaipatti, Batlagundu, Tamil Nadu 624202',
  phones: ['+91 90258 11793', '+91 63810 01987'],
  ownerNotifyPhone: process.env.OWNER_NOTIFY_PHONE || '+919025811793',
  currency: 'INR',
  currencySymbol: '₹',
  timezone: 'Asia/Kolkata',
  services: ['Dine-in', 'Door Delivery', 'Bulk Orders'],
};

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction,
  isVercel: Boolean(process.env.VERCEL),
  missingProdEnvVars,
  port: Number(process.env.PORT || 5000),
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : 1,
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret: process.env.JWT_SECRET || (isProduction ? '' : 'dev-customer-jwt-secret-change-in-prod'),
  jwtAdminSecret:
    process.env.JWT_ADMIN_SECRET || (isProduction ? '' : 'dev-admin-jwt-secret-change-in-prod'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  jwtAdminExpiresIn: process.env.JWT_ADMIN_EXPIRES_IN || '12h',
  enforceOperatingHours: process.env.ENFORCE_OPERATING_HOURS !== 'false',

  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },

  otp: {
    provider: (process.env.OTP_PROVIDER || 'mock').toLowerCase(),
    ttlMinutes: Number(process.env.OTP_TTL_MINUTES || 10),
    maxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
    devFixedOtp: process.env.DEV_FIXED_OTP || '',
  },

  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID || '',
    authToken: process.env.TWILIO_AUTH_TOKEN || '',
    phoneNumber: process.env.TWILIO_PHONE_NUMBER || '',
    whatsappNumber: process.env.TWILIO_WHATSAPP_NUMBER || '',
    notifyChannel: (process.env.NOTIFY_CHANNEL || 'sms').toLowerCase(),
  },

  msg91: {
    authKey: process.env.MSG91_AUTH_KEY || '',
    templateId: process.env.MSG91_TEMPLATE_ID || '',
    senderId: process.env.MSG91_SENDER_ID || 'KAABAR',
  },

  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
  },
};

module.exports = {
  env,
  RESTAURANT_INFO,
};
