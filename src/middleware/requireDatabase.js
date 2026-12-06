function requireDatabase(_req, res, next) {
  if (!process.env.DATABASE_URL && process.env.REQUIRE_DATABASE === 'true') {
    return res.status(503).json({
      error: 'Database not configured',
    });
  }
  return next();
}

module.exports = {
  requireDatabase,
};
