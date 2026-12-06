const { PrismaClient } = require('@prisma/client');
const { getDemoPrisma } = require('./demoStore');

const globalForPrisma = globalThis;

function createPrismaClient() {
  return new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

// Use real PostgreSQL PrismaClient when DATABASE_URL is configured (or explicitly required);
// otherwise run seamlessly in built-in zero-config demo mode so the client demo works without Supabase/Postgres.
const useDemoStore = !process.env.DATABASE_URL && process.env.REQUIRE_DATABASE !== 'true';

let prisma;
if (useDemoStore) {
  prisma = getDemoPrisma();
} else {
  prisma = globalForPrisma.__kaabaPrisma || createPrismaClient();
  if (!globalForPrisma.__kaabaPrisma) {
    globalForPrisma.__kaabaPrisma = prisma;
  }
}

module.exports = prisma;
