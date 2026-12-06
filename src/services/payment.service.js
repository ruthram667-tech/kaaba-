const crypto = require('crypto');
const prisma = require('../config/prisma');
const { env } = require('../config/env');
const { getRazorpayClient, isRazorpayConfigured } = require('../config/razorpay');
const { emitAdminEvent } = require('../config/socket');
const { AppError } = require('../utils/errors');
const { toPaise } = require('../utils/money');
const { logInfo, logWarn } = require('../utils/logger');

/**
 * Timing-safe Razorpay webhook HMAC-SHA256 verification.
 */
function verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret = env.razorpay.webhookSecret) {
  if (!webhookSecret || !signature || !rawBody) {
    return false;
  }
  const bodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(bodyBuffer)
    .digest('hex');

  const sigBuf = Buffer.from(String(signature), 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

async function createRazorpayOrderForOrder(orderOrId, userId = null) {
  const order =
    typeof orderOrId === 'string'
      ? await prisma.order.findUnique({ where: { id: orderOrId } })
      : orderOrId;

  if (!order) {
    throw new AppError(404, 'Order not found', 'ORDER_NOT_FOUND');
  }
  if (userId && order.userId !== userId) {
    throw new AppError(403, 'You do not have access to this order', 'FORBIDDEN');
  }
  if (order.paymentMethod !== 'ONLINE') {
    throw new AppError(400, 'Razorpay payment is only valid for ONLINE orders', 'INVALID_PAYMENT_METHOD');
  }
  if (order.status === 'CANCELLED') {
    throw new AppError(400, 'Cannot initiate payment for a cancelled order', 'ORDER_CANCELLED');
  }
  if (order.paymentStatus === 'PAID') {
    throw new AppError(400, 'Order is already paid', 'ALREADY_PAID');
  }

  const amountPaise = toPaise(order.total);
  if (amountPaise < 100) {
    throw new AppError(400, 'Online payment amount must be at least ₹1.00', 'AMOUNT_TOO_LOW');
  }

  if (order.razorpayOrderId) {
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      razorpayOrderId: order.razorpayOrderId,
      amount: amountPaise,
      currency: 'INR',
      keyId: env.razorpay.keyId,
    };
  }

  if (!isRazorpayConfigured()) {
    throw new AppError(
      503,
      'Online payment gateway (Razorpay) is not configured on the server',
      'PAYMENT_GATEWAY_NOT_CONFIGURED'
    );
  }

  const rzp = getRazorpayClient();
  const rzpOrder = await rzp.orders.create({
    amount: amountPaise,
    currency: 'INR',
    receipt: order.orderNumber,
    notes: {
      orderId: order.id,
      orderNumber: order.orderNumber,
    },
  });

  await prisma.order.update({
    where: { id: order.id },
    data: { razorpayOrderId: rzpOrder.id },
  });

  logInfo('Razorpay order created', {
    orderNumber: order.orderNumber,
    razorpayOrderId: rzpOrder.id,
  });

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    razorpayOrderId: rzpOrder.id,
    amount: rzpOrder.amount,
    currency: rzpOrder.currency,
    keyId: env.razorpay.keyId,
  };
}

async function handleRazorpayWebhook(rawBody, signatureHeader) {
  if (!env.razorpay.webhookSecret) {
    throw new AppError(503, 'Razorpay webhook secret is not configured', 'WEBHOOK_NOT_CONFIGURED');
  }

  const valid = verifyRazorpayWebhookSignature(rawBody, signatureHeader, env.razorpay.webhookSecret);
  if (!valid) {
    logWarn('Rejected Razorpay webhook with invalid signature');
    throw new AppError(400, 'Invalid Razorpay webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
  }

  const event = JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody);
  const eventType = event.event;
  const paymentEntity = event.payload?.payment?.entity;
  const orderEntity = event.payload?.order?.entity;
  const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
  const razorpayPaymentId = paymentEntity?.id || null;

  if (!razorpayOrderId) {
    return { received: true, handled: false, reason: 'No razorpayOrderId in event' };
  }

  const order = await prisma.order.findUnique({
    where: { razorpayOrderId },
    include: {
      user: { select: { id: true, name: true, phone: true } },
      items: true,
      address: true,
    },
  });

  if (!order) {
    logWarn('Webhook received for unknown razorpayOrderId', { eventType, razorpayOrderId });
    return { received: true, handled: false, reason: 'Order not found' };
  }

  if (eventType === 'payment.captured' || eventType === 'order.paid') {
    const expectedPaise = toPaise(order.total);
    const paidPaise = paymentEntity?.amount ?? orderEntity?.amount_paid;
    if (typeof paidPaise === 'number' && paidPaise < expectedPaise) {
      logWarn('Payment amount mismatch on webhook', {
        orderNumber: order.orderNumber,
        expectedPaise,
        paidPaise,
      });
      throw new AppError(400, 'Captured amount does not match order total', 'AMOUNT_MISMATCH');
    }

    if (order.paymentStatus !== 'PAID') {
      const updated = await prisma.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: 'PAID',
          ...(razorpayPaymentId ? { razorpayPaymentId } : {}),
        },
        include: {
          user: { select: { id: true, name: true, phone: true } },
          items: true,
          address: true,
        },
      });
      emitAdminEvent('order:updated', updated);
      logInfo('Order marked PAID via Razorpay webhook', { orderNumber: order.orderNumber });
    }
    return { received: true, handled: true, orderNumber: order.orderNumber, paymentStatus: 'PAID' };
  }

  if (eventType === 'payment.failed') {
    if (order.paymentStatus === 'PENDING') {
      const updated = await prisma.order.update({
        where: { id: order.id },
        data: { paymentStatus: 'FAILED' },
        include: {
          user: { select: { id: true, name: true, phone: true } },
          items: true,
          address: true,
        },
      });
      emitAdminEvent('order:updated', updated);
      logInfo('Order marked FAILED via Razorpay webhook', { orderNumber: order.orderNumber });
    }
    return { received: true, handled: true, orderNumber: order.orderNumber, paymentStatus: 'FAILED' };
  }

  if (eventType === 'refund.processed') {
    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { paymentStatus: 'REFUNDED' },
      include: {
        user: { select: { id: true, name: true, phone: true } },
        items: true,
        address: true,
      },
    });
    emitAdminEvent('order:updated', updated);
    logInfo('Order marked REFUNDED via Razorpay webhook', { orderNumber: order.orderNumber });
    return { received: true, handled: true, orderNumber: order.orderNumber, paymentStatus: 'REFUNDED' };
  }

  return { received: true, handled: false, eventType };
}

module.exports = {
  verifyRazorpayWebhookSignature,
  createRazorpayOrderForOrder,
  handleRazorpayWebhook,
};
