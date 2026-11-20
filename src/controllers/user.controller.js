const userService = require('../services/user.service');
const { sendResponse } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Get current user's profile
 * @route   GET /api/v1/users/me
 * @access  Private
 */
const getMyProfile = asyncHandler(async (req, res) => {
  const user = await userService.getMyProfile(req.user._id);
  return sendResponse(res, 200, 'Profile retrieved successfully', { user });
});

/**
 * @desc    Update current user's profile
 * @route   PATCH /api/v1/users/me
 * @access  Private
 */
const updateMyProfile = asyncHandler(async (req, res) => {
  const user = await userService.updateProfile(req.user._id, req.body);
  return sendResponse(res, 200, 'Profile updated successfully', { user });
});

/**
 * @desc    Upload avatar image
 * @route   PATCH /api/v1/users/me/avatar
 * @access  Private
 */
const updateAvatar = asyncHandler(async (req, res) => {
  const user = await userService.updateAvatar(req.user._id, req.file);
  return sendResponse(res, 200, 'Avatar updated successfully', {
    avatarUrl: user.avatarUrl,
    user,
  });
});

/**
 * @desc    Soft-delete user account
 * @route   DELETE /api/v1/users/me
 * @access  Private
 */
const deleteMyAccount = asyncHandler(async (req, res) => {
  const result = await userService.deleteAccount(req.user._id);
  return sendResponse(res, 200, result.message, null);
});

/**
 * @desc    Get user public profile
 * @route   GET /api/v1/users/:id/public
 * @access  Public
 */
const getPublicProfile = asyncHandler(async (req, res) => {
  const user = await userService.getPublicProfile(req.params.id);
  return sendResponse(res, 200, 'Public profile retrieved', { user });
});

module.exports = {
  getMyProfile,
  updateMyProfile,
  updateAvatar,
  deleteMyAccount,
  getPublicProfile,
};
