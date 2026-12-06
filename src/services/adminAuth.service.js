const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { env } = require('../config/env');
const { AppError } = require('../utils/errors');
const { maskPhone } = require('../utils/phone');
const { logWarn } = require('../utils/logger');

async function loginAdmin({ phone, password }) {
  const admin = await prisma.admin.findUnique({ where: { phone } });
  if (!admin) {
    logWarn('Admin login failed: unknown phone', { phone: maskPhone(phone) });
    throw new AppError(401, 'Invalid phone number or password', 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(password, admin.passwordHash);
  if (!valid) {
    logWarn('Admin login failed: wrong password', { phone: maskPhone(phone) });
    throw new AppError(401, 'Invalid phone number or password', 'INVALID_CREDENTIALS');
  }

  if (!env.jwtAdminSecret) {
    throw new AppError(503, 'Server JWT_ADMIN_SECRET is not configured', 'SERVER_MISCONFIGURED');
  }

  const token = jwt.sign(
    {
      sub: admin.id,
      phone: admin.phone,
      role: admin.role,
      tokenType: 'admin',
    },
    env.jwtAdminSecret,
    { expiresIn: env.jwtAdminExpiresIn }
  );

  return {
    token,
    admin: {
      id: admin.id,
      name: admin.name,
      phone: admin.phone,
      role: admin.role,
    },
  };
}

module.exports = {
  loginAdmin,
};
