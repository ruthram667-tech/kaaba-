const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const { env } = require('./env');
const { logInfo, logWarn } = require('../utils/logger');

let ioInstance = null;

function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (!env.isProduction) return callback(null, true);
        if (env.corsOrigins.includes(origin)) return callback(null, true);
        return callback(new Error('Origin not allowed by Socket.IO CORS'));
      },
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('Unauthorized'));
      }

      const payload = jwt.verify(token, env.jwtAdminSecret);
      if (payload.tokenType !== 'admin' || !['OWNER', 'STAFF'].includes(payload.role)) {
        return next(new Error('Forbidden'));
      }

      socket.admin = payload;
      return next();
    } catch (err) {
      return next(new Error('Invalid admin token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    socket.join('admins');
    logInfo('Admin socket connected', { adminId: socket.admin?.sub, role: socket.admin?.role });

    socket.on('disconnect', () => {
      logInfo('Admin socket disconnected', { adminId: socket.admin?.sub });
    });
  });

  return ioInstance;
}

function getIO() {
  return ioInstance;
}

function emitAdminEvent(eventName, payload) {
  if (!ioInstance) return;
  try {
    ioInstance.to('admins').emit(eventName, payload);
  } catch (err) {
    logWarn('Failed to emit admin socket event', { eventName, error: err.message });
  }
}

module.exports = {
  initSocket,
  getIO,
  emitAdminEvent,
};
