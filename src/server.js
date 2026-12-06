const http = require('http');
const app = require('./app');
const prisma = require('./config/prisma');
const { env, RESTAURANT_INFO } = require('./config/env');
const { initSocket } = require('./config/socket');
const { logInfo, logError } = require('./utils/logger');

// Export Express app for serverless platforms and tests; only listen on non-Vercel servers
if (!env.isVercel && require.main === module) {
  const server = http.createServer(app);
  if (env.enableSockets) {
    initSocket(server);
  }

  server.listen(env.port, () => {
    logInfo(`${RESTAURANT_INFO.name} backend started`, {
      port: env.port,
      env: env.nodeEnv,
      timezone: RESTAURANT_INFO.timezone,
      socketsEnabled: env.enableSockets,
    });
  });

  async function shutdown(signal) {
    logInfo(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      try {
        await prisma.$disconnect();
        logInfo('Database connection closed.');
        process.exit(0);
      } catch (err) {
        logError('Error during shutdown', err);
        process.exit(1);
      }
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

module.exports = app;
