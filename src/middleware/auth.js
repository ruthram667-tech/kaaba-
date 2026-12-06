const jwt = require('jsonwebtoken');
const prisma = require('../config/prisma');
const { env } = require('../config/env');
const { AppError } = require('../utils/errors');

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

async function authenticateCustomer(req, _res, next) {
  try {
    if (!env.jwtSecret) {
      return next(new AppError(503, 'Server JWT_SECRET is not configured', 'SERVER_MISCONFIGURED'));
    }
    const token = extractBearerToken(req);
    if (!token) {
      return next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
    }

    let payload;
    try {
      payload = jwt.verify(token, env.jwtSecret);
    } catch {
      return next(new AppError(401, 'Invalid or expired token', 'INVALID_TOKEN'));
    }

    if (payload.tokenType !== 'customer' || !payload.sub) {
      return next(new AppError(401, 'Invalid customer token', 'INVALID_TOKEN'));
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, phone: true },
    });

    if (!user) {
      return next(new AppError(401, 'Customer account not found', 'UNAUTHORIZED'));
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

async function authenticateAdmin(req, _res, next) {
  try {
    if (!env.jwtAdminSecret) {
      return next(new AppError(503, 'Server JWT_ADMIN_SECRET is not configured', 'SERVER_MISCONFIGURED'));
    }
    const token = extractBearerToken(req);
    if (!token) {
      return next(new AppError(401, 'Admin authentication required', 'UNAUTHORIZED'));
    }

    let payload;
    try {
      payload = jwt.verify(token, env.jwtAdminSecret);
    } catch {
      return next(new AppError(401, 'Invalid or expired admin token', 'INVALID_TOKEN'));
    }

    if (payload.tokenType !== 'admin' || !payload.sub) {
      return next(new AppError(401, 'Invalid admin token', 'INVALID_TOKEN'));
    }

    const admin = await prisma.admin.findUnique({
      where: { id: payload.sub },
      select: { id: true, name: true, phone: true, role: true },
    });

    if (!admin) {
      return next(new AppError(401, 'Admin account not found', 'UNAUTHORIZED'));
    }

    req.admin = admin;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireAdminRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.admin) {
      return next(new AppError(401, 'Admin authentication required', 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.admin.role)) {
      return next(
        new AppError(
          403,
          `Insufficient permissions. Required role: ${allowedRoles.join(' or ')}`,
          'FORBIDDEN'
        )
      );
    }
    return next();
  };
}

module.exports = {
  authenticateCustomer,
  authenticateAdmin,
  requireAdminRole,
};
