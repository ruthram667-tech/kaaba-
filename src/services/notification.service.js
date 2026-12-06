const twilio = require('twilio');
const { env, RESTAURANT_INFO } = require('../config/env');
const { logInfo, logError } = require('../utils/logger');
const { maskPhone, normalizePhone } = require('../utils/phone');
const { formatINR } = require('../utils/money');

let twilioClient = null;

function getTwilioClient() {
  if (!env.twilio.accountSid || !env.twilio.authToken) return null;
  if (!twilioClient) {
    twilioClient = twilio(env.twilio.accountSid, env.twilio.authToken);
  }
  return twilioClient;
}

async function sendTwilioMessage(toPhone, body, channel = env.twilio.notifyChannel) {
  const client = getTwilioClient();
  const normalized = normalizePhone(toPhone);

  if (!client) {
    logInfo('Twilio not configured; message skipped', { to: maskPhone(normalized), channel });
    return { delivered: false, provider: 'mock' };
  }

  if (channel === 'whatsapp' && env.twilio.whatsappNumber) {
    const toWhatsApp = normalized.startsWith('whatsapp:') ? normalized : `whatsapp:${normalized}`;
    const fromWhatsApp = env.twilio.whatsappNumber.startsWith('whatsapp:')
      ? env.twilio.whatsappNumber
      : `whatsapp:${env.twilio.whatsappNumber}`;
    await client.messages.create({ from: fromWhatsApp, to: toWhatsApp, body });
    return { delivered: true, provider: 'twilio-whatsapp' };
  }

  if (!env.twilio.phoneNumber) {
    logInfo('Twilio SMS number not configured; message skipped', { to: maskPhone(normalized) });
    return { delivered: false, provider: 'mock' };
  }

  await client.messages.create({
    from: env.twilio.phoneNumber,
    to: normalized,
    body,
  });
  return { delivered: true, provider: 'twilio-sms' };
}

async function sendMsg91Otp(toPhone, otp) {
  if (!env.msg91.authKey || !env.msg91.templateId) {
    logInfo('MSG91 not configured; OTP SMS skipped', { to: maskPhone(toPhone) });
    return { delivered: false, provider: 'mock' };
  }

  const digits = normalizePhone(toPhone).replace(/^\+/, '');
  const response = await fetch('https://control.msg91.com/api/v5/otp', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      authkey: env.msg91.authKey,
    },
    body: JSON.stringify({
      template_id: env.msg91.templateId,
      mobile: digits,
      otp,
      sender: env.msg91.senderId,
    }),
  });

  if (!response.ok) {
    throw new Error(`MSG91 HTTP ${response.status}`);
  }
  return { delivered: true, provider: 'msg91' };
}

/**
 * Send OTP SMS. Never logs the OTP value!
 */
async function sendOtpSms(phone, otp) {
  const provider = env.otp.provider;
  const masked = maskPhone(phone);

  if (provider === 'msg91') {
    const result = await sendMsg91Otp(phone, otp);
    logInfo('OTP dispatch attempted via MSG91', { to: masked, delivered: result.delivered });
    return result;
  }

  if (provider === 'twilio') {
    const message = `${otp} is your KaaBa Family Restaurant login OTP. Valid for ${env.otp.ttlMinutes} minutes. Do not share this code.`;
    const result = await sendTwilioMessage(phone, message, 'sms');
    logInfo('OTP dispatch attempted via Twilio', { to: masked, delivered: result.delivered });
    return result;
  }

  // Mock provider for local testing (strictly avoids logging the OTP value)
  logInfo('OTP generated in mock mode (SMS not sent)', { to: masked });
  return { delivered: false, provider: 'mock' };
}

async function notifyOwnerNewOrder(order) {
  try {
    const itemSummary = (order.items || [])
      .map((item) => `${item.nameSnapshot} x${item.qty}`)
      .join(', ');
    const paymentLabel =
      order.paymentMethod === 'ONLINE'
        ? `ONLINE (${order.paymentStatus})`
        : 'COD (Cash on Delivery)';

    const message = [
      `New ${order.orderType} Order ${order.orderNumber} at KaaBa Family Restaurant!`,
      `Customer: ${order.user?.name || 'Guest'} (${order.user?.phone || 'N/A'})`,
      `Items: ${itemSummary}`,
      `Total: ${formatINR(order.total)} | ${paymentLabel}`,
      order.addressSnapshot?.line1
        ? `Address: ${order.addressSnapshot.line1}, ${order.addressSnapshot.area}`
        : null,
    ]
      .filter(Boolean)
      .join('\n');

    await sendTwilioMessage(RESTAURANT_INFO.ownerNotifyPhone, message);
  } catch (err) {
    logError('Failed to notify owner for new order', {
      orderNumber: order.orderNumber,
      err,
    });
  }
}

const CUSTOMER_STATUS_MESSAGES = {
  ACCEPTED: (order) =>
    `KaaBa Family Restaurant: Your order ${order.orderNumber} (${formatINR(
      order.total
    )}) has been ACCEPTED and will be prepared shortly!`,
  OUT_FOR_DELIVERY: (order) =>
    order.orderType === 'PICKUP'
      ? `KaaBa Family Restaurant: Your order ${order.orderNumber} is READY for pickup!`
      : `KaaBa Family Restaurant: Your order ${order.orderNumber} is OUT FOR DELIVERY. Our delivery partner is on the way!`,
  DELIVERED: (order) =>
    `KaaBa Family Restaurant: Your order ${order.orderNumber} has been DELIVERED. Thank you for ordering with us!`,
};

async function notifyCustomerOrderStatus(order) {
  const templateFn = CUSTOMER_STATUS_MESSAGES[order.status];
  if (!templateFn || !order.user?.phone) return;

  try {
    const message = templateFn(order);
    await sendTwilioMessage(order.user.phone, message);
  } catch (err) {
    logError('Failed to send customer order status notification', {
      orderNumber: order.orderNumber,
      status: order.status,
      to: maskPhone(order.user.phone),
      err,
    });
  }
}

module.exports = {
  sendOtpSms,
  notifyOwnerNewOrder,
  notifyCustomerOrderStatus,
};
