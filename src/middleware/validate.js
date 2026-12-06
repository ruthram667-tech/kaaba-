const { ZodError } = require('zod');
const { AppError } = require('../utils/errors');

function formatZodIssues(issues) {
  return issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

function validate({ body, query, params }) {
  return (req, _res, next) => {
    try {
      if (params) {
        req.params = params.parse(req.params);
      }
      if (query) {
        req.query = query.parse(req.query);
      }
      if (body) {
        req.body = body.parse(req.body);
      }
      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        return next(
          new AppError(400, 'Validation failed', 'VALIDATION_ERROR', formatZodIssues(err.issues))
        );
      }
      return next(err);
    }
  };
}

module.exports = {
  validate,
};
