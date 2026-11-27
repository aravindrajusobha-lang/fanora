const mongoose = require('mongoose');
const { CreatorProfile, User, Tier } = require('../models');
const { parsePagination, formatPaginatedResponse } = require('../utils/pagination');
const AppError = require('../utils/AppError');

/**
 * Apply to become a creator
 * Rule: Creator role is strictly granted by the server only
 */
const becomeCreator = async (user, creatorData) => {
  // 1. Check if user already has an active creator profile
  const existingProfile = await CreatorProfile.findOne({
    user: user._id,
    isDeleted: false,
  });

  if (existingProfile) {
    throw new AppError('You already have an active creator profile', 409);
  }

  // 2. Check if pageName (handle) is already taken
  const pageNameConflict = await CreatorProfile.findOne({
    pageName: creatorData.pageName.toLowerCase(),
  });

  if (pageNameConflict) {
    throw new AppError(`The page handle '${creatorData.pageName}' is already taken`, 409);
  }

  // 3. Grant 'creator' role to user on the server
  if (!user.roles.includes('creator')) {
    user.roles.push('creator');
    await user.save();
  }

  // 4. Create and persist CreatorProfile
  const profile = await CreatorProfile.create({
    user: user._id,
    pageName: creatorData.pageName.toLowerCase(),
    displayName: creatorData.displayName,
    bio: creatorData.bio || '',
    category: creatorData.category,
    bannerUrl: creatorData.bannerUrl || null,
    avatarUrl: creatorData.avatarUrl || user.avatarUrl || null,
    socialLinks: creatorData.socialLinks || {},
    payoutSettings: creatorData.payoutSettings || { currency: 'USD' },
    isApproved: true, // Auto-approve for platform sandbox
  });

  return {
    profile,
    user,
  };
};

/**
 * List creators with search, category filtering, and pagination
 */
const getCreators = async (query = {}) => {
  const { page, limit, skip } = parsePagination(query, 12, 50);

  const filter = { isDeleted: false };

  // Filter by category
  if (query.category) {
    filter.category = query.category.toLowerCase();
  }

  // Text search on displayName or pageName
  if (query.search) {
    const searchRegex = new RegExp(query.search.trim(), 'i');
    filter.$or = [{ displayName: searchRegex }, { pageName: searchRegex }];
  }

  const [items, total] = await Promise.all([
    CreatorProfile.find(filter)
      .sort({ subscriberCount: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('user', '_id username displayName avatarUrl'),
    CreatorProfile.countDocuments(filter),
  ]);

  return formatPaginatedResponse(items, total, page, limit);
};

/**
 * Get creator profile by MongoDB ID or handle (pageName)
 */
const getCreatorById = async (identifier) => {
  const isObjectId = mongoose.Types.ObjectId.isValid(identifier);

  const query = isObjectId
    ? { $or: [{ _id: identifier }, { pageName: identifier.toLowerCase() }], isDeleted: false }
    : { pageName: identifier.toLowerCase(), isDeleted: false };

  const profile = await CreatorProfile.findOne(query).populate(
    'user',
    '_id username displayName avatarUrl bio roles createdAt'
  );

  if (!profile) {
    throw new AppError(`Creator profile '${identifier}' not found`, 404);
  }

  return profile;
};

/**
 * Update authenticated creator's own profile with whitelisted fields
 */
const updateMyCreatorProfile = async (userId, updateData) => {
  const profile = await CreatorProfile.findOne({ user: userId, isDeleted: false });

  if (!profile) {
    throw new AppError('Creator profile not found. Please create one first.', 404);
  }

  // Whitelist updatable fields
  if (updateData.displayName !== undefined) profile.displayName = updateData.displayName;
  if (updateData.bio !== undefined) profile.bio = updateData.bio;
  if (updateData.category !== undefined) profile.category = updateData.category;
  if (updateData.bannerUrl !== undefined) profile.bannerUrl = updateData.bannerUrl;
  if (updateData.avatarUrl !== undefined) profile.avatarUrl = updateData.avatarUrl;
  if (updateData.socialLinks !== undefined) {
    profile.socialLinks = { ...profile.socialLinks, ...updateData.socialLinks };
  }
  if (updateData.payoutSettings !== undefined) {
    profile.payoutSettings = { ...profile.payoutSettings, ...updateData.payoutSettings };
  }

  await profile.save();
  return profile;
};

/**
 * Get public metrics and statistics for a creator
 */
const getCreatorPublicStats = async (identifier) => {
  const profile = await getCreatorById(identifier);

  // Count active subscription tiers offered by this creator
  const activeTiersCount = await Tier.countDocuments({
    creatorProfile: profile._id,
    isActive: true,
    isDeleted: false,
  });

  return {
    creatorId: profile._id,
    pageName: profile.pageName,
    displayName: profile.displayName,
    category: profile.category,
    subscriberCount: profile.subscriberCount,
    postCount: profile.postCount,
    activeTiersCount,
    joinedAt: profile.createdAt,
  };
};

module.exports = {
  becomeCreator,
  getCreators,
  getCreatorById,
  updateMyCreatorProfile,
  getCreatorPublicStats,
};
