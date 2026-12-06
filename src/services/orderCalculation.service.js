const { AppError } = require('../utils/errors');
const { toPaise, fromPaise, roundCurrency } = require('../utils/money');
const { evaluateCouponDiscount } = require('./coupon.service');

const ALLOWED_STATUS_TRANSITIONS = Object.freeze({
  NEW: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['OUT_FOR_DELIVERY', 'CANCELLED'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'CANCELLED'],
  DELIVERED: [],
  CANCELLED: [],
});

function canTransitionOrderStatus(currentStatus, nextStatus) {
  const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus];
  if (!allowed) return false;
  return allowed.includes(nextStatus);
}

function assertValidStatusTransition(currentStatus, nextStatus) {
  if (currentStatus === nextStatus) {
    throw new AppError(400, `Order is already in status ${currentStatus}`, 'INVALID_STATUS_TRANSITION');
  }
  if (!canTransitionOrderStatus(currentStatus, nextStatus)) {
    const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus] || [];
    throw new AppError(
      400,
      `Invalid status transition from ${currentStatus} to ${nextStatus}. Allowed next statuses: ${
        allowed.length ? allowed.join(', ') : 'none (terminal state)'
      }`,
      'INVALID_STATUS_TRANSITION'
    );
  }
}

/**
 * Pure server-side order pricing calculation.
 * Never reads prices from frontend input; relies solely on DB menuItems, deliveryZone, and coupon.
 */
function calculateOrderPricing({
  requestedItems,
  menuItemsById,
  orderType,
  deliveryZone = null,
  defaultDeliveryFee = 0,
  coupon = null,
  couponCode = null,
  now = new Date(),
}) {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
    throw new AppError(400, 'Order must contain at least one item', 'EMPTY_ORDER');
  }

  // Merge duplicate menuItemId entries so quantities and totals remain accurate
  const qtyByItemId = new Map();
  for (const entry of requestedItems) {
    const prevQty = qtyByItemId.get(entry.menuItemId) || 0;
    const qty = Number(entry.qty);
    if (!Number.isInteger(qty) || qty < 1) {
      throw new AppError(400, 'Item quantity must be a positive integer', 'INVALID_QUANTITY');
    }
    qtyByItemId.set(entry.menuItemId, prevQty + qty);
  }

  let subtotalPaise = 0;
  const orderItems = [];

  for (const [menuItemId, qty] of qtyByItemId.entries()) {
    const menuItem = menuItemsById.get(menuItemId);
    if (!menuItem) {
      throw new AppError(400, `Menu item ${menuItemId} does not exist`, 'MENU_ITEM_NOT_FOUND');
    }
    if (!menuItem.isAvailable) {
      throw new AppError(
        400,
        `${menuItem.name} is currently unavailable (sold out)`,
        'ITEM_UNAVAILABLE'
      );
    }

    const unitPrice = roundCurrency(menuItem.price);
    const linePaise = toPaise(unitPrice) * qty;
    subtotalPaise += linePaise;

    orderItems.push({
      menuItemId: menuItem.id,
      nameSnapshot: menuItem.name,
      priceSnapshot: unitPrice,
      qty,
    });
  }

  const subtotal = fromPaise(subtotalPaise);

  // Delivery fee and minimum order checks
  let deliveryFeePaise = 0;
  if (orderType === 'DELIVERY') {
    if (!deliveryZone) {
      throw new AppError(
        400,
        'A valid active delivery zone is required for delivery orders',
        'DELIVERY_ZONE_REQUIRED'
      );
    }
    if (!deliveryZone.isActive) {
      throw new AppError(
        400,
        `Delivery to ${deliveryZone.areaName} is currently unavailable`,
        'DELIVERY_ZONE_INACTIVE'
      );
    }
    const minOrderPaise = toPaise(deliveryZone.minOrder || 0);
    if (subtotalPaise < minOrderPaise) {
      throw new AppError(
        400,
        `Minimum order for ${deliveryZone.areaName} is ₹${roundCurrency(deliveryZone.minOrder)} (current subtotal: ₹${subtotal})`,
        'MIN_ORDER_NOT_MET'
      );
    }
    deliveryFeePaise = toPaise(deliveryZone.deliveryFee ?? defaultDeliveryFee);
  } else if (orderType === 'BULK' && deliveryZone) {
    if (!deliveryZone.isActive) {
      throw new AppError(
        400,
        `Delivery to ${deliveryZone.areaName} is currently unavailable`,
        'DELIVERY_ZONE_INACTIVE'
      );
    }
    const minOrderPaise = toPaise(deliveryZone.minOrder || 0);
    if (subtotalPaise < minOrderPaise) {
      throw new AppError(
        400,
        `Minimum order for ${deliveryZone.areaName} is ₹${roundCurrency(deliveryZone.minOrder)}`,
        'MIN_ORDER_NOT_MET'
      );
    }
    deliveryFeePaise = toPaise(deliveryZone.deliveryFee ?? defaultDeliveryFee);
  }

  // Coupon discount
  let discountPaise = 0;
  let appliedCouponCode = null;
  if (couponCode) {
    const result = evaluateCouponDiscount(coupon, subtotal, now);
    discountPaise = toPaise(result.discount);
    appliedCouponCode = result.coupon.code;
  }

  const totalPaise = Math.max(0, subtotalPaise - discountPaise + deliveryFeePaise);

  return {
    subtotal,
    deliveryFee: fromPaise(deliveryFeePaise),
    discount: fromPaise(discountPaise),
    total: fromPaise(totalPaise),
    couponCode: appliedCouponCode,
    orderItems,
  };
}

module.exports = {
  ALLOWED_STATUS_TRANSITIONS,
  canTransitionOrderStatus,
  assertValidStatusTransition,
  calculateOrderPricing,
};
