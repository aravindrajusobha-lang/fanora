const { User, RefreshToken } = require('../models');
const {
  hashToken,
  generateRandomToken,
  generateAccessToken,
} = require('../utils/token');
const AppError = require('../utils/AppError');
const env = require('../config/env');

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Register a new user account
 * Enforces security rule: Client-sent roles are completely ignored; default role is 'fan'
 */
const register = async (userData, deviceInfo = {}) => {
  const { username, email, password, displayName } = userData;

  // 1. Verify username and email availability
  const existingUser = await User.findOne({
    $or: [{ email: email.toLowerCase() }, { username: username.toLowerCase() }],
  });

  if (existingUser) {
    if (existingUser.email === email.toLowerCase()) {
      throw new AppError('An account with this email address already exists', 409);
    }
    throw new AppError('This username is already taken', 409);
  }

  // 2. Persist new user with strictly hardcoded fan role
  const user = await User.create({
    username,
    email,
    password,
    displayName,
    roles: ['fan'], // Never trust client roles
  });

  // 3. Issue access token and rotating refresh token
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRandomToken();
  const tokenHash = hashToken(refreshToken);

  await RefreshToken.create({
    user: user._id,
    tokenHash,
    deviceInfo,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  });

  return {
    user,
    accessToken,
    refreshToken,
  };
};

/**
 * Authenticate user with email and password
 * Features account lockout on repeated failed attempts & generic error messaging
 */
const login = async ({ email, password }, deviceInfo = {}) => {
  // 1. Fetch user by email including hidden password field
  const user = await User.findOne({ email: email.toLowerCase(), isDeleted: false }).select('+password');

  // Generic authentication failure response to avoid user enumeration
  if (!user) {
    throw new AppError('Invalid email or password', 401);
  }

  // 2. Check if account is temporarily locked
  if (user.isLocked()) {
    const remainingMinutes = Math.ceil((user.lockUntil.getTime() - Date.now()) / (60 * 1000));
    throw new AppError(
      `Account is temporarily locked due to repeated failed login attempts. Please try again in ${remainingMinutes} minute(s).`,
      423
    );
  }

  // 3. Verify password
  const isMatch = await user.comparePassword(password);

  if (!isMatch) {
    // Increment failed login attempts
    user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;

    // Apply temporary lockout if threshold reached
    if (user.failedLoginAttempts >= env.MAX_FAILED_LOGIN_ATTEMPTS) {
      user.lockUntil = new Date(Date.now() + env.LOCK_TIME_MINUTES * 60 * 1000);
    }

    await user.save();
    throw new AppError('Invalid email or password', 401);
  }

  // 4. Successful login: reset failed counters and update lastLoginAt
  if (user.failedLoginAttempts > 0 || user.lockUntil) {
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
  }
  user.lastLoginAt = new Date();
  await user.save();

  // 5. Issue session tokens
  const accessToken = generateAccessToken(user);
  const refreshToken = generateRandomToken();
  const tokenHash = hashToken(refreshToken);

  await RefreshToken.create({
    user: user._id,
    tokenHash,
    deviceInfo,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  });

  return {
    user,
    accessToken,
    refreshToken,
  };
};

/**
 * Rotate refresh token with reuse detection
 * If a revoked token is presented, the entire token family is revoked to mitigate replay attacks
 */
const refresh = async (rawRefreshToken, deviceInfo = {}) => {
  if (!rawRefreshToken) {
    throw new AppError('Refresh token is required', 401);
  }

  const tokenHash = hashToken(rawRefreshToken);
  const tokenRecord = await RefreshToken.findOne({ tokenHash });

  if (!tokenRecord) {
    throw new AppError('Invalid or expired refresh token', 401);
  }

  // REUSE DETECTION: If token was already revoked, an adversary may have stolen it
  if (tokenRecord.revokedAt) {
    // Revoke every active token belonging to this user
    await RefreshToken.updateMany(
      { user: tokenRecord.user, revokedAt: null },
      { revokedAt: new Date() }
    );

    throw new AppError(
      'Refresh token reuse detected. All active sessions have been terminated for security. Please log in again.',
      403
    );
  }

  // Expiration check
  if (tokenRecord.expiresAt < new Date()) {
    throw new AppError('Refresh token has expired. Please log in again.', 401);
  }

  // Fetch active user
  const user = await User.findById(tokenRecord.user);
  if (!user || user.isDeleted || !user.isActive) {
    throw new AppError('User session is invalid or user account has been deactivated.', 401);
  }

  // Rotate token: issue new refresh token & access token
  const newRefreshToken = generateRandomToken();
  const newTokenHash = hashToken(newRefreshToken);

  // Mark old token as revoked and link to its successor
  tokenRecord.revokedAt = new Date();
  tokenRecord.replacedByTokenHash = newTokenHash;
  await tokenRecord.save();

  // Create new active refresh token record
  await RefreshToken.create({
    user: user._id,
    tokenHash: newTokenHash,
    deviceInfo,
    expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
  });

  const newAccessToken = generateAccessToken(user);

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    user,
  };
};

/**
 * Revoke the current refresh token upon single-device logout
 */
const logout = async (rawRefreshToken) => {
  if (!rawRefreshToken) return;

  const tokenHash = hashToken(rawRefreshToken);
  await RefreshToken.findOneAndUpdate(
    { tokenHash, revokedAt: null },
    { revokedAt: new Date() }
  );
};

/**
 * Revoke all refresh tokens for a user across all devices/sessions
 */
const logoutAll = async (userId) => {
  await RefreshToken.updateMany(
    { user: userId, revokedAt: null },
    { revokedAt: new Date() }
  );
};

/**
 * Change user password and revoke all other sessions
 */
const changePassword = async (userId, currentPassword, newPassword) => {
  const user = await User.findById(userId).select('+password');
  if (!user || user.isDeleted) {
    throw new AppError('User not found', 404);
  }

  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    throw new AppError('Current password is incorrect', 401);
  }

  user.password = newPassword;
  await user.save();

  // Revoke all sessions so stolen credentials or old devices are kicked out
  await logoutAll(userId);

  return { message: 'Password changed successfully. All other sessions have been logged out.' };
};

/**
 * Get profile data of the currently authenticated user
 */
const getMe = async (userId) => {
  const user = await User.findById(userId);
  if (!user || user.isDeleted) {
    throw new AppError('User profile not found', 404);
  }
  return user;
};

module.exports = {
  register,
  login,
  refresh,
  logout,
  logoutAll,
  changePassword,
  getMe,
};
