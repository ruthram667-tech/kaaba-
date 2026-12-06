const { asyncHandler } = require('../utils/asyncHandler');
const { env } = require('../config/env');
const adminAuthService = require('../services/adminAuth.service');
const orderService = require('../services/order.service');
const menuService = require('../services/menu.service');
const deliveryZoneService = require('../services/deliveryZone.service');
const couponService = require('../services/coupon.service');
const settingsService = require('../services/settings.service');
const reportService = require('../services/report.service');
const billService = require('../services/bill.service');
const cloudinaryService = require('../services/cloudinary.service');

const login = asyncHandler(async (req, res) => {
  const result = await adminAuthService.loginAdmin(req.body);
  res.json(result);
});

const getMe = asyncHandler(async (req, res) => {
  res.json({
    admin: req.admin,
    enableSockets: env.enableSockets,
    features: {
      imageUpload: env.cloudinary.enabled,
      onlinePayments: env.razorpay.enabled,
      demoOtpMode: env.otp.isDemoMode,
    },
  });
});

// Orders
const listOrders = asyncHandler(async (req, res) => {
  const orders = await orderService.listAdminOrders(req.query);
  res.json({ orders });
});

const updateOrderStatus = asyncHandler(async (req, res) => {
  const order = await orderService.updateOrderStatus(req.params.id, req.body.status);
  res.json({ order });
});

const getOrderBill = asyncHandler(async (req, res) => {
  const order = await billService.getOrderForBill(req.params.id);
  if (req.query.format === 'json') {
    return res.json({ order });
  }
  const html = billService.renderPrintableBillHtml(order);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(html);
});

// Categories
const listCategories = asyncHandler(async (_req, res) => {
  const categories = await menuService.listAllCategories();
  res.json({ categories });
});

const createCategory = asyncHandler(async (req, res) => {
  const category = await menuService.createCategory(req.body);
  res.status(201).json({ category });
});

const updateCategory = asyncHandler(async (req, res) => {
  const category = await menuService.updateCategory(req.params.id, req.body);
  res.json({ category });
});

const deleteCategory = asyncHandler(async (req, res) => {
  await menuService.deleteCategory(req.params.id);
  res.json({ message: 'Category deleted' });
});

// Menu items
const listMenuItems = asyncHandler(async (_req, res) => {
  const items = await menuService.listAllMenuItems();
  res.json({ items });
});

const createMenuItem = asyncHandler(async (req, res) => {
  const item = await menuService.createMenuItem(req.body);
  res.status(201).json({ item });
});

const updateMenuItem = asyncHandler(async (req, res) => {
  const item = await menuService.updateMenuItem(req.params.id, req.body);
  res.json({ item });
});

const deleteMenuItem = asyncHandler(async (req, res) => {
  await menuService.deleteMenuItem(req.params.id);
  res.json({ message: 'Menu item deleted' });
});

const toggleMenuItemAvailability = asyncHandler(async (req, res) => {
  const item = await menuService.toggleMenuItemAvailability(req.params.id, req.body?.isAvailable);
  res.json({ item });
});

const uploadImage = asyncHandler(async (req, res) => {
  const result = await cloudinaryService.uploadDishImage(req.file);
  res.json(result);
});

// Delivery zones
const listDeliveryZones = asyncHandler(async (_req, res) => {
  const deliveryZones = await deliveryZoneService.listAllDeliveryZones();
  res.json({ deliveryZones });
});

const createDeliveryZone = asyncHandler(async (req, res) => {
  const deliveryZone = await deliveryZoneService.createDeliveryZone(req.body);
  res.status(201).json({ deliveryZone });
});

const updateDeliveryZone = asyncHandler(async (req, res) => {
  const deliveryZone = await deliveryZoneService.updateDeliveryZone(req.params.id, req.body);
  res.json({ deliveryZone });
});

const deleteDeliveryZone = asyncHandler(async (req, res) => {
  await deliveryZoneService.deleteDeliveryZone(req.params.id);
  res.json({ message: 'Delivery zone deleted' });
});

// Coupons
const listCoupons = asyncHandler(async (_req, res) => {
  const coupons = await couponService.listCoupons();
  res.json({ coupons });
});

const createCoupon = asyncHandler(async (req, res) => {
  const coupon = await couponService.createCoupon(req.body);
  res.status(201).json({ coupon });
});

const updateCoupon = asyncHandler(async (req, res) => {
  const coupon = await couponService.updateCoupon(req.params.id, req.body);
  res.json({ coupon });
});

const deleteCoupon = asyncHandler(async (req, res) => {
  await couponService.deleteCoupon(req.params.id);
  res.json({ message: 'Coupon deleted' });
});

// Settings
const getSettings = asyncHandler(async (_req, res) => {
  const settings = await settingsService.getSettings();
  res.json({ settings });
});

const updateSettings = asyncHandler(async (req, res) => {
  const settings = await settingsService.updateSettings(req.body);
  res.json({ settings });
});

// Reports
const getDailyReport = asyncHandler(async (req, res) => {
  const report = await reportService.getDailyReport(req.query.date);
  res.json(report);
});

const getRangeReport = asyncHandler(async (req, res) => {
  const report = await reportService.getRangeReport(req.query.from, req.query.to);
  res.json(report);
});

module.exports = {
  login,
  getMe,
  listOrders,
  updateOrderStatus,
  getOrderBill,
  listCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  listMenuItems,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  toggleMenuItemAvailability,
  uploadImage,
  listDeliveryZones,
  createDeliveryZone,
  updateDeliveryZone,
  deleteDeliveryZone,
  listCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  getSettings,
  updateSettings,
  getDailyReport,
  getRangeReport,
};
