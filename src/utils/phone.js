/**
 * Normalize Indian mobile numbers to E.164 format (+91XXXXXXXXXX).
 * Also accepts valid international E.164 numbers if explicitly prefixed with +.
 */
function normalizePhone(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\s\-().]/g, '');

  // Already +91 followed by 10 Indian mobile digits (starting 6-9) or general E.164
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  if (/^0[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned.slice(1)}`;
  }
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) {
    return cleaned;
  }
  return cleaned;
}

function isValidPhone(raw) {
  const normalized = normalizePhone(raw);
  return /^\+[1-9]\d{7,14}$/.test(normalized);
}

function maskPhone(phone) {
  const normalized = normalizePhone(phone);
  if (normalized.length <= 4) return '****';
  return `${normalized.slice(0, 3)}******${normalized.slice(-4)}`;
}

module.exports = {
  normalizePhone,
  isValidPhone,
  maskPhone,
};
