const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { env } = require('../config/env');
const { AppError } = require('../utils/errors');
const { maskPhone } = require('../utils/phone');
const { logWarn } = require('../utils/logger');
const { sendOtpSms } = require('./notification.service');

const BCRYPT_ROUNDS = 10;

function generateOtpCode() {
  if (env.otp.isDemoMode && /^\d{4,6}$/.test(env.otp.demoOtp)) {
    return env.otp.demoOtp;
  }
  return String(crypto.randomInt(100000, 1000000));
}

async function sendOtp(phone) {
  const code = generateOtpCode();
  const codeHash = await bcrypt.hash(code, BCRYPT_ROUNDS);
  const expiresAt = new Date(Date.now() + env.otp.ttlMinutes * 60 * 1000);

  await prisma.$transaction([
    prisma.oTP.deleteMany({ where: { phone } }),
    prisma.oTP.create({
      data: {
        phone,
        codeHash,
        expiresAt,
        attempts: 0,
      },
    }),
  ]);

  await sendOtpSms(phone, code);

  return {
    phone: maskPhone(phone),
    expiresInSeconds: env.otp.ttlMinutes * 60,
    ...(env.otp.isDemoMode ? { demoMode: true, demoOtp: code } : {}),
  };
}

async function verifyOtp({ phone, otp, name }) {
  // In serverless Demo Mode (in-memory across Lambda containers), allow fixed demo OTP directly
  const isDemoBypass = env.isDemoStore && env.otp.isDemoMode && otp === env.otp.demoOtp;

  if (!isDemoBypass) {
    const record = await prisma.oTP.findFirst({
      where: { phone },
      orderBy: { createdAt: 'desc' },
    });

    if (!record) {
      throw new AppError(401, 'No active OTP found for this phone. Please request a new OTP.', 'OTP_NOT_FOUND');
    }

    if (record.expiresAt.getTime() <= Date.now()) {
      await prisma.oTP.deleteMany({ where: { phone } });
      throw new AppError(401, 'OTP has expired. Please request a new OTP.', 'OTP_EXPIRED');
    }

    if (record.attempts >= env.otp.maxAttempts) {
      await prisma.oTP.deleteMany({ where: { phone } });
      throw new AppError(429, 'Maximum OTP verification attempts exceeded. Request a new OTP.', 'OTP_ATTEMPTS_EXCEEDED');
    }

    const isMatch = await bcrypt.compare(otp, record.codeHash);
    if (!isMatch) {
      await prisma.oTP.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      logWarn('Invalid OTP verification attempt', { phone: maskPhone(phone) });
      throw new AppError(401, 'Invalid OTP code', 'INVALID_OTP');
    }
  }

  // Single-use OTP: remove after successful verification
  await prisma.oTP.deleteMany({ where: { phone } });

  const existingUser = await prisma.user.findUnique({ where: { phone } });
  let user;
  if (existingUser) {
    user = name
      ? await prisma.user.update({
          where: { id: existingUser.id },
          data: { name },
          select: { id: true, name: true, phone: true, createdAt: true },
        })
      : {
          id: existingUser.id,
          name: existingUser.name,
          phone: existingUser.phone,
          createdAt: existingUser.createdAt,
        };
  } else {
    user = await prisma.user.create({
      data: {
        phone,
        name: name || 'Customer',
      },
      select: { id: true, name: true, phone: true, createdAt: true },
    });
  }

  if (!env.jwtSecret) {
    throw new AppError(503, 'Server JWT_SECRET is not configured', 'SERVER_MISCONFIGURED');
  }

  const token = jwt.sign(
    {
      sub: user.id,
      phone: user.phone,
      tokenType: 'customer',
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );

  return { token, user };
}

module.exports = {
  sendOtp,
  verifyOtp,
};
