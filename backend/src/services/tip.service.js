const mongoose = require('mongoose');
const { Tip, User, CreatorProfile, Payment } = require('../models');
const { paymentProvider } = require('./paymentProvider.service');
const { parsePagination, formatPaginatedResponse } = require('../utils/pagination');
const env = require('../config/env');
const AppError = require('../utils/AppError');

/**
 * Service managing direct fan tips to creators
 */
class TipService {
  /**
   * Create a tip payment intent
   * Rules: Min/max limits, block self-tipping, status starts pending
   */
  async createTip(currentUser, tipData) {
    const creatorId = tipData.creatorId;

    if (!mongoose.Types.ObjectId.isValid(creatorId)) {
      throw new AppError('Invalid Creator ID format', 400);
    }

    // Resolve creator user and profile
    let creatorUser = await User.findById(creatorId);
    let creatorProfile = null;

    if (creatorUser) {
      creatorProfile = await CreatorProfile.findOne({
        user: creatorUser._id,
        isDeleted: false,
      });
    } else {
      creatorProfile = await CreatorProfile.findById(creatorId);
      if (creatorProfile) {
        creatorUser = await User.findById(creatorProfile.user);
      }
    }

    if (!creatorUser || !creatorProfile) {
      throw new AppError('Creator not found or creator profile is inactive', 404);
    }

    // Block self-tipping
    if (creatorUser._id.equals(currentUser._id)) {
      throw new AppError('You cannot tip yourself', 400);
    }

    // Create pending tip (status can NEVER be set to paid by client)
    const tip = await Tip.create({
      fan: currentUser._id,
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      amount: tipData.amount,
      currency: tipData.currency || 'USD',
      message: tipData.message || '',
      isAnonymous: tipData.isAnonymous ?? false,
      isPublic: tipData.isPublic ?? true,
      status: 'pending',
      isPaid: false,
      payment: null,
    });

    // Generate Payment Intent via payment provider abstraction
    const intent = await paymentProvider.createPaymentIntent({
      amount: tip.amount,
      currency: tip.currency,
      metadata: {
        tipId: tip._id.toString(),
        fanId: currentUser._id.toString(),
        creatorId: creatorUser._id.toString(),
      },
    });

    tip.paymentIntentId = intent.paymentIntentId;
    await tip.save();

    return {
      tip,
      paymentIntentId: intent.paymentIntentId,
      clientSecret: intent.clientSecret,
      gateway: intent.gateway,
    };
  }

  /**
   * Get tips sent by the authenticated fan
   */
  async getSentTips(currentUser, query = {}) {
    const { page, limit, skip } = parsePagination(query, 10, 50);

    const filter = { fan: currentUser._id };
    if (query.status) {
      filter.status = query.status;
    }

    const [items, total] = await Promise.all([
      Tip.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('creator', 'username displayName avatarUrl')
        .populate('creatorProfile', 'pageName displayName avatarUrl category')
        .populate('payment', 'amount currency platformFee status createdAt'),
      Tip.countDocuments(filter),
    ]);

    return formatPaginatedResponse(items, total, page, limit);
  }

  /**
   * Get tips received by the authenticated creator
   */
  async getReceivedTips(currentUser, query = {}) {
    const isCreator = currentUser.roles && currentUser.roles.includes('creator');
    if (!isCreator) {
      throw new AppError('Only creators can view received tips', 403);
    }

    const { page, limit, skip } = parsePagination(query, 10, 50);

    const filter = {
      creator: currentUser._id,
      isPaid: true, // Only show confirmed paid tips to creator
    };

    const [tips, total] = await Promise.all([
      Tip.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('fan', 'username displayName avatarUrl')
        .populate('payment', 'amount currency platformFee creatorEarnings createdAt'),
      Tip.countDocuments(filter),
    ]);

    // Mask anonymous tips for privacy
    const sanitizedItems = tips.map((tip) => {
      const obj = tip.toObject();
      if (obj.isAnonymous) {
        obj.fan = {
          _id: obj.fan ? obj.fan._id : null,
          username: 'Anonymous Fan',
          displayName: 'Anonymous',
          avatarUrl: null,
        };
      }
      return obj;
    });

    return formatPaginatedResponse(sanitizedItems, total, page, limit);
  }

  /**
   * Confirm tip payment from verified webhook
   */
  async confirmTipPayment({ tipId, paymentIntentId, transactionId, provider = 'sandbox' }) {
    const query = tipId
      ? { _id: tipId }
      : { paymentIntentId };

    const tip = await Tip.findOne(query);
    if (!tip) {
      return null;
    }

    if (tip.isPaid) {
      return { tip, alreadyPaid: true };
    }

    // Platform fee calculation
    const platformFeeRate = (env.PLATFORM_FEE_PERCENT || 5) / 100;
    const platformFee = Math.round(tip.amount * platformFeeRate);
    const creatorEarnings = tip.amount - platformFee;

    // Record Transaction
    const transaction = await Payment.create({
      fan: tip.fan,
      creator: tip.creator,
      type: 'tip',
      relatedId: tip._id,
      amount: tip.amount,
      currency: tip.currency,
      platformFee,
      creatorEarnings,
      status: 'succeeded',
      paymentGateway: provider,
      gatewayTransactionId: transactionId || `tx_tip_${tip._id}`,
      metadata: { tipId: tip._id, paymentIntentId: tip.paymentIntentId },
    });

    // Mark tip as confirmed
    tip.status = 'succeeded';
    tip.isPaid = true;
    tip.payment = transaction._id;
    await tip.save();

    return { tip, transaction, alreadyPaid: false };
  }
}

module.exports = new TipService();
