const multer = require('multer');
const { AppError } = require('../utils/errors');
const { logError } = require('../utils/logger');

function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found`,
    },
  });
}

function errorHandler(err, req, res, _next) {
  // Never log raw request bodies (they may include OTPs, passwords, or payment info)
  const safeMeta = {
    method: req.method,
    path: req.originalUrl,
    statusCode: err.statusCode || 500,
    code: err.code,
    message: err.message,
  };

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logError('Application error', { ...safeMeta, err });
    }
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Image size must be 5 MB or less'
        : err.message;
    return res.status(400).json({
      error: {
        code: 'UPLOAD_ERROR',
        message,
      },
    });
  }

  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
  }

  // Prisma known errors
  if (err.code === 'P2002') {
    return res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'A record with this unique value already exists',
      },
    });
  }

  if (err.code === 'P2025') {
    return res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Requested record was not found',
      },
    });
  }

  if (err.code === 'P2003') {
    return res.status(400).json({
      error: {
        code: 'REFERENCE_ERROR',
        message: 'Referenced record does not exist or cannot be removed while in use',
      },
    });
  }

  if (err.message && err.message.includes('CORS')) {
    return res.status(403).json({
      error: {
        code: 'CORS_FORBIDDEN',
        message: 'Origin not allowed',
      },
    });
  }

  logError('Unhandled server error', { ...safeMeta, err });
  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred',
    },
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
