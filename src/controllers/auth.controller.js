const authService = require('../services/auth.service');
const { setRefreshTokenCookie, clearRefreshTokenCookie } = require('../utils/token');
const { sendResponse } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * Extract device metadata from request
 */
const getDeviceInfo = (req) => ({
  ipAddress: req.ip || req.connection?.remoteAddress || null,
  userAgent: req.headers['user-agent'] || null,
});

/**
 * Extract refresh token from request body or cookies
 */
const getRefreshToken = (req) => req.body?.refreshToken || req.cookies?.refreshToken || null;

/**
 * @desc    Register a new fan account
 * @route   POST /api/v1/auth/register
 * @access  Public
 */
const register = asyncHandler(async (req, res) => {
  const deviceInfo = getDeviceInfo(req);
  const { user, accessToken, refreshToken } = await authService.register(req.body, deviceInfo);

  setRefreshTokenCookie(res, refreshToken);

  return sendResponse(res, 201, 'User registered successfully', {
    user,
    accessToken,
    refreshToken,
  });
});

/**
 * @desc    Authenticate with email and password
 * @route   POST /api/v1/auth/login
 * @access  Public
 */
const login = asyncHandler(async (req, res) => {
  const deviceInfo = getDeviceInfo(req);
  const { user, accessToken, refreshToken } = await authService.login(req.body, deviceInfo);

  setRefreshTokenCookie(res, refreshToken);

  return sendResponse(res, 200, 'Login successful', {
    user,
    accessToken,
    refreshToken,
  });
});

/**
 * @desc    Rotate and refresh access token
 * @route   POST /api/v1/auth/refresh
 * @access  Public (Requires valid refresh token)
 */
const refresh = asyncHandler(async (req, res) => {
  const rawToken = getRefreshToken(req);
  const deviceInfo = getDeviceInfo(req);

  const { accessToken, refreshToken, user } = await authService.refresh(rawToken, deviceInfo);

  setRefreshTokenCookie(res, refreshToken);

  return sendResponse(res, 200, 'Session refreshed successfully', {
    user,
    accessToken,
    refreshToken,
  });
});

/**
 * @desc    Log out current session
 * @route   POST /api/v1/auth/logout
 * @access  Public
 */
const logout = asyncHandler(async (req, res) => {
  const rawToken = getRefreshToken(req);
  await authService.logout(rawToken);

  clearRefreshTokenCookie(res);

  return sendResponse(res, 200, 'Logged out successfully', null);
});

/**
 * @desc    Log out all active sessions across all devices
 * @route   POST /api/v1/auth/logout-all
 * @access  Private
 */
const logoutAll = asyncHandler(async (req, res) => {
  await authService.logoutAll(req.user._id);

  clearRefreshTokenCookie(res);

  return sendResponse(res, 200, 'All sessions terminated successfully', null);
});

/**
 * @desc    Change password and revoke other sessions
 * @route   POST /api/v1/auth/change-password
 * @access  Private
 */
const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  const result = await authService.changePassword(req.user._id, currentPassword, newPassword);

  clearRefreshTokenCookie(res);

  return sendResponse(res, 200, result.message, null);
});

/**
 * @desc    Get currently logged-in user profile
 * @route   GET /api/v1/auth/me
 * @access  Private
 */
const getMe = asyncHandler(async (req, res) => {
  const user = await authService.getMe(req.user._id);
  return sendResponse(res, 200, 'User profile retrieved', { user });
});

module.exports = {
  register,
  login,
  refresh,
  logout,
  logoutAll,
  changePassword,
  getMe,
};
