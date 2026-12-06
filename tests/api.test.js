const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');
const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_for_api_suite';
process.env.ENFORCE_OPERATING_HOURS = 'false';

const prisma = require('../src/config/prisma');
const { env } = require('../src/config/env');
const app = require('../src/app');

test('GET /api/docs.json serves OpenAPI spec and GET /admin/ serves Admin UI', async () => {
  const docsRes = await request(app).get('/api/docs.json');
  assert.equal(docsRes.status, 200);
  assert.equal(docsRes.body.info.title, 'KaaBa Family Restaurant API');

  const adminRes = await request(app).get('/admin/');
  assert.equal(adminRes.status, 200);
  assert.match(adminRes.text, /KaaBa Family Restaurant/);
});

test('POST /api/auth/send-otp validates phone and enforces 3 requests per 10 mins per phone', async () => {
  const originalTransaction = prisma.$transaction;
  prisma.$transaction = async () => [{ count: 0 }, { id: 'otp-1' }];

  try {
    const badRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: '123' });
    assert.equal(badRes.status, 400);

    const testPhone = '+919999988888';
    for (let i = 1; i <= 3; i++) {
      const okRes = await request(app)
        .post('/api/auth/send-otp')
        .send({ phone: testPhone });
      assert.equal(okRes.status, 200, `Attempt ${i} should succeed`);
    }

    // 4th attempt within 10 minutes must be rate-limited
    const limitedRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: '9999988888' }); // same phone without +91 must still hit same rate limit bucket!
    assert.equal(limitedRes.status, 429);
    assert.equal(limitedRes.body.error.code, 'RATE_LIMITED');
  } finally {
    prisma.$transaction = originalTransaction;
  }
});

test('Role enforcement: customer JWT cannot access admin routes', async () => {
  const origUserFind = prisma.user.findUnique;
  const origAdminFind = prisma.admin.findUnique;

  prisma.user.findUnique = async () => ({
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Customer',
    phone: '+919876543210',
  });
  prisma.admin.findUnique = async () => null;

  try {
    const customerToken = jwt.sign(
      { sub: '11111111-1111-4111-8111-111111111111', phone: '+919876543210', tokenType: 'customer' },
      env.jwtSecret
    );

    const res = await request(app)
      .get('/api/admin/orders')
      .set('Authorization', `Bearer ${customerToken}`);
    assert.equal(res.status, 401);

    // Also test STAFF admin blocked from OWNER-only route PATCH /api/admin/settings
    prisma.admin.findUnique = async () => ({
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Staff',
      phone: '+919000000001',
      role: 'STAFF',
    });
    const staffToken = jwt.sign(
      { sub: '22222222-2222-4222-8222-222222222222', role: 'STAFF', tokenType: 'admin' },
      env.jwtAdminSecret
    );

    const forbiddenRes = await request(app)
      .patch('/api/admin/settings')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ isShopOpen: false });
    assert.equal(forbiddenRes.status, 403);
    assert.equal(forbiddenRes.body.error.code, 'FORBIDDEN');
  } finally {
    prisma.user.findUnique = origUserFind;
    prisma.admin.findUnique = origAdminFind;
  }
});

test('POST /api/payments/razorpay/webhook verifies HMAC signature and marks order PAID', async () => {
  const origOrderFind = prisma.order.findUnique;
  const origOrderUpdate = prisma.order.update;

  let updatedArgs = null;
  prisma.order.findUnique = async ({ where }) => {
    if (where.razorpayOrderId === 'order_rzp_123') {
      return {
        id: '33333333-3333-4333-8333-333333333333',
        orderNumber: 'KB-20261206-001',
        total: 240,
        paymentStatus: 'PENDING',
      };
    }
    return null;
  };
  prisma.order.update = async (args) => {
    updatedArgs = args;
    return { ...args.data, id: args.where.id, orderNumber: 'KB-20261206-001' };
  };

  try {
    const bodyObj = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_999',
            order_id: 'order_rzp_123',
            amount: 24000,
          },
        },
      },
    };
    const raw = JSON.stringify(bodyObj);
    const sig = crypto
      .createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET)
      .update(raw)
      .digest('hex');

    // Invalid signature rejected
    const badRes = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'wrong_sig')
      .send(raw);
    assert.equal(badRes.status, 400);

    // Valid signature marks PAID
    const okRes = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', sig)
      .send(raw);
    assert.equal(okRes.status, 200);
    assert.equal(okRes.body.paymentStatus, 'PAID');
    assert.equal(updatedArgs.data.paymentStatus, 'PAID');
  } finally {
    prisma.order.findUnique = origOrderFind;
    prisma.order.update = origOrderUpdate;
  }
});
