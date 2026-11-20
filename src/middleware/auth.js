const mongoose = require('mongoose');
const { verifyAccessToken } = require('../utils/token');
const { User } = require('../models');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Authentication Middleware
 * Extracts and validates JWT access token from Bearer Authorization header or cookie
 */
const authenticate = asyncHandler(async (req, res, next) => {
  let token = null;

  // 1. Check Authorization Bearer header
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies && req.cookies.accessToken) {
    // 2. Check cookies fallback
    token = req.cookies.accessToken;
  }

  if (!token) {
    return next(new AppError('Authentication required. Please provide a valid Bearer token.', 401));
  }

  // 3. Verify access token signature and expiration
  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError('Access token has expired. Please refresh your session.', 401));
    }
    return next(new AppError('Invalid or corrupted access token. Please log in again.', 401));
  }

  // 4. Verify user still exists in database and is active
  const user = await User.findById(decoded.id);
  if (!user || user.isDeleted || !user.isActive) {
    return next(new AppError('User belonging to this token no longer exists or is inactive.', 401));
  }

  // 5. Attach user object to request
  req.user = user;
  req.token = token;
  next();
});

/**
 * Role-Based Access Control (RBAC) Middleware
 * Checks if user's roles array contains at least one of the permitted roles
 * @param {...string} roles - Permitted roles (e.g. 'fan', 'creator', 'admin')
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !Array.isArray(req.user.roles)) {
      return next(new AppError('User roles not defined. Access denied.', 403));
    }

    const hasPermission = roles.some((role) => req.user.roles.includes(role));

    if (!hasPermission) {
      return next(
        new AppError(
          `Forbidden: Access requires one of the following roles: [${roles.join(', ')}]`,
          403
        )
      );
    }

    next();
  };
};

/**
 * Resource Ownership Verification Middleware
 * Ensures the authenticated user owns the target resource or is an admin
 *
 * @param {import('mongoose').Model | string} model - Mongoose model or model name
 * @param {string} [paramName='id'] - URL parameter key holding resource ID
 * @param {string} [ownerField='user'] - Document field referencing owner user ID
 */
const requireOwnership = (model, paramName = 'id', ownerField = 'user') => {
  return asyncHandler(async (req, res, next) => {
    const resourceId = req.params[paramName];

    if (!resourceId || !mongoose.Types.ObjectId.isValid(resourceId)) {
      return next(new AppError(`Invalid resource identifier for '${paramName}'`, 400));
    }

    // Resolve model if passed as string name
    const Model = typeof model === 'string' ? mongoose.model(model) : model;
    const document = await Model.findById(resourceId);

    if (!document) {
      return next(new AppError(`Resource '${Model.modelName}' not found with ID ${resourceId}`, 404));
    }

    // Admin users always bypass ownership checks
    if (req.user.roles.includes('admin')) {
      req.resource = document;
      return next();
    }

    // Resolve owner ID from document
    const ownerId = document[ownerField] ? document[ownerField].toString() : null;

    if (!ownerId || ownerId !== req.user._id.toString()) {
      return next(new AppError('Forbidden: You do not have permission to access or modify this resource', 403));
    }

    req.resource = document;
    next();
  });
};

/**
 * Optional Authentication Middleware
 * If token is present and valid, attaches req.user; otherwise proceeds with req.user = null
 */
const optionalAuthenticate = asyncHandler(async (req, res, next) => {
  let token = null;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
    token = req.headers.authorization.split(' ')[1];
  } else if (req.cookies && req.cookies.accessToken) {
    token = req.cookies.accessToken;
  }

  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = verifyAccessToken(token);
    const user = await User.findById(decoded.id);
    if (user && !user.isDeleted && user.isActive) {
      req.user = user;
      req.token = token;
    } else {
      req.user = null;
    }
  } catch (err) {
    req.user = null;
  }

  next();
});

module.exports = {
  authenticate,
  optionalAuthenticate,
  authorize,
  requireOwnership,
};

