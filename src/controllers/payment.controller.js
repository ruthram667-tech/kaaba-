const { asyncHandler } = require('../utils/asyncHandler');
const paymentService = require('../services/payment.service');

const createRazorpayOrder = asyncHandler(async (req, res) => {
  const result = await paymentService.createRazorpayOrderForOrder(req.body.orderId, req.user.id);
  res.json(result);
});

const razorpayWebhook = asyncHandler(async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  const rawBody = req.rawBody || req.body;
  const result = await paymentService.handleRazorpayWebhook(rawBody, signature);
  res.json(result);
});

module.exports = {
  createRazorpayOrder,
  razorpayWebhook,
};
