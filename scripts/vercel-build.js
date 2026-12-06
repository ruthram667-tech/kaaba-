const { execSync } = require('node:child_process');

function run(command, env = process.env) {
  console.log(`[vercel-build] Running: ${command}`);
  execSync(command, { stdio: 'inherit', env });
}

// 1. Always generate Prisma Client (succeeds even if DATABASE_URL is not set yet)
run('npx prisma generate');

// 2. When DATABASE_URL is set in Vercel, automatically run migrations & idempotent seed
if (process.env.DATABASE_URL) {
  const dbEnv = {
    ...process.env,
    // Allow single-URL setup in Vercel if user hasn't added a separate DIRECT_URL
    DIRECT_URL: process.env.DIRECT_URL || process.env.DATABASE_URL,
  };
  run('npx prisma migrate deploy', dbEnv);
  run('node prisma/seed.js', dbEnv);
} else {
  console.log(
    '[vercel-build] DATABASE_URL is not set yet — skipping migrations & seed until you add it in Vercel Environment Variables and redeploy.'
  );
}
