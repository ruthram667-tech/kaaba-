const prisma = require('../config/prisma');
const { env, RESTAURANT_INFO } = require('../config/env');
const { isWithinOperatingHours } = require('../utils/time');

const DEFAULT_SETTINGS = {
  isShopOpen: 'true',
  acceptingOrders: 'true',
  openTime: '12:00',
  closeTime: '23:00',
  defaultDeliveryFee: '30',
};

function parseSettingsRows(rows) {
  const raw = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    raw[row.key] = row.value;
  }

  return {
    isShopOpen: raw.isShopOpen === 'true',
    acceptingOrders: raw.acceptingOrders === 'true',
    openTime: raw.openTime,
    closeTime: raw.closeTime,
    defaultDeliveryFee: Number(raw.defaultDeliveryFee) || 0,
  };
}

/**
 * Pure check of whether the shop can currently accept orders.
 */
function checkShopAvailability(settings, now = new Date(), enforceHours = env.enforceOperatingHours) {
  if (!settings.isShopOpen) {
    return {
      open: false,
      reason: 'KaaBa Family Restaurant is currently closed.',
    };
  }
  if (!settings.acceptingOrders) {
    return {
      open: false,
      reason: 'Online orders are temporarily paused. Please call us or try again shortly.',
    };
  }
  if (enforceHours && !isWithinOperatingHours(settings.openTime, settings.closeTime, now)) {
    return {
      open: false,
      reason: `Shop is currently outside operating hours (${settings.openTime} to ${settings.closeTime} IST).`,
    };
  }
  return { open: true };
}

async function getSettings() {
  const rows = await prisma.setting.findMany();
  return parseSettingsRows(rows);
}

async function getPublicSettings() {
  const settings = await getSettings();
  const availability = checkShopAvailability(settings);
  return {
    restaurant: {
      name: RESTAURANT_INFO.name,
      address: RESTAURANT_INFO.address,
      phones: RESTAURANT_INFO.phones,
      services: RESTAURANT_INFO.services,
      currency: RESTAURANT_INFO.currency,
      currencySymbol: RESTAURANT_INFO.currencySymbol,
      timezone: RESTAURANT_INFO.timezone,
    },
    isShopOpen: settings.isShopOpen,
    acceptingOrders: settings.acceptingOrders,
    openTime: settings.openTime,
    closeTime: settings.closeTime,
    defaultDeliveryFee: settings.defaultDeliveryFee,
    isCurrentlyOpenNow: availability.open,
    closedReason: availability.open ? null : availability.reason,
    paymentMethods: env.razorpay.enabled ? ['COD', 'ONLINE'] : ['COD'],
    features: {
      onlinePayments: env.razorpay.enabled,
      imageUpload: env.cloudinary.enabled,
      smsNotifications: env.twilio.enabled || env.msg91.enabled,
      demoOtpMode: env.otp.isDemoMode,
    },
  };
}

async function updateSettings(patch) {
  const ops = Object.entries(patch).map(([key, value]) =>
    prisma.setting.upsert({
      where: { key },
      update: { value: String(value) },
      create: { key, value: String(value) },
    })
  );
  await prisma.$transaction(ops);
  return getSettings();
}

module.exports = {
  DEFAULT_SETTINGS,
  parseSettingsRows,
  checkShopAvailability,
  getSettings,
  getPublicSettings,
  updateSettings,
};
