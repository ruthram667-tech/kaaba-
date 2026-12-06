const { PrismaClient } = require('@prisma/client');

const globalForPrisma = globalThis;

function createPrismaClient() {
  return new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

// Single shared PrismaClient instance across serverless invocations and local/Render runs
const prisma = globalForPrisma.__kaabaPrisma || createPrismaClient();

if (!globalForPrisma.__kaabaPrisma) {
  globalForPrisma.__kaabaPrisma = prisma;
}

module.exports = prisma;
