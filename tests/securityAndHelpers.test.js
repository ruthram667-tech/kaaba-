const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { checkShopAvailability } = require('../src/services/settings.service');
const { verifyRazorpayWebhookSignature } = require('../src/services/payment.service');
const { aggregateOrdersReport } = require('../src/services/report.service');
const { normalizePhone, isValidPhone } = require('../src/utils/phone');
const { redactValue } = require('../src/utils/logger');

test('checkShopAvailability respects master toggle, acceptingOrders, and IST operating hours', () => {
  const baseSettings = {
    isShopOpen: true,
    acceptingOrders: true,
    openTime: '12:00',
    closeTime: '23:00',
    defaultDeliveryFee: 30,
  };

  // 14:30 IST -> 09:00 UTC
  const openInstant = new Date('2026-12-06T09:00:00.000Z');
  assert.equal(checkShopAvailability(baseSettings, openInstant, true).open, true);

  // 10:00 IST -> 04:30 UTC (before 12:00 PM)
  const closedMorning = new Date('2026-12-06T04:30:00.000Z');
  assert.equal(checkShopAvailability(baseSettings, closedMorning, true).open, false);

  // Master switch closed even during open hours
  assert.equal(
    checkShopAvailability({ ...baseSettings, isShopOpen: false }, openInstant, true).open,
    false
  );

  // Accepting orders paused
  assert.equal(
    checkShopAvailability({ ...baseSettings, acceptingOrders: false }, openInstant, true).open,
    false
  );
});

test('verifyRazorpayWebhookSignature performs timing-safe HMAC-SHA256 validation', () => {
  const secret = 'test_webhook_secret_123';
  const payload = Buffer.from(JSON.stringify({ event: 'payment.captured', id: 'evt_1' }), 'utf8');
  const validSignature = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  assert.equal(verifyRazorpayWebhookSignature(payload, validSignature, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(payload, 'bad_signature', secret), false);
  assert.equal(verifyRazorpayWebhookSignature(Buffer.from('{"tampered":true}'), validSignature, secret), false);
  assert.equal(verifyRazorpayWebhookSignature(payload, '', secret), false);
});

test('phone normalization handles Indian formats cleanly', () => {
  assert.equal(normalizePhone('9025811793'), '+919025811793');
  assert.equal(normalizePhone('09025811793'), '+919025811793');
  assert.equal(normalizePhone('+91 90258 11793'), '+919025811793');
  assert.equal(isValidPhone('6381001987'), true);
  assert.equal(isValidPhone('12345'), false);
});

test('logger redacts OTPs, passwords, tokens, DB URLs, and payment details', () => {
  const redacted = redactValue({
    phone: '+919025811793',
    otp: '654321',
    password: 'secret-password',
    razorpay_signature: 'sig_abc',
    upi: 'user@okaxis',
    database_url: 'postgresql://postgres:supersecret@db.example.com:5432/kaaba',
    errMsg: 'Failed connecting to postgresql://postgres:supersecret@db.example.com:5432/kaaba',
    nested: { authorization: 'Bearer abc.def' },
  });

  assert.equal(redacted.phone, '+919025811793');
  assert.equal(redacted.otp, '[REDACTED]');
  assert.equal(redacted.password, '[REDACTED]');
  assert.equal(redacted.razorpay_signature, '[REDACTED]');
  assert.equal(redacted.upi, '[REDACTED]');
  assert.equal(redacted.database_url, '[REDACTED]');
  assert.equal(redacted.errMsg, 'Failed connecting to postgresql://[REDACTED]');
  assert.equal(redacted.nested.authorization, '[REDACTED]');
});

test('aggregateOrdersReport computes revenue, COD vs Online, and top dishes excluding cancelled orders', () => {
  const report = aggregateOrdersReport(
    [
      {
        status: 'DELIVERED',
        orderType: 'DELIVERY',
        paymentMethod: 'COD',
        paymentStatus: 'PENDING',
        total: 460,
        discount: 0,
        deliveryFee: 20,
        items: [{ nameSnapshot: 'Chicken Dum Biryani', priceSnapshot: 220, qty: 2 }],
      },
      {
        status: 'PREPARING',
        orderType: 'PICKUP',
        paymentMethod: 'ONLINE',
        paymentStatus: 'PAID',
        total: 190,
        discount: 10,
        deliveryFee: 0,
        items: [
          { nameSnapshot: 'Chicken 65', priceSnapshot: 190, qty: 1 },
          { nameSnapshot: 'Chicken Dum Biryani', priceSnapshot: 220, qty: 1 },
        ],
      },
      {
        status: 'CANCELLED',
        orderType: 'DELIVERY',
        paymentMethod: 'COD',
        paymentStatus: 'PENDING',
        total: 500,
        discount: 0,
        deliveryFee: 20,
        items: [{ nameSnapshot: 'Mutton Dum Biryani', priceSnapshot: 310, qty: 1 }],
      },
    ],
    { period: 'daily', date: '2026-12-06' }
  );

  assert.equal(report.totalOrders, 2);
  assert.equal(report.cancelledOrders, 1);
  assert.equal(report.revenue, 650);
  assert.equal(report.paymentBreakdown.COD.count, 1);
  assert.equal(report.paymentBreakdown.COD.total, 460);
  assert.equal(report.paymentBreakdown.ONLINE.count, 1);
  assert.equal(report.paymentBreakdown.ONLINE.paidTotal, 190);
  assert.equal(report.topDishes[0].name, 'Chicken Dum Biryani');
  assert.equal(report.topDishes[0].qty, 3);
});
