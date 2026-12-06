const prisma = require('../config/prisma');
const { isRazorpayConfigured } = require('../config/razorpay');
const { emitAdminEvent } = require('../config/socket');
const { AppError } = require('../utils/errors');
const { getISTParts, getISTDayRange } = require('../utils/time');
const { getSettings, checkShopAvailability } = require('./settings.service');
const {
  calculateOrderPricing,
  assertValidStatusTransition,
} = require('./orderCalculation.service');
const { createRazorpayOrderForOrder } = require('./payment.service');
const {
  notifyOwnerNewOrder,
  notifyCustomerOrderStatus,
} = require('./notification.service');

const ORDER_INCLUDE = {
  user: { select: { id: true, name: true, phone: true } },
  address: true,
  deliveryZone: true,
  items: true,
};

async function generateNextOrderNumber(tx, now = new Date()) {
  const { compactDate } = getISTParts(now);
  const prefix = `KB-${compactDate}-`;

  const latest = await tx.order.findFirst({
    where: { orderNumber: { startsWith: prefix } },
    orderBy: { orderNumber: 'desc' },
    select: { orderNumber: true },
  });

  let nextSeq = 1;
  if (latest?.orderNumber) {
    const suffix = latest.orderNumber.slice(prefix.length);
    const parsed = Number.parseInt(suffix, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      nextSeq = parsed + 1;
    }
  }

  return `${prefix}${String(nextSeq).padStart(3, '0')}`;
}

async function createOrder(userId, input) {
  const settings = await getSettings();
  const availability = checkShopAvailability(settings);
  if (!availability.open) {
    throw new AppError(400, availability.reason, 'SHOP_CLOSED');
  }

  if (input.paymentMethod === 'ONLINE' && !isRazorpayConfigured()) {
    throw new AppError(
      503,
      'Online payments are temporarily unavailable. Please choose Cash on Delivery (COD) or configure Razorpay.',
      'PAYMENT_GATEWAY_NOT_CONFIGURED'
    );
  }

  // Validate address for DELIVERY (or optional address for BULK/PICKUP)
  let address = null;
  if (input.addressId) {
    address = await prisma.address.findUnique({
      where: { id: input.addressId },
    });
    if (!address || address.userId !== userId) {
      throw new AppError(404, 'Delivery address not found', 'ADDRESS_NOT_FOUND');
    }
  } else if (input.orderType === 'DELIVERY') {
    throw new AppError(
      400,
      'addressId is required for DELIVERY orders',
      'ADDRESS_REQUIRED'
    );
  }

  // Resolve DeliveryZone by explicit ID, matching address.area, or default delivery fee fallback
  let deliveryZone = null;
  if (input.orderType === 'DELIVERY' || (input.orderType === 'BULK' && (input.deliveryZoneId || address))) {
    if (input.deliveryZoneId) {
      deliveryZone = await prisma.deliveryZone.findUnique({
        where: { id: input.deliveryZoneId },
      });
      if (!deliveryZone) {
        throw new AppError(
          400,
          'Selected delivery zone was not found',
          'DELIVERY_ZONE_NOT_FOUND'
        );
      }
    } else if (address?.area) {
      deliveryZone = await prisma.deliveryZone.findFirst({
        where: { areaName: { equals: address.area.trim(), mode: 'insensitive' } },
      });
      if (!deliveryZone && input.orderType === 'DELIVERY') {
        deliveryZone = {
          id: null,
          areaName: address.area,
          deliveryFee: settings.defaultDeliveryFee,
          minOrder: 0,
          isActive: true,
        };
      }
    }
  }

  // Load menu items from DB (never trust frontend prices)
  const itemIds = [...new Set(input.items.map((item) => item.menuItemId))];
  const dbMenuItems = await prisma.menuItem.findMany({
    where: { id: { in: itemIds } },
  });
  const menuItemsById = new Map(dbMenuItems.map((item) => [item.id, item]));

  // Load coupon if provided
  let coupon = null;
  if (input.couponCode) {
    coupon = await prisma.coupon.findUnique({
      where: { code: input.couponCode },
    });
  }

  const pricing = calculateOrderPricing({
    requestedItems: input.items,
    menuItemsById,
    orderType: input.orderType,
    deliveryZone,
    defaultDeliveryFee: settings.defaultDeliveryFee,
    coupon,
    couponCode: input.couponCode,
  });

  const addressSnapshot = address
    ? {
        line1: address.line1,
        landmark: address.landmark,
        area: address.area,
        pincode: address.pincode,
        lat: address.lat,
        lng: address.lng,
      }
    : null;

  // Create order with atomic retry if two concurrent orders compute the same orderNumber
  let createdOrder = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      createdOrder = await prisma.$transaction(async (tx) => {
        const orderNumber = await generateNextOrderNumber(tx);
        return tx.order.create({
          data: {
            orderNumber,
            userId,
            addressId: address?.id || null,
            deliveryZoneId: deliveryZone?.id || null,
            status: 'NEW',
            orderType: input.orderType,
            subtotal: pricing.subtotal,
            deliveryFee: pricing.deliveryFee,
            discount: pricing.discount,
            total: pricing.total,
            couponCode: pricing.couponCode,
            paymentMethod: input.paymentMethod,
            paymentStatus: 'PENDING',
            addressSnapshot,
            notes: input.notes || null,
            items: {
              create: pricing.orderItems,
            },
          },
          include: ORDER_INCLUDE,
        });
      });
      break;
    } catch (err) {
      if (err.code === 'P2002' && attempt < 4) {
        continue;
      }
      throw err;
    }
  }

  let razorpay = null;
  if (createdOrder.paymentMethod === 'ONLINE') {
    razorpay = await createRazorpayOrderForOrder(createdOrder, userId);
    createdOrder = await prisma.order.findUnique({
      where: { id: createdOrder.id },
      include: ORDER_INCLUDE,
    });
  }

  // Push real-time admin alert + owner SMS/WhatsApp (non-blocking)
  emitAdminEvent('order:new', createdOrder);
  void notifyOwnerNewOrder(createdOrder);

  return {
    order: createdOrder,
    ...(razorpay ? { razorpay } : {}),
  };
}

async function getCustomerOrders(userId, { page = 1, limit = 20 } = {}) {
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 20));
  const safePage = Math.max(1, Number(page) || 1);
  const skip = (safePage - 1) * safeLimit;

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      skip,
      take: safeLimit,
      include: {
        address: true,
        deliveryZone: true,
        items: true,
      },
    }),
    prisma.order.count({ where: { userId } }),
  ]);

  return {
    orders,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

async function getCustomerOrderById(userId, orderId) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      address: true,
      deliveryZone: true,
      items: true,
    },
  });

  if (!order || order.userId !== userId) {
    throw new AppError(404, 'Order not found', 'ORDER_NOT_FOUND');
  }

  return order;
}

async function listAdminOrders({ status, date } = {}) {
  const where = {};

  if (status) {
    const statuses = status
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (statuses.length === 1) {
      where.status = statuses[0];
    } else if (statuses.length > 1) {
      where.status = { in: statuses };
    }
  }

  if (date) {
    const { start, end } = getISTDayRange(date);
    where.createdAt = { gte: start, lt: end };
  }

  return prisma.order.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: ORDER_INCLUDE,
  });
}

async function updateOrderStatus(orderId, nextStatus) {
  const existing = await prisma.order.findUnique({
    where: { id: orderId },
    include: ORDER_INCLUDE,
  });

  if (!existing) {
    throw new AppError(404, 'Order not found', 'ORDER_NOT_FOUND');
  }

  assertValidStatusTransition(existing.status, nextStatus);

  const updated = await prisma.order.update({
    where: { id: orderId },
    data: { status: nextStatus },
    include: ORDER_INCLUDE,
  });

  emitAdminEvent('order:updated', updated);

  if (['ACCEPTED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(nextStatus)) {
    void notifyCustomerOrderStatus(updated);
  }

  return updated;
}

module.exports = {
  createOrder,
  getCustomerOrders,
  getCustomerOrderById,
  listAdminOrders,
  updateOrderStatus,
};
