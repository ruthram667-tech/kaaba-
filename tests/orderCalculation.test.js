const test = require('node:test');
const assert = require('node:assert/strict');

const {
  ALLOWED_STATUS_TRANSITIONS,
  canTransitionOrderStatus,
  assertValidStatusTransition,
  calculateOrderPricing,
} = require('../src/services/orderCalculation.service');

const MENU_MAP = new Map([
  [
    'item-biryani',
    { id: 'item-biryani', name: 'Chicken Dum Biryani', price: 220, isAvailable: true },
  ],
  [
    'item-parotta',
    { id: 'item-parotta', name: 'Bun Parotta', price: 80, isAvailable: true },
  ],
  [
    'item-soldout',
    { id: 'item-soldout', name: 'Mutton Chukka', price: 260, isAvailable: false },
  ],
]);

const ACTIVE_ZONE = {
  id: 'zone-1',
  areaName: 'Batlagundu Town',
  deliveryFee: 20,
  minOrder: 150,
  isActive: true,
};

test('calculateOrderPricing: calculates DELIVERY totals with zone fee and merges duplicate items', () => {
  const result = calculateOrderPricing({
    requestedItems: [
      { menuItemId: 'item-biryani', qty: 1 },
      { menuItemId: 'item-parotta', qty: 2 },
      { menuItemId: 'item-biryani', qty: 1 }, // duplicate entry in cart
    ],
    menuItemsById: MENU_MAP,
    orderType: 'DELIVERY',
    deliveryZone: ACTIVE_ZONE,
  });

  // 2 * 220 + 2 * 80 = 600 subtotal, + 20 deliveryFee = 620
  assert.equal(result.subtotal, 600);
  assert.equal(result.deliveryFee, 20);
  assert.equal(result.discount, 0);
  assert.equal(result.total, 620);
  assert.equal(result.orderItems.length, 2);
  assert.deepEqual(result.orderItems[0], {
    menuItemId: 'item-biryani',
    nameSnapshot: 'Chicken Dum Biryani',
    priceSnapshot: 220,
    qty: 2,
  });
});

test('calculateOrderPricing: sets deliveryFee to 0 for PICKUP even below delivery minOrder', () => {
  const result = calculateOrderPricing({
    requestedItems: [{ menuItemId: 'item-parotta', qty: 1 }],
    menuItemsById: MENU_MAP,
    orderType: 'PICKUP',
    deliveryZone: null,
  });

  assert.equal(result.subtotal, 80);
  assert.equal(result.deliveryFee, 0);
  assert.equal(result.total, 80);
});

test('calculateOrderPricing: applies PERCENT and FLAT coupons accurately', () => {
  const now = new Date('2026-12-06T12:00:00Z');
  const percentCoupon = {
    id: 'c1',
    code: 'KAABA10',
    type: 'PERCENT',
    value: 10,
    minOrder: 200,
    expiresAt: new Date('2026-12-31T23:59:59Z'),
    isActive: true,
  };

  const r1 = calculateOrderPricing({
    requestedItems: [{ menuItemId: 'item-biryani', qty: 1 }], // 220
    menuItemsById: MENU_MAP,
    orderType: 'DELIVERY',
    deliveryZone: ACTIVE_ZONE, // +20
    coupon: percentCoupon,
    couponCode: 'KAABA10',
    now,
  });

  // 220 - 22 (10%) + 20 = 218
  assert.equal(r1.subtotal, 220);
  assert.equal(r1.discount, 22);
  assert.equal(r1.deliveryFee, 20);
  assert.equal(r1.total, 218);
  assert.equal(r1.couponCode, 'KAABA10');

  const flatCoupon = {
    id: 'c2',
    code: 'FLAT500',
    type: 'FLAT',
    value: 500,
    minOrder: 100,
    expiresAt: null,
    isActive: true,
  };

  const r2 = calculateOrderPricing({
    requestedItems: [{ menuItemId: 'item-biryani', qty: 1 }], // 220
    menuItemsById: MENU_MAP,
    orderType: 'PICKUP',
    coupon: flatCoupon,
    couponCode: 'FLAT500',
    now,
  });

  // Flat discount capped at subtotal (220)
  assert.equal(r2.discount, 220);
  assert.equal(r2.total, 0);
});

test('calculateOrderPricing: rejects sold-out item, zone minOrder failure, inactive zone, and expired coupon', () => {
  assert.throws(
    () =>
      calculateOrderPricing({
        requestedItems: [{ menuItemId: 'item-soldout', qty: 1 }],
        menuItemsById: MENU_MAP,
        orderType: 'PICKUP',
      }),
    (err) => err.code === 'ITEM_UNAVAILABLE' && err.statusCode === 400
  );

  assert.throws(
    () =>
      calculateOrderPricing({
        requestedItems: [{ menuItemId: 'item-parotta', qty: 1 }], // 80 < 150
        menuItemsById: MENU_MAP,
        orderType: 'DELIVERY',
        deliveryZone: ACTIVE_ZONE,
      }),
    (err) => err.code === 'MIN_ORDER_NOT_MET' && err.statusCode === 400
  );

  assert.throws(
    () =>
      calculateOrderPricing({
        requestedItems: [{ menuItemId: 'item-biryani', qty: 1 }],
        menuItemsById: MENU_MAP,
        orderType: 'DELIVERY',
        deliveryZone: { ...ACTIVE_ZONE, isActive: false },
      }),
    (err) => err.code === 'DELIVERY_ZONE_INACTIVE'
  );

  assert.throws(
    () =>
      calculateOrderPricing({
        requestedItems: [{ menuItemId: 'item-biryani', qty: 1 }],
        menuItemsById: MENU_MAP,
        orderType: 'PICKUP',
        coupon: {
          id: 'c3',
          code: 'OLD',
          type: 'FLAT',
          value: 50,
          minOrder: 100,
          expiresAt: new Date('2025-01-01T00:00:00Z'),
          isActive: true,
        },
        couponCode: 'OLD',
        now: new Date('2026-12-06T12:00:00Z'),
      }),
    (err) => err.code === 'COUPON_EXPIRED'
  );
});

test('order status transitions: allows valid progression and cancellation, blocks invalid transitions', () => {
  // Valid forward chain
  assert.equal(canTransitionOrderStatus('NEW', 'ACCEPTED'), true);
  assert.equal(canTransitionOrderStatus('ACCEPTED', 'PREPARING'), true);
  assert.equal(canTransitionOrderStatus('PREPARING', 'OUT_FOR_DELIVERY'), true);
  assert.equal(canTransitionOrderStatus('OUT_FOR_DELIVERY', 'DELIVERED'), true);

  // Valid cancellations from non-terminal states
  for (const status of ['NEW', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY']) {
    assert.equal(canTransitionOrderStatus(status, 'CANCELLED'), true);
  }

  // Blocked skips and reversals
  const invalidPairs = [
    ['NEW', 'PREPARING'],
    ['NEW', 'OUT_FOR_DELIVERY'],
    ['NEW', 'DELIVERED'],
    ['ACCEPTED', 'DELIVERED'],
    ['PREPARING', 'ACCEPTED'],
    ['PREPARING', 'DELIVERED'],
    ['OUT_FOR_DELIVERY', 'PREPARING'],
    ['DELIVERED', 'CANCELLED'],
    ['DELIVERED', 'NEW'],
    ['CANCELLED', 'ACCEPTED'],
    ['CANCELLED', 'DELIVERED'],
    ['NEW', 'NEW'],
  ];

  for (const [from, to] of invalidPairs) {
    assert.throws(
      () => assertValidStatusTransition(from, to),
      (err) => err.code === 'INVALID_STATUS_TRANSITION' && err.statusCode === 400,
      `Expected ${from} -> ${to} to be blocked`
    );
  }

  assert.deepEqual(ALLOWED_STATUS_TRANSITIONS.DELIVERED, []);
  assert.deepEqual(ALLOWED_STATUS_TRANSITIONS.CANCELLED, []);
});
