const multer = require('multer');
const { AppError } = require('../utils/errors');
const { logError } = require('../utils/logger');

function notFoundHandler(req, res) {
  res.status(404).json({
    error: 'Route not found',
    path: req.originalUrl,
  });
}

function errorHandler(err, req, res, _next) {
  // Always log stack and error context on the server only (secrets/OTPs/DB URLs redacted)
  logError('Request error', {
    method: req.method,
    path: req.originalUrl.split('?')[0],
    statusCode: err.statusCode || 500,
    errorCode: err.code,
    error: err,
  });

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Image size must be 5 MB or less'
        : err.message;
    return res.status(400).json({
      error: message,
      code: 'UPLOAD_ERROR',
    });
  }

  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({
      error: 'Malformed JSON request body',
      code: 'INVALID_JSON',
    });
  }

  // Prisma database connectivity / configuration failures
  if (
    err.name === 'PrismaClientInitializationError' ||
    err.name === 'PrismaClientRustPanicError' ||
    ['P1000', 'P1001', 'P1002', 'P1003', 'P1017'].includes(err.code)
  ) {
    return res.status(503).json({
      error: process.env.DATABASE_URL
        ? 'Database unavailable. Please try again shortly.'
        : 'Database not configured',
      code: 'DATABASE_UNAVAILABLE',
    });
  }

  // Prisma known query errors
  if (err.code === 'P2002') {
    return res.status(409).json({
      error: 'A record with this unique value already exists',
      code: 'CONFLICT',
    });
  }

  if (err.code === 'P2025') {
    return res.status(404).json({
      error: 'Requested record was not found',
      code: 'NOT_FOUND',
    });
  }

  if (err.code === 'P2003') {
    return res.status(400).json({
      error: 'Referenced record does not exist or cannot be removed while in use',
      code: 'REFERENCE_ERROR',
    });
  }

  if (err.message && err.message.includes('CORS')) {
    return res.status(403).json({
      error: 'Origin not allowed',
      code: 'CORS_FORBIDDEN',
    });
  }

  return res.status(500).json({
    error: 'Internal server error',
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
