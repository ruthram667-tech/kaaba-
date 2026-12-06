const { asyncHandler } = require('../utils/asyncHandler');
const otpService = require('../services/otp.service');

const sendOtp = asyncHandler(async (req, res) => {
  const result = await otpService.sendOtp(req.body.phone);
  res.json({
    message: 'OTP sent successfully',
    ...result,
  });
});

const verifyOtp = asyncHandler(async (req, res) => {
  const result = await otpService.verifyOtp(req.body);
  res.json(result);
});

const getMe = asyncHandler(async (req, res) => {
  res.json({ user: req.user });
});

module.exports = {
  sendOtp,
  verifyOtp,
  getMe,
};
