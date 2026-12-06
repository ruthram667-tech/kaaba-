const express = require('express');
const publicController = require('../controllers/public.controller');
const { validate } = require('../middleware/validate');
const { validateCouponSchema } = require('../validators/catalog.validator');

const router = express.Router();

router.get('/menu', publicController.getMenu);
router.get('/settings/public', publicController.getPublicSettings);
router.get('/delivery-zones', publicController.getDeliveryZones);
router.post(
  '/coupons/validate',
  validate({ body: validateCouponSchema }),
  publicController.validateCoupon
);

module.exports = router;
