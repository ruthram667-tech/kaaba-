const rateLimit = require('express-rate-limit');
const { normalizePhone } = require('../utils/phone');

function rateLimitHandler(_req, res, _next, options) {
  res.status(options.statusCode).json({
    error: {
      code: 'RATE_LIMITED',
      message: options.message,
    },
  });
}

const globalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many requests. Please slow down and try again shortly.',
  handler: rateLimitHandler,
});

// Strict limit: 3 OTPs per 10 minutes per phone number
const otpSendPhoneLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const phone = normalizePhone(req.body?.phone || '');
    return phone ? `otp_phone:${phone}` : `otp_ip:${req.ip}`;
  },
  message: 'Too many OTP requests for this phone number. Maximum 3 OTPs every 10 minutes.',
  handler: rateLimitHandler,
});

// IP-level safeguard against spraying many different phone numbers from one IP
const otpSendIpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many OTP requests from this IP. Please try again after 10 minutes.',
  handler: rateLimitHandler,
});

const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const phone = normalizePhone(req.body?.phone || '');
    return `${req.ip}:${phone || 'unknown'}`;
  },
  message: 'Too many OTP verification attempts. Please try again later.',
  handler: rateLimitHandler,
});

const adminLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const phone = normalizePhone(req.body?.phone || '');
    return `admin_login:${req.ip}:${phone || 'unknown'}`;
  },
  message: 'Too many login attempts. Please wait 15 minutes and try again.',
  handler: rateLimitHandler,
});

module.exports = {
  globalApiLimiter,
  otpSendPhoneLimiter,
  otpSendIpLimiter,
  otpVerifyLimiter,
  adminLoginLimiter,
};
