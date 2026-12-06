const prisma = require('../config/prisma');
const { AppError } = require('../utils/errors');
const { toPaise, fromPaise, roundCurrency } = require('../utils/money');

/**
 * Pure coupon evaluation logic for easy unit testing and order pricing reuse.
 */
function evaluateCouponDiscount(coupon, subtotal, now = new Date()) {
  if (!coupon) {
    throw new AppError(404, 'Coupon code not found', 'COUPON_NOT_FOUND');
  }
  if (!coupon.isActive) {
    throw new AppError(400, 'This coupon is currently inactive', 'COUPON_INACTIVE');
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() <= now.getTime()) {
    throw new AppError(400, 'This coupon has expired', 'COUPON_EXPIRED');
  }

  const subtotalPaise = toPaise(subtotal);
  const minOrderPaise = toPaise(coupon.minOrder || 0);
  if (subtotalPaise < minOrderPaise) {
    throw new AppError(
      400,
      `Minimum order of ₹${roundCurrency(coupon.minOrder)} is required for coupon ${coupon.code}`,
      'COUPON_MIN_ORDER_NOT_MET'
    );
  }

  let discountPaise = 0;
  if (coupon.type === 'PERCENT') {
    discountPaise = Math.round((subtotalPaise * Number(coupon.value)) / 100);
  } else if (coupon.type === 'FLAT') {
    discountPaise = toPaise(coupon.value);
  } else {
    throw new AppError(400, 'Unsupported coupon type', 'INVALID_COUPON_TYPE');
  }

  discountPaise = Math.max(0, Math.min(discountPaise, subtotalPaise));
  const discount = fromPaise(discountPaise);
  const finalSubtotal = fromPaise(subtotalPaise - discountPaise);

  return {
    valid: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      minOrder: coupon.minOrder,
      expiresAt: coupon.expiresAt,
    },
    discount,
    finalSubtotal,
  };
}

async function validateCouponCode(code, subtotal) {
  const coupon = await prisma.coupon.findUnique({
    where: { code: code.trim().toUpperCase() },
  });
  return evaluateCouponDiscount(coupon, subtotal);
}

async function listCoupons() {
  return prisma.coupon.findMany({
    orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
  });
}

function normalizeExpiresAt(expiresAt) {
  if (expiresAt === undefined) return undefined;
  if (expiresAt === null || expiresAt === '') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) {
    // End of IST day
    return new Date(`${expiresAt}T23:59:59.999+05:30`);
  }
  return new Date(expiresAt);
}

async function createCoupon(data) {
  return prisma.coupon.create({
    data: {
      ...data,
      expiresAt: normalizeExpiresAt(data.expiresAt),
    },
  });
}

async function updateCoupon(id, data) {
  const payload = { ...data };
  if ('expiresAt' in data) {
    payload.expiresAt = normalizeExpiresAt(data.expiresAt);
  }
  return prisma.coupon.update({
    where: { id },
    data: payload,
  });
}

async function deleteCoupon(id) {
  return prisma.coupon.delete({ where: { id } });
}

module.exports = {
  evaluateCouponDiscount,
  validateCouponCode,
  listCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
};
