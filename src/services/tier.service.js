const mongoose = require('mongoose');
const Tier = require('../models/Tier');
const CreatorProfile = require('../models/CreatorProfile');
const Subscription = require('../models/Subscription');
const AppError = require('../utils/AppError');

const MAX_TIERS_PER_CREATOR = 10;

/**
 * Service handling Tier management for creators
 */
class TierService {
  /**
   * Create a new subscription tier for an authenticated creator
   * @param {Object} currentUser - Authenticated user creating the tier
   * @param {Object} tierData - Validated tier creation input
   */
  async createTier(currentUser, tierData) {
    const creatorProfile = await CreatorProfile.findOne({
      user: currentUser._id,
      isDeleted: false,
    });

    if (!creatorProfile) {
      throw new AppError('Creator profile not found. Please register as a creator first.', 404);
    }

    // Enforce max active tiers per creator
    const activeTierCount = await Tier.countDocuments({
      creatorProfile: creatorProfile._id,
      isDeleted: false,
      isArchived: false,
    });

    if (activeTierCount >= MAX_TIERS_PER_CREATOR) {
      throw new AppError(
        `You have reached the maximum limit of ${MAX_TIERS_PER_CREATOR} active tiers per creator. Archive or delete existing tiers to create a new one.`,
        400
      );
    }

    // Default order to current count if not explicitly set
    const order = typeof tierData.order === 'number' ? tierData.order : activeTierCount;

    const tier = await Tier.create({
      creator: currentUser._id,
      creatorProfile: creatorProfile._id,
      title: tierData.title,
      description: tierData.description,
      priceAmount: tierData.priceAmount,
      currency: tierData.currency || 'USD',
      billingInterval: tierData.billingInterval || 'monthly',
      benefits: tierData.benefits || [],
      maxSubscribers: tierData.maxSubscribers ?? null,
      order,
    });

    return tier;
  }

  /**
   * List tiers belonging to a creator (public or authenticated)
   * @param {string} creatorId - Creator user ID or CreatorProfile ID
   * @param {Object} options - Query options (includeArchived, includeInactive)
   */
  async getCreatorTiers(creatorId, options = {}) {
    if (!mongoose.Types.ObjectId.isValid(creatorId)) {
      throw new AppError('Invalid creator ID format', 400);
    }

    let creatorProfile = await CreatorProfile.findOne({
      _id: creatorId,
      isDeleted: false,
    });

    if (!creatorProfile) {
      creatorProfile = await CreatorProfile.findOne({
        user: creatorId,
        isDeleted: false,
      });
    }

    if (!creatorProfile) {
      throw new AppError('Creator profile not found', 404);
    }

    const filter = {
      creatorProfile: creatorProfile._id,
      isDeleted: false,
    };

    if (options.includeArchived) {
      if (!options.includeInactive) {
        filter.$or = [{ isActive: true }, { isArchived: true }];
      }
    } else {
      filter.isArchived = false;
      if (!options.includeInactive) {
        filter.isActive = true;
      }
    }

    const tiers = await Tier.find(filter).sort({ order: 1, priceAmount: 1 });
    return tiers;
  }

  /**
   * Fetch single tier by ID
   * @param {string} tierId - Tier document ID
   */
  async getTierById(tierId) {
    if (!mongoose.Types.ObjectId.isValid(tierId)) {
      throw new AppError('Invalid tier ID format', 400);
    }

    const tier = await Tier.findOne({
      _id: tierId,
      isDeleted: false,
    }).populate('creator', 'username displayName avatarUrl');

    if (!tier) {
      throw new AppError('Tier not found', 404);
    }

    return tier;
  }

  /**
   * Update tier attributes.
   * NOTE: Tier updates affect ONLY future subscribers. Existing subscriptions retain
   * their subscribed priceAmount and billing terms in Subscription documents.
   * @param {string} tierId - Tier document ID
   * @param {Object} currentUser - Authenticated user
   * @param {Object} updateData - Whitelisted fields to update
   */
  async updateTier(tierId, currentUser, updateData) {
    if (!mongoose.Types.ObjectId.isValid(tierId)) {
      throw new AppError('Invalid tier ID format', 400);
    }

    const tier = await Tier.findOne({
      _id: tierId,
      isDeleted: false,
    });

    if (!tier) {
      throw new AppError('Tier not found', 404);
    }

    // Ownership check: Creator who owns the tier or platform admin
    const isOwner = tier.creator.toString() === currentUser._id.toString();
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isOwner && !isAdmin) {
      throw new AppError('You do not have permission to modify this tier', 403);
    }

    // Whitelist updatable fields
    const allowedFields = [
      'title',
      'description',
      'priceAmount',
      'currency',
      'billingInterval',
      'benefits',
      'maxSubscribers',
      'isActive',
      'isArchived',
      'order',
    ];

    allowedFields.forEach((field) => {
      if (updateData[field] !== undefined) {
        tier[field] = updateData[field];
      }
    });

    await tier.save();
    return tier;
  }

  /**
   * Delete or archive a tier.
   * Rule: If tier has active subscribers, it MUST be archived rather than permanently deleted
   * to protect active subscriber benefits and billing continuity.
   * @param {string} tierId - Tier document ID
   * @param {Object} currentUser - Authenticated user
   * @param {Object} options - Options (e.g. { block: boolean })
   */
  async deleteTier(tierId, currentUser, options = {}) {
    if (!mongoose.Types.ObjectId.isValid(tierId)) {
      throw new AppError('Invalid tier ID format', 400);
    }

    const tier = await Tier.findOne({
      _id: tierId,
      isDeleted: false,
    });

    if (!tier) {
      throw new AppError('Tier not found', 404);
    }

    // Ownership check
    const isOwner = tier.creator.toString() === currentUser._id.toString();
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isOwner && !isAdmin) {
      throw new AppError('You do not have permission to delete this tier', 403);
    }

    // Check for active or past_due subscribers
    const activeSubscribers = await Subscription.countDocuments({
      tier: tier._id,
      status: { $in: ['active', 'past_due'] },
    });

    if (activeSubscribers > 0) {
      // If client explicitly requested to block deletion instead of auto-archiving
      if (options.block === true) {
        throw new AppError(
          `Cannot delete tier with ${activeSubscribers} active subscriber(s). Tier must be archived instead.`,
          400
        );
      }

      // Archive rule: archive tier and deactivate new signups while preserving active subscribers
      tier.isArchived = true;
      tier.isActive = false;
      await tier.save();

      return {
        tier,
        archived: true,
        deleted: false,
        activeSubscribers,
        message: `Tier has ${activeSubscribers} active subscriber(s) and has been archived instead of deleted.`,
      };
    }

    // No active subscribers: safe soft-delete
    tier.isDeleted = true;
    tier.isActive = false;
    tier.deletedAt = new Date();
    await tier.save();

    return {
      tier,
      archived: false,
      deleted: true,
      activeSubscribers: 0,
      message: 'Tier deleted successfully.',
    };
  }

  /**
   * Reorder creator's tiers
   * @param {Object} currentUser - Authenticated creator
   * @param {Object} reorderData - { tierIds: string[] } or { tiers: [{ id, order }] }
   */
  async reorderTiers(currentUser, reorderData) {
    const items = reorderData.tierIds
      ? reorderData.tierIds.map((id, index) => ({ id, order: index }))
      : reorderData.tiers;

    const targetIds = items.map((item) => item.id);

    const existingTiers = await Tier.find({
      _id: { $in: targetIds },
      isDeleted: false,
    });

    if (existingTiers.length !== targetIds.length) {
      throw new AppError('One or more specified tiers do not exist or have been deleted', 400);
    }

    // Enforce ownership: each tier must belong to the current creator (or admin)
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    for (const t of existingTiers) {
      if (!isAdmin && t.creator.toString() !== currentUser._id.toString()) {
        throw new AppError('You do not have permission to reorder tiers belonging to another creator', 403);
      }
    }

    // Apply new order
    const updates = items.map((item) =>
      Tier.findByIdAndUpdate(item.id, { order: item.order }, { returnDocument: 'after' })
    );
    await Promise.all(updates);

    const updatedTiers = await Tier.find({
      _id: { $in: targetIds },
    }).sort({ order: 1 });

    return updatedTiers;
  }
}

module.exports = new TierService();
module.exports.MAX_TIERS_PER_CREATOR = MAX_TIERS_PER_CREATOR;
module.exports.TierService = TierService;
