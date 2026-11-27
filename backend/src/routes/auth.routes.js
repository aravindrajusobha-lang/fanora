const express = require('express');
const authController = require('../controllers/auth.controller');
const validate = require('../middleware/validate');
const {
  registerSchema,
  loginSchema,
  changePasswordSchema,
  refreshSchema,
} = require('../validators/auth.validator');
const { authenticate } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const env = require('../config/env');

const router = express.Router();

// Apply stricter rate limiter to sensitive endpoints (bypassed in test environment)
const rateLimiter = env.NODE_ENV === 'test' ? (req, res, next) => next() : authLimiter;

// Public authentication routes
router.post('/register', rateLimiter, validate(registerSchema), authController.register);
router.post('/login', rateLimiter, validate(loginSchema), authController.login);
router.post('/refresh', rateLimiter, validate(refreshSchema), authController.refresh);
router.post('/logout', authController.logout);

// Protected routes (requires valid access token)
router.post('/logout-all', authenticate, authController.logoutAll);
router.post(
  '/change-password',
  authenticate,
  validate(changePasswordSchema),
  authController.changePassword
);
router.get('/me', authenticate, authController.getMe);

module.exports = router;
