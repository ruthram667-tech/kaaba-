const { asyncHandler } = require('../utils/asyncHandler');
const menuService = require('../services/menu.service');
const settingsService = require('../services/settings.service');
const deliveryZoneService = require('../services/deliveryZone.service');
const couponService = require('../services/coupon.service');

const getMenu = asyncHandler(async (req, res) => {
  const vegOnly = req.query.veg === 'true';
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const categories = await menuService.getPublicMenu({ vegOnly, search });
  res.json({ categories });
});

const getPublicSettings = asyncHandler(async (_req, res) => {
  const data = await settingsService.getPublicSettings();
  res.json(data);
});

const getDeliveryZones = asyncHandler(async (_req, res) => {
  const zones = await deliveryZoneService.listActiveDeliveryZones();
  res.json({ deliveryZones: zones });
});

const validateCoupon = asyncHandler(async (req, res) => {
  const result = await couponService.validateCouponCode(req.body.code, req.body.subtotal);
  res.json(result);
});

module.exports = {
  getMenu,
  getPublicSettings,
  getDeliveryZones,
  validateCoupon,
};
