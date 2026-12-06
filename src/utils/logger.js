const SENSITIVE_KEYS = new Set([
  'otp',
  'code',
  'codehash',
  'password',
  'passwordhash',
  'authorization',
  'token',
  'jwt',
  'secret',
  'signature',
  'x-razorpay-signature',
  'razorpay_signature',
  'razorpay_payment_id',
  'card',
  'upi',
  'vpa',
  'bank',
  'account',
  'apikey',
  'api_secret',
]);

function redactValue(value, depth = 0) {
  if (depth > 4 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      code: value.code,
      stack: process.env.NODE_ENV === 'production' ? undefined : value.stack,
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
    message,
    ...(meta ? { meta: redactValue(meta) } : {}),
  };
  console.log(JSON.stringify(entry));
}

function logWarn(message, meta) {
  const entry = {
    level: 'warn',
    ts: new Date().toISOString(),
    message,
    ...(meta ? { meta: redactValue(meta) } : {}),
  };
  console.warn(JSON.stringify(entry));
}

function logError(message, errorOrMeta) {
  const entry = {
    level: 'error',
    ts: new Date().toISOString(),
    message,
    ...(errorOrMeta ? { detail: redactValue(errorOrMeta) } : {}),
  };
  console.error(JSON.stringify(entry));
}

module.exports = {
  redactValue,
  logInfo,
  logWarn,
  logError,
};
