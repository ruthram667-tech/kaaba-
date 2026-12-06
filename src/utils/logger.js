const SENSITIVE_KEYS = new Set([
  'otp',
  'code',
  'codehash',
  'password',
  'passwordhash',
  'authorization',
  'token',
  'jwt',
  'jwt_secret',
  'jwt_admin_secret',
  'database_url',
  'direct_url',
  'secret',
  'signature',
  'x-razorpay-signature',
  'razorpay_signature',
  'razorpay_payment_id',
  'razorpay_key_secret',
  'razorpay_webhook_secret',
  'twilio_auth_token',
  'msg91_auth_key',
  'cloudinary_api_secret',
  'card',
  'upi',
  'vpa',
  'bank',
  'account',
  'apikey',
  'api_secret',
]);

function scrubSensitiveStrings(str) {
  if (typeof str !== 'string') return str;
  // Redact PostgreSQL connection URLs (user, password, host) if embedded in error messages or stacks
  return str
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi, 'Bearer [REDACTED]');
}

function redactValue(value, depth = 0) {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubSensitiveStrings(value);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  if (value instanceof Error) {
    return {
      name: value.name,
      message: scrubSensitiveStrings(value.message),
      code: value.code,
      stack: scrubSensitiveStrings(value.stack),
    };
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = redactValue(v, depth + 1);
      }
    }
    return clean;
  }
  return value;
}

function logInfo(message, meta) {
  const entry = {
    level: 'info',
    ts: new Date().toISOString(),
    message: scrubSensitiveStrings(message),
    ...(meta ? { meta: redactValue(meta) } : {}),
  };
  console.log(JSON.stringify(entry));
}

function logWarn(message, meta) {
  const entry = {
    level: 'warn',
    ts: new Date().toISOString(),
    message: scrubSensitiveStrings(message),
    ...(meta ? { meta: redactValue(meta) } : {}),
  };
  console.warn(JSON.stringify(entry));
}

function logError(message, errorOrMeta) {
  const entry = {
    level: 'error',
    ts: new Date().toISOString(),
    message: scrubSensitiveStrings(message),
    ...(errorOrMeta ? { detail: redactValue(errorOrMeta) } : {}),
  };
  console.error(JSON.stringify(entry));
}

module.exports = {
  scrubSensitiveStrings,
  redactValue,
  logInfo,
  logWarn,
  logError,
};
