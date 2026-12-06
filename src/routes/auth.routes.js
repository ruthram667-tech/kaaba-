const express = require('express');
const authController = require('../controllers/auth.controller');
const { validate } = require('../middleware/validate');
const { authenticateCustomer } = require('../middleware/auth');
const {
  otpSendIpLimiter,
  otpSendPhoneLimiter,
  otpVerifyLimiter,
} = require('../middleware/rateLimiters');
const { sendOtpSchema, verifyOtpSchema } = require('../validators/auth.validator');

const router = express.Router();

router.post(
  '/send-otp',
  otpSendIpLimiter,
  validate({ body: sendOtpSchema }),
  otpSendPhoneLimiter,
  authController.sendOtp
);

router.post(
  '/verify-otp',
  otpVerifyLimiter,
  validate({ body: verifyOtpSchema }),
  authController.verifyOtp
);

router.get('/me', authenticateCustomer, authController.getMe);

module.exports = router;
