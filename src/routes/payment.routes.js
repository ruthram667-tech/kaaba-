const express = require('express');
const paymentController = require('../controllers/payment.controller');
const { authenticateCustomer } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { createRazorpayOrderSchema } = require('../validators/order.validator');

const router = express.Router();

router.post(
  '/razorpay/create',
  authenticateCustomer,
  validate({ body: createRazorpayOrderSchema }),
  paymentController.createRazorpayOrder
);

// Raw body verification is wired in app.js via express.json verify hook (or express.raw)
router.post('/razorpay/webhook', paymentController.razorpayWebhook);

module.exports = router;
