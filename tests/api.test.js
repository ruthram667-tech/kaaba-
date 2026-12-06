const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const jwt = require('jsonwebtoken');
const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://user:pass@localhost:5432/kaaba_test';
process.env.DIRECT_URL = 'postgresql://user:pass@localhost:5432/kaaba_test';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test_webhook_secret_for_api_suite';
process.env.ENFORCE_OPERATING_HOURS = 'false';

const prisma = require('../src/config/prisma');
const { env } = require('../src/config/env');
const app = require('../src/app');

test('GET /api/docs/, /api/docs.json, /admin, and 404 JSON handler work cleanly', async () => {
  const docsJsonRes = await request(app).get('/api/docs.json');
  assert.equal(docsJsonRes.status, 200);
  assert.equal(docsJsonRes.body.info.title, 'KaaBa Family Restaurant API');

  const docsRedirectRes = await request(app).get('/api/docs');
  assert.equal(docsRedirectRes.status, 301);
  assert.equal(docsRedirectRes.headers.location, '/api/docs/');

  const docsHtmlRes = await request(app).get('/api/docs/');
  assert.equal(docsHtmlRes.status, 200);
  assert.match(docsHtmlRes.text, /Swagger UI/i);

  const adminRes = await request(app).get('/admin/');
  assert.equal(adminRes.status, 200);
  assert.match(adminRes.text, /KaaBa Family Restaurant/);

  const siteHtmlRes = await request(app).get('/').set('Accept', 'text/html');
  assert.equal(siteHtmlRes.status, 200);
  assert.match(siteHtmlRes.text, /Batlagundu/);
  assert.match(siteHtmlRes.text, /hero-platter\.png/);

  const siteHeroBgRes = await request(app).get('/site/images/hero-bg.jpg');
  assert.equal(siteHeroBgRes.status, 200);

  const siteHeroPlatterRes = await request(app).get('/site/images/hero-platter.png');
  assert.equal(siteHeroPlatterRes.status, 200);

  const dishImgRes = await request(app).get('/site/images/dishes/chicken-biryani.jpg');
  assert.equal(dishImgRes.status, 200);
  assert.match(dishImgRes.headers['content-type'], /image\/jpeg/i);

  for (const svc of ['dine-in', 'delivery', 'catering']) {
    const svcRes = await request(app).get(`/site/images/services/${svc}.jpg`);
    assert.equal(svcRes.status, 200);
    assert.match(svcRes.headers['content-type'], /image\/jpeg/i);
  }

  const siteJsRes = await request(app).get('/site/app.js');
  assert.equal(siteJsRes.status, 200);

  const siteCssRes = await request(app).get('/site/style.css');
  assert.equal(siteCssRes.status, 200);

  const rootJsonRes = await request(app).get('/?format=json');
  assert.equal(rootJsonRes.status, 200);
  assert.equal(rootJsonRes.body.name, 'KaaBa Family Restaurant');

  const notFoundRes = await request(app).get('/api/does-not-exist');
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.body.error, 'Route not found');
  assert.equal(notFoundRes.body.path, '/api/does-not-exist');
});

test('GET /api/menu returns categories and available dishes when DB responds', async () => {
  const origCategoryFindMany = prisma.category.findMany;
  prisma.category.findMany = async () => [
    {
      id: 'cat-1',
      name: 'Biryani',
      sortOrder: 1,
      items: [
        {
          id: 'item-1',
          name: 'Chicken Dum Biryani',
          price: 220,
          isAvailable: true,
        },
      ],
    },
  ];

  try {
    const res = await request(app).get('/api/menu');
    assert.equal(res.status, 200);
    assert.equal(res.body.categories.length, 1);
    assert.equal(res.body.categories[0].name, 'Biryani');
  } finally {
    prisma.category.findMany = origCategoryFindMany;
  }
});

test('POST /api/auth/send-otp validates phone and enforces 3 requests per 10 mins per phone', async () => {
  const originalTransaction = prisma.$transaction;
  prisma.$transaction = async () => [{ count: 0 }, { id: 'otp-1' }];

  try {
    const badRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: '123' });
    assert.equal(badRes.status, 400);
    assert.equal(typeof badRes.body.error, 'string');

    const testPhone = '+919999988888';
    for (let i = 1; i <= 3; i++) {
      const okRes = await request(app)
        .post('/api/auth/send-otp')
        .send({ phone: testPhone });
      assert.equal(okRes.status, 200, `Attempt ${i} should succeed`);
      assert.equal(okRes.body.demoMode, true);
      assert.equal(okRes.body.demoOtp, '123456');
    }

    // 4th attempt within 10 minutes must be rate-limited
    const limitedRes = await request(app)
      .post('/api/auth/send-otp')
      .send({ phone: '9999988888' });
    assert.equal(limitedRes.status, 429);
    assert.equal(limitedRes.body.code, 'RATE_LIMITED');
    assert.equal(typeof limitedRes.body.error, 'string');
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

    // STAFF admin blocked from OWNER-only route PATCH /api/admin/settings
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
    assert.equal(forbiddenRes.body.code, 'FORBIDDEN');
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

    const badRes = await request(app)
      .post('/api/payments/razorpay/webhook')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', 'wrong_sig')
      .send(raw);
    assert.equal(badRes.status, 400);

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

test('POST /api/orders creates COD order using DB prices, PATCH status enforces transitions, and GET bill renders HTML', async () => {
  const userId = '44444444-4444-4444-8444-444444444444';
  const adminId = '55555555-5555-4555-8555-555555555555';
  const addressId = '66666666-6666-4666-8666-666666666666';
  const zoneId = '77777777-7777-4777-8777-777777777777';
  const itemId = '88888888-8888-4888-8888-888888888888';
  const orderId = '99999999-9999-4999-8999-999999999999';

  const orig = {
    userFind: prisma.user.findUnique,
    adminFind: prisma.admin.findUnique,
    settingFindMany: prisma.setting.findMany,
    addressFind: prisma.address.findUnique,
    zoneFind: prisma.deliveryZone.findUnique,
    menuFindMany: prisma.menuItem.findMany,
    tx: prisma.$transaction,
    orderFind: prisma.order.findUnique,
    orderUpdate: prisma.order.update,
  };

  const createdOrder = {
    id: orderId,
    orderNumber: 'KB-20261206-001',
    userId,
    addressId,
    deliveryZoneId: zoneId,
    status: 'NEW',
    orderType: 'DELIVERY',
    subtotal: 440,
    deliveryFee: 20,
    discount: 0,
    total: 460,
    couponCode: null,
    paymentMethod: 'COD',
    paymentStatus: 'PENDING',
    addressSnapshot: {
      line1: '12 Main Rd',
      landmark: 'Near Jio Smart Point',
      area: 'Batlagundu Town',
      pincode: '624202',
    },
    notes: 'Extra raita',
    createdAt: new Date('2026-12-06T12:00:00Z'),
    user: { id: userId, name: 'Arun', phone: '+919876543210' },
    address: null,
    deliveryZone: { id: zoneId, areaName: 'Batlagundu Town' },
    items: [
      {
        id: 'oi-1',
        menuItemId: itemId,
        nameSnapshot: 'KaaBa Special Chicken Dum Biryani',
        priceSnapshot: 220,
        qty: 2,
      },
    ],
  };

  prisma.user.findUnique = async () => ({ id: userId, name: 'Arun', phone: '+919876543210' });
  prisma.admin.findUnique = async () => ({ id: adminId, name: 'Owner', phone: '+919025811793', role: 'OWNER' });
  prisma.setting.findMany = async () => [
    { key: 'isShopOpen', value: 'true' },
    { key: 'acceptingOrders', value: 'true' },
    { key: 'openTime', value: '12:00' },
    { key: 'closeTime', value: '23:00' },
    { key: 'defaultDeliveryFee', value: '30' },
  ];
  prisma.address.findUnique = async () => ({
    id: addressId,
    userId,
    line1: '12 Main Rd',
    landmark: 'Near Jio Smart Point',
    area: 'Batlagundu Town',
    pincode: '624202',
  });
  prisma.deliveryZone.findUnique = async () => ({
    id: zoneId,
    areaName: 'Batlagundu Town',
    deliveryFee: 20,
    minOrder: 150,
    isActive: true,
  });
  prisma.menuItem.findMany = async () => [
    {
      id: itemId,
      name: 'KaaBa Special Chicken Dum Biryani',
      price: 220,
      isAvailable: true,
    },
  ];
  prisma.$transaction = async (fn) => {
    let savedData = null;
    const mockTx = {
      order: {
        findFirst: async () => null,
        create: async ({ data }) => {
          savedData = data;
          return {
            ...createdOrder,
            orderNumber: data.orderNumber,
            subtotal: data.subtotal,
            deliveryFee: data.deliveryFee,
            discount: data.discount,
            total: data.total,
            items: data.items.create,
          };
        },
      },
    };
    const res = await fn(mockTx);
    assert.match(savedData.orderNumber, /^KB-\d{8}-001$/);
    assert.equal(savedData.subtotal, 440);
    assert.equal(savedData.deliveryFee, 20);
    assert.equal(savedData.total, 460);
    return res;
  };
  prisma.order.findUnique = async () => createdOrder;
  prisma.order.update = async ({ data }) => ({ ...createdOrder, ...data });

  try {
    const unauthRes = await request(app)
      .post('/api/orders')
      .send({
        orderType: 'DELIVERY',
        paymentMethod: 'COD',
        addressId,
        items: [{ menuItemId: itemId, qty: 2 }],
      });
    assert.equal(unauthRes.status, 401);

    const customerToken = jwt.sign(
      { sub: userId, phone: '+919876543210', tokenType: 'customer' },
      env.jwtSecret
    );
    const orderRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        orderType: 'DELIVERY',
        paymentMethod: 'COD',
        addressId,
        deliveryZoneId: zoneId,
        notes: 'Extra raita',
        items: [{ menuItemId: itemId, qty: 2, price: 1 }],
      });
    assert.equal(orderRes.status, 201);
    assert.equal(orderRes.body.order.subtotal, 440);
    assert.equal(orderRes.body.order.total, 460);
    assert.equal(orderRes.body.order.status, 'NEW');
    assert.equal(orderRes.body.order.paymentStatus, 'PENDING');

    const adminToken = jwt.sign(
      { sub: adminId, role: 'OWNER', tokenType: 'admin' },
      env.jwtAdminSecret
    );
    const badStatusRes = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DELIVERED' });
    assert.equal(badStatusRes.status, 400);
    assert.equal(badStatusRes.body.code, 'INVALID_STATUS_TRANSITION');

    const okStatusRes = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'ACCEPTED' });
    assert.equal(okStatusRes.status, 200);
    assert.equal(okStatusRes.body.order.status, 'ACCEPTED');

    const billRes = await request(app)
      .get(`/api/admin/orders/${orderId}/bill`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(billRes.status, 200);
    assert.match(billRes.headers['content-type'], /text\/html/);
    assert.match(billRes.text, /KaaBa Family Restaurant/);
    assert.match(billRes.text, /KITCHEN ORDER TICKET \(KOT\)/);
  } finally {
    prisma.user.findUnique = orig.userFind;
    prisma.admin.findUnique = orig.adminFind;
    prisma.setting.findMany = orig.settingFindMany;
    prisma.address.findUnique = orig.addressFind;
    prisma.deliveryZone.findUnique = orig.zoneFind;
    prisma.menuItem.findMany = orig.menuFindMany;
    prisma.$transaction = orig.tx;
    prisma.order.findUnique = orig.orderFind;
    prisma.order.update = orig.orderUpdate;
  }
});

test('Vercel entrypoint api/index.js runs full end-to-end demo in production with ZERO env vars (no Supabase needed)', async () => {
  const script = `
    const assert = require('node:assert/strict');
    const request = require('supertest');
    const app = require('./api/index');
    (async () => {
      // 1. Root & Health
      const rootRes = await request(app).get('/');
      assert.equal(rootRes.status, 200);
      assert.equal(rootRes.body.name, 'KaaBa Family Restaurant');

      const healthRes = await request(app).get('/api/health');
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.body.status, 'ok');
      assert.equal(healthRes.body.mode, 'demo');

      // 2. Menu & Delivery Zones & Docs & Admin HTML
      const menuRes = await request(app).get('/api/menu');
      assert.equal(menuRes.status, 200);
      assert.equal(menuRes.body.categories.length, 5);
      const allDishes = menuRes.body.categories.flatMap((c) => c.items || []);
      assert.equal(allDishes.length, 28);
      for (const dish of allDishes) {
        assert.ok(dish.imageUrl.startsWith('/site/images/dishes/') && dish.imageUrl.endsWith('.jpg'));
      }
      const firstDish = allDishes[0];
      assert.ok(firstDish.id);

      const zonesRes = await request(app).get('/api/delivery-zones');
      assert.equal(zonesRes.status, 200);
      assert.equal(zonesRes.body.deliveryZones.length, 3);

      const adminPageRes = await request(app).get('/admin');
      assert.equal(adminPageRes.status, 200);

      const docsRes = await request(app).get('/api/docs/');
      assert.equal(docsRes.status, 200);

      // 3. Customer OTP login (demoOtp 123456) -> Address -> COD Order
      const otpRes = await request(app).post('/api/auth/send-otp').send({ phone: '+919876500001' });
      assert.equal(otpRes.status, 200);
      assert.equal(otpRes.body.demoOtp, '123456');

      const verifyRes = await request(app).post('/api/auth/verify-otp').send({
        phone: '+919876500001',
        otp: '123456',
        name: 'Client Tester'
      });
      assert.equal(verifyRes.status, 200);
      const customerToken = verifyRes.body.token;
      assert.ok(customerToken);

      const addrRes = await request(app)
        .post('/api/addresses')
        .set('Authorization', 'Bearer ' + customerToken)
        .send({ line1: '10 Main Road', area: 'Batlagundu Town', pincode: '624202' });
      assert.equal(addrRes.status, 201);

      const orderRes = await request(app)
        .post('/api/orders')
        .set('Authorization', 'Bearer ' + customerToken)
        .send({
          orderType: 'DELIVERY',
          paymentMethod: 'COD',
          addressId: addrRes.body.address.id,
          items: [{ menuItemId: firstDish.id, qty: 2 }]
        });
      assert.equal(orderRes.status, 201);
      assert.match(orderRes.body.order.orderNumber, /^KB-\\d{8}-003$/);

      // 4. Admin Login -> List Orders -> Accept Order -> Print Bill
      const adminLoginRes = await request(app)
        .post('/api/admin/login')
        .send({ phone: '+919025811793', password: 'KaabaOwner@2026' });
      assert.equal(adminLoginRes.status, 200);
      const adminToken = adminLoginRes.body.token;

      const adminOrdersRes = await request(app)
        .get('/api/admin/orders?status=NEW')
        .set('Authorization', 'Bearer ' + adminToken);
      assert.equal(adminOrdersRes.status, 200);
      assert.ok(adminOrdersRes.body.orders.length >= 2);

      const acceptRes = await request(app)
        .patch('/api/admin/orders/' + orderRes.body.order.id + '/status')
        .set('Authorization', 'Bearer ' + adminToken)
        .send({ status: 'ACCEPTED' });
      assert.equal(acceptRes.status, 200);
      assert.equal(acceptRes.body.order.status, 'ACCEPTED');

      const billRes = await request(app)
        .get('/api/admin/orders/' + orderRes.body.order.id + '/bill')
        .set('Authorization', 'Bearer ' + adminToken);
      assert.equal(billRes.status, 200);
      assert.match(billRes.text, /KaaBa Family Restaurant/);

      const addDishRes = await request(app)
        .post('/api/admin/menu-items')
        .set('Authorization', 'Bearer ' + adminToken)
        .send({
          categoryId: menuRes.body.categories[0].id,
          name: 'Special Chef Biryani',
          description: 'Weekend special dum biryani.',
          price: 250,
          imageUrl: '/site/images/dishes/chicken-biryani.jpg',
          isVeg: false,
        });
      assert.equal(addDishRes.status, 201);
      assert.equal(addDishRes.body.item.imageUrl, '/site/images/dishes/chicken-biryani.jpg');
    })().catch((e) => { console.error(e); process.exit(1); });
  `;

  execFileSync(process.execPath, ['-e', script], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      VERCEL: '1',
    },
    stdio: 'pipe',
  });
});

test('REQUIRE_DATABASE=true without DATABASE_URL returns clean 503', () => {
  const script = `
    const assert = require('node:assert/strict');
    const request = require('supertest');
    const app = require('./api/index');
    (async () => {
      const healthRes = await request(app).get('/api/health');
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.body.database, 'not configured');

      const menuRes = await request(app).get('/api/menu');
      assert.equal(menuRes.status, 503);
      assert.equal(menuRes.body.error, 'Database not configured');
    })().catch((e) => { console.error(e); process.exit(1); });
  `;

  execFileSync(process.execPath, ['-e', script], {
    env: {
      PATH: process.env.PATH,
      NODE_ENV: 'production',
      VERCEL: '1',
      REQUIRE_DATABASE: 'true',
    },
    stdio: 'pipe',
  });
});
