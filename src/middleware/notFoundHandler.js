const AppError = require('../utils/AppError');

/**
 * 404 Not Found Middleware
 * Intercepts requests that did not match any registered routes
 */
const notFoundHandler = (req, res, next) => {
  next(new AppError(`Route ${req.method} ${req.originalUrl} not found`, 404));
};

module.exports = notFoundHandler;
