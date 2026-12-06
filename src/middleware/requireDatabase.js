function requireDatabase(_req, res, next) {
  if (!process.env.DATABASE_URL) {
    return res.status(503).json({
      error: 'Database not configured',
    });
  }
  return next();
}

module.exports = {
  requireDatabase,
};
