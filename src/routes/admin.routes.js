const express = require('express');
const adminController = require('../controllers/admin.controller');
const { authenticateAdmin, requireAdminRole } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { adminLoginLimiter } = require('../middleware/rateLimiters');
const { upload } = require('../middleware/upload');
const { adminLoginSchema } = require('../validators/auth.validator');
const {
  uuidParamSchema,
  categoryBodySchema,
  menuItemBodySchema,
  menuItemUpdateSchema,
  availabilityToggleSchema,
  deliveryZoneBodySchema,
  deliveryZoneUpdateSchema,
  couponBodySchema,
  couponUpdateSchema,
  settingsPatchSchema,
} = require('../validators/catalog.validator');
const {
  updateOrderStatusSchema,
  adminOrdersQuerySchema,
  dailyReportQuerySchema,
  rangeReportQuerySchema,
} = require('../validators/order.validator');

const router = express.Router();

router.post(
  '/login',
  adminLoginLimiter,
  validate({ body: adminLoginSchema }),
  adminController.login
);

router.use(authenticateAdmin);

router.get('/me', requireAdminRole('OWNER', 'STAFF'), adminController.getMe);

// Orders & Kitchen Bills (OWNER + STAFF)
router.get(
  '/orders',
  requireAdminRole('OWNER', 'STAFF'),
  validate({ query: adminOrdersQuerySchema }),
  adminController.listOrders
);
router.patch(
  '/orders/:id/status',
  requireAdminRole('OWNER', 'STAFF'),
  validate({ params: uuidParamSchema, body: updateOrderStatusSchema }),
  adminController.updateOrderStatus
);
router.get(
  '/orders/:id/bill',
  requireAdminRole('OWNER', 'STAFF'),
  validate({ params: uuidParamSchema }),
  adminController.getOrderBill
);

// Categories
router.get('/categories', requireAdminRole('OWNER', 'STAFF'), adminController.listCategories);
router.post(
  '/categories',
  requireAdminRole('OWNER'),
  validate({ body: categoryBodySchema }),
  adminController.createCategory
);
router.put(
  '/categories/:id',
  requireAdminRole('OWNER'),
  validate({ params: uuidParamSchema, body: categoryBodySchema }),
  adminController.updateCategory
);
router.delete(
  '/categories/:id',
  requireAdminRole('OWNER'),
  validate({ params: uuidParamSchema }),
  adminController.deleteCategory
);

// Menu Items
router.get('/menu-items', requireAdminRole('OWNER', 'STAFF'), adminController.listMenuItems);
router.post(
  '/menu-items',
  requireAdminRole('OWNER'),
  validate({ body: menuItemBodySchema }),
  adminController.createMenuItem
);
router.put(
  '/menu-items/:id',
  requireAdminRole('OWNER'),
  validate({ params: uuidParamSchema, body: menuItemUpdateSchema }),
  adminController.updateMenuItem
);
router.delete(
  '/menu-items/:id',
  requireAdminRole('OWNER'),
  validate({ params: uuidParamSchema }),
  adminController.deleteMenuItem
);
router.patch(
  '/menu-items/:id/availability',
  requireAdminRole('OWNER', 'STAFF'),
  validate({ params: uuidParamSchema, body: availabilityToggleSchema }),
  adminController.toggleMenuItemAvailability
);

// Cloudinary Upload
router.post(
  '/upload-image',
  requireAdminRole('OWNER'),
  upload.single('image'),
  adminController.uploadImage
);

// Delivery Zones
router.get('/delivery-zones', requireAdminRole('OWNER', 'STAFF'), adminController.listDeliveryZones);
router.post(
  '/delivery-zones',
  requireAdminRole('OWNER'),
  validate({ body: deliveryZoneBodySchema }),
  adminController.createDeliveryZone
);
router.put(
  '/delivery-zones/:id',
  requireAdminRole('OWNER'),
  validate({ params: uuidParamSchema, body: deliveryZoneUpdateSchema }),
  adminController.updateDeliveryZone
);
router.delete(
  '/delivery-zones/:id',
  requireAdminRole('OWNER'),
  validate({ params: uuidParamSchema }),
  adminController.deleteDeliveryZone
);

// Coupons
router.get('/coupons', requireAdminRole('OWNER', 'STAFF'), adminController.listCoupons);
router.post(
  '/coupons',
  requireAdminRole('OWNER'),
  validate({ body: couponBodySchema }),
  adminController.createCoupon
);
router.put(
  '/coupons/:id',
  requireAdminRole('OWNER'),
  validate({ params: uuidParamSchema, body: couponUpdateSchema }),
  adminController.updateCoupon
);
router.delete(
  '/coupons/:id',
  requireAdminRole('OWNER'),
  validate({ params: uuidParamSchema }),
  adminController.deleteCoupon
);

// Settings
router.get('/settings', requireAdminRole('OWNER', 'STAFF'), adminController.getSettings);
router.patch(
  '/settings',
  requireAdminRole('OWNER'),
  validate({ body: settingsPatchSchema }),
  adminController.updateSettings
);

// Sales Reports
router.get(
  '/reports/daily',
  requireAdminRole('OWNER', 'STAFF'),
  validate({ query: dailyReportQuerySchema }),
  adminController.getDailyReport
);
router.get(
  '/reports/range',
  requireAdminRole('OWNER'),
  validate({ query: rangeReportQuerySchema }),
  adminController.getRangeReport
);

module.exports = router;
