const rateLimit = require('express-rate-limit');
const env = require('../config/env');

/**
 * Global rate limiter for standard API routes
 */
const globalLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    res.status(options.statusCode).json({
      success: false,
      message: 'Too many requests from this IP address, please try again later.',
      data: null,
      errors: null,
    });
  },
});

/**
 * Stricter rate limiter specifically for authentication/sensitive routes
 */
const authLimiter = rateLimit({
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  max: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next, options) => {
    res.status(options.statusCode).json({
      success: false,
      message: 'Too many authentication attempts from this IP, please try again in 15 minutes.',
      data: null,
      errors: null,
    });
  },
});

module.exports = {
  globalLimiter,
  authLimiter,
};
