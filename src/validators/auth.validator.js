const { z } = require('zod');
const { isValidPhone, normalizePhone } = require('../utils/phone');

const phoneSchema = z
  .string()
  .trim()
  .min(8, 'Phone number is too short')
  .max(20, 'Phone number is too long')
  .refine(isValidPhone, 'Enter a valid Indian mobile number (e.g. 9025811793 or +919025811793)')
  .transform(normalizePhone);

const sendOtpSchema = z.object({
  phone: phoneSchema,
});

const verifyOtpSchema = z.object({
  phone: phoneSchema,
  otp: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, 'OTP must be a 4 to 6 digit code'),
  name: z.string().trim().min(2).max(80).optional(),
});

const adminLoginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(6, 'Password is required').max(128),
});

module.exports = {
  phoneSchema,
  sendOtpSchema,
  verifyOtpSchema,
  adminLoginSchema,
};
