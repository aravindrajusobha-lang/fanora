const mongoose = require('mongoose');
const { User, CreatorProfile } = require('../models');
const { storageService } = require('./storage.service');
const authService = require('./auth.service');
const AppError = require('../utils/AppError');

/**
 * Get current authenticated user's private profile
 */
const getMyProfile = async (userId) => {
  const user = await User.findOne({ _id: userId, isDeleted: false });
  if (!user) {
    throw new AppError('User profile not found or account is deactivated', 404);
  }
  return user;
};

/**
 * Update user's profile with strict field whitelisting
 */
const updateProfile = async (userId, updateData) => {
  const user = await User.findOne({ _id: userId, isDeleted: false });
  if (!user) {
    throw new AppError('User not found or account is deactivated', 404);
  }

  // Whitelist only allowed fields
  if (updateData.displayName !== undefined) {
    user.displayName = updateData.displayName;
  }
  if (updateData.bio !== undefined) {
    user.bio = updateData.bio;
  }

  await user.save();
  return user;
};

/**
 * Upload and update user avatar image
 */
const updateAvatar = async (userId, file) => {
  if (!file) {
    throw new AppError('Avatar file is required', 400);
  }

  const user = await User.findOne({ _id: userId, isDeleted: false });
  if (!user) {
    throw new AppError('User not found or account is deactivated', 404);
  }

  // Upload new avatar via storage abstraction
  const uploadResult = await storageService.upload(file, 'avatars');

  // Update user avatar URL
  user.avatarUrl = uploadResult.url;
  await user.save();

  return user;
};

/**
 * Soft delete account and revoke all active sessions
 */
const deleteAccount = async (userId) => {
  const user = await User.findOne({ _id: userId, isDeleted: false });
  if (!user) {
    throw new AppError('User account not found or already deleted', 404);
  }

  // Soft delete user
  user.isDeleted = true;
  user.deletedAt = new Date();
  await user.save();

  // If user is also a creator, soft delete their creator profile
  await CreatorProfile.findOneAndUpdate(
    { user: userId, isDeleted: false },
    { isDeleted: true, deletedAt: new Date() }
  );

  // Invalidate all active refresh tokens across all devices
  await authService.logoutAll(userId);

  return { message: 'Account deactivated successfully' };
};

/**
 * Get public profile of any user by ID
 */
const getPublicProfile = async (userId) => {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new AppError(`Invalid user ID '${userId}'`, 400);
  }

  const user = await User.findOne({ _id: userId, isDeleted: false }).select(
    '_id username displayName avatarUrl bio roles createdAt'
  );

  if (!user) {
    throw new AppError('User not found', 404);
  }

  return user;
};

module.exports = {
  getMyProfile,
  updateProfile,
  updateAvatar,
  deleteAccount,
  getPublicProfile,
};
