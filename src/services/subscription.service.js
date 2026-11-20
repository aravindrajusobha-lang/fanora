const mongoose = require('mongoose');
const {
  Subscription,
  Tier,
  CreatorProfile,
  Payment,
  WebhookEvent,
} = require('../models');
const { paymentProvider } = require('./paymentProvider.service');
const { parsePagination, formatPaginatedResponse } = require('../utils/pagination');
const env = require('../config/env');
const AppError = require('../utils/AppError');

/**
 * Service managing subscription lifecycle, checkout sessions, and webhook processing
 */
class SubscriptionService {
  /**
   * Create checkout session and initialize pending subscription
   * Prevents duplicate active subscriptions to the same creator
   */
  async createSubscription(currentUser, { tierId }) {
    if (!mongoose.Types.ObjectId.isValid(tierId)) {
      throw new AppError('Invalid Tier ID format', 400);
    }

    const tier = await Tier.findOne({
      _id: tierId,
      isDeleted: false,
    });

    if (!tier) {
      throw new AppError('Tier not found or has been removed', 404);
    }

    if (!tier.isActive || tier.isArchived) {
      throw new AppError('This tier is currently archived or unavailable for new subscriptions', 400);
    }

    // Prevent creator from subscribing to their own tier
    if (tier.creator.toString() === currentUser._id.toString()) {
      throw new AppError('You cannot subscribe to your own tier', 400);
    }

    // Check tier subscriber limit
    if (tier.maxSubscribers && tier.currentSubscribers >= tier.maxSubscribers) {
      throw new AppError('This tier has reached its maximum subscriber capacity', 400);
    }

    // Prevent duplicate active/past-due subscriptions to the same creator
    const existingActiveSub = await Subscription.findOne({
      fan: currentUser._id,
      creator: tier.creator,
      isDeleted: false,
      status: { $in: ['active', 'past_due'] },
      currentPeriodEnd: { $gt: new Date() },
    });

    if (existingActiveSub) {
      throw new AppError(
        'You already have an active subscription to this creator. Please upgrade or change your tier instead.',
        409
      );
    }

    // Calculate initial period bounds
    const now = new Date();
    const periodEnd = new Date(now);
    if (tier.billingInterval === 'yearly') {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    }

    // Create pending subscription (Status can NEVER be set directly by client)
    const subscription = await Subscription.create({
      fan: currentUser._id,
      creator: tier.creator,
      creatorProfile: tier.creatorProfile,
      tier: tier._id,
      priceAmount: tier.priceAmount,
      currency: tier.currency,
      status: 'pending',
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: false,
    });

    // Generate checkout session via payment provider abstraction
    const session = await paymentProvider.createCheckoutSession({
      subscription,
      tier,
      fan: currentUser,
      creator: tier.creator,
    });

    subscription.gatewaySubscriptionId = session.sessionId;
    await subscription.save();

    return {
      subscription,
      sessionId: session.sessionId,
      checkoutUrl: session.checkoutUrl,
    };
  }

  /**
   * Get all subscriptions for the authenticated fan
   */
  async getMySubscriptions(currentUser, query = {}) {
    const { page, limit, skip } = parsePagination(query, 10, 50);

    const filter = {
      fan: currentUser._id,
      isDeleted: false,
    };

    if (query.status) {
      filter.status = query.status;
    }

    const [items, total] = await Promise.all([
      Subscription.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('tier', 'title description priceAmount currency billingInterval benefits')
        .populate('creatorProfile', 'pageName displayName avatarUrl category')
        .populate('creator', 'username displayName avatarUrl'),
      Subscription.countDocuments(filter),
    ]);

    return formatPaginatedResponse(items, total, page, limit);
  }

  /**
   * Get details of a single subscription
   * Enforces resource ownership (fan owner, creator, or admin)
   */
  async getSubscriptionById(subscriptionId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(subscriptionId)) {
      throw new AppError('Invalid subscription ID format', 400);
    }

    const subscription = await Subscription.findOne({
      _id: subscriptionId,
      isDeleted: false,
    })
      .populate('tier')
      .populate('creatorProfile')
      .populate('creator', 'username displayName avatarUrl')
      .populate('fan', 'username displayName avatarUrl');

    if (!subscription) {
      throw new AppError('Subscription not found', 404);
    }

    const isFan = subscription.fan._id.equals(currentUser._id);
    const isCreator = subscription.creator._id.equals(currentUser._id);
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');

    if (!isFan && !isCreator && !isAdmin) {
      throw new AppError('You do not have permission to view this subscription', 403);
    }

    return subscription;
  }

  /**
   * Cancel subscription at period end
   * Rule: Keeps full access until currentPeriodEnd
   */
  async cancelSubscription(subscriptionId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(subscriptionId)) {
      throw new AppError('Invalid subscription ID format', 400);
    }

    const subscription = await Subscription.findOne({
      _id: subscriptionId,
      isDeleted: false,
    });

    if (!subscription) {
      throw new AppError('Subscription not found', 404);
    }

    // Ownership check: fan or admin
    const isFan = subscription.fan.toString() === currentUser._id.toString();
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isFan && !isAdmin) {
      throw new AppError('You do not have permission to cancel this subscription', 403);
    }

    if (['expired', 'canceled', 'cancelled'].includes(subscription.status)) {
      throw new AppError('Subscription is already canceled or expired', 400);
    }

    if (subscription.cancelAtPeriodEnd) {
      return {
        subscription,
        message: 'Subscription is already scheduled to cancel at period end.',
      };
    }

    // Cancel rule: keep active access until currentPeriodEnd
    subscription.cancelAtPeriodEnd = true;
    subscription.cancelledAt = new Date();
    await subscription.save();

    return {
      subscription,
      message: 'Subscription canceled. Access will remain active until the end of the billing period.',
      accessUntil: subscription.currentPeriodEnd,
    };
  }

  /**
   * Resume a subscription that was scheduled to cancel at period end
   */
  async resumeSubscription(subscriptionId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(subscriptionId)) {
      throw new AppError('Invalid subscription ID format', 400);
    }

    const subscription = await Subscription.findOne({
      _id: subscriptionId,
      isDeleted: false,
    });

    if (!subscription) {
      throw new AppError('Subscription not found', 404);
    }

    const isFan = subscription.fan.toString() === currentUser._id.toString();
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isFan && !isAdmin) {
      throw new AppError('You do not have permission to resume this subscription', 403);
    }

    if (!subscription.cancelAtPeriodEnd) {
      throw new AppError('Subscription is not scheduled for cancellation', 400);
    }

    if (subscription.currentPeriodEnd <= new Date() || subscription.status === 'expired') {
      throw new AppError('Subscription billing period has already ended and cannot be resumed', 400);
    }

    subscription.cancelAtPeriodEnd = false;
    subscription.cancelledAt = null;
    await subscription.save();

    return {
      subscription,
      message: 'Subscription successfully resumed.',
    };
  }

  /**
   * Change subscription tier (upgrade or downgrade)
   */
  async changeTier(subscriptionId, currentUser, { newTierId }) {
    if (!mongoose.Types.ObjectId.isValid(subscriptionId)) {
      throw new AppError('Invalid subscription ID format', 400);
    }
    if (!mongoose.Types.ObjectId.isValid(newTierId)) {
      throw new AppError('Invalid new Tier ID format', 400);
    }

    const [subscription, newTier] = await Promise.all([
      Subscription.findOne({ _id: subscriptionId, isDeleted: false }),
      Tier.findOne({ _id: newTierId, isDeleted: false, isActive: true }),
    ]);

    if (!subscription) {
      throw new AppError('Subscription not found', 404);
    }
    if (!newTier) {
      throw new AppError('Target tier not found or is inactive', 404);
    }

    const isFan = subscription.fan.toString() === currentUser._id.toString();
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isFan && !isAdmin) {
      throw new AppError('You do not have permission to modify this subscription', 403);
    }

    // Verify new tier belongs to the same creator
    if (newTier.creator.toString() !== subscription.creator.toString()) {
      throw new AppError('New tier must belong to the same creator', 400);
    }

    // Update tier and price
    const oldTierId = subscription.tier;
    subscription.tier = newTier._id;
    subscription.priceAmount = newTier.priceAmount;
    subscription.currency = newTier.currency;
    await subscription.save();

    // Adjust counters
    if (!oldTierId.equals(newTier._id) && subscription.status === 'active') {
      await Promise.all([
        Tier.findByIdAndUpdate(oldTierId, { $inc: { currentSubscribers: -1 } }),
        Tier.findByIdAndUpdate(newTier._id, { $inc: { currentSubscribers: 1 } }),
      ]);
    }

    return {
      subscription,
      message: 'Subscription tier successfully updated.',
    };
  }

  /**
   * Get billing transaction history for authenticated user
   */
  async getBillingHistory(currentUser, query = {}) {
    const { page, limit, skip } = parsePagination(query, 10, 50);

    const filter = {
      $or: [{ fan: currentUser._id }, { creator: currentUser._id }],
    };

    if (query.status) {
      filter.status = query.status;
    }
    if (query.type) {
      filter.type = query.type;
    }

    const [items, total] = await Promise.all([
      Payment.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('fan', 'username displayName avatarUrl')
        .populate('creator', 'username displayName avatarUrl'),
      Payment.countDocuments(filter),
    ]);

    return formatPaginatedResponse(items, total, page, limit);
  }

  /**
   * Process payment webhooks with signature verification and idempotency
   */
  async processPaymentWebhook(rawBody, signature, eventPayload) {
    // 1. Verify webhook signature
    paymentProvider.verifyWebhookSignature(rawBody, signature);

    const eventId = eventPayload.eventId || eventPayload.id;
    const eventType = eventPayload.eventType || eventPayload.type;
    const provider = eventPayload.provider || env.PAYMENT_PROVIDER || 'sandbox';

    if (!eventId || !eventType) {
      throw new AppError('Webhook event must include eventId and eventType', 400);
    }

    // 2. Idempotency Check: Ignore already processed events
    const existingEvent = await WebhookEvent.findOne({ eventId, provider });
    if (existingEvent) {
      return {
        duplicate: true,
        message: 'Event already processed (idempotent)',
        eventId,
      };
    }

    const data = eventPayload.data || eventPayload.payload || {};
    const subscriptionId = data.subscriptionId || data.subscription;

    // 3. Process according to event type
    switch (eventType) {
      case 'checkout.session.completed':
      case 'payment.succeeded':
      case 'invoice.payment_succeeded': {
        if (subscriptionId && mongoose.Types.ObjectId.isValid(subscriptionId)) {
          const subscription = await Subscription.findById(subscriptionId);
          if (subscription) {
            const wasNotActive = subscription.status !== 'active';
            subscription.status = 'active';

            const now = new Date();
            subscription.currentPeriodStart = now;
            const periodEnd = new Date(now);

            const tier = await Tier.findById(subscription.tier);
            if (tier && tier.billingInterval === 'yearly') {
              periodEnd.setFullYear(periodEnd.getFullYear() + 1);
            } else {
              periodEnd.setMonth(periodEnd.getMonth() + 1);
            }
            subscription.currentPeriodEnd = periodEnd;
            await subscription.save();

            // Record transaction with platform fee calculation
            const amount = data.amount ?? subscription.priceAmount;
            const platformFeeRate = (env.PLATFORM_FEE_PERCENT || 5) / 100;
            const platformFee = Math.round(amount * platformFeeRate);
            const creatorEarnings = amount - platformFee;

            await Payment.create({
              fan: subscription.fan,
              creator: subscription.creator,
              type: 'subscription',
              relatedId: subscription._id,
              amount,
              currency: subscription.currency,
              platformFee,
              creatorEarnings,
              status: 'succeeded',
              paymentGateway: provider,
              gatewayTransactionId: data.transactionId || `tx_${eventId}`,
              metadata: { eventId, eventType },
            });

            // If newly activated, increment subscriber counts
            if (wasNotActive) {
              await Promise.all([
                Tier.findByIdAndUpdate(subscription.tier, { $inc: { currentSubscribers: 1 } }),
                CreatorProfile.findByIdAndUpdate(subscription.creatorProfile, {
                  $inc: { subscriberCount: 1 },
                }),
              ]);
            }
          }
        }

        // Handle tip if data contains tip reference
        if (data.tipId || data.metadata?.tipId) {
          const tipService = require('./tip.service');
          await tipService.confirmTipPayment({
            tipId: data.tipId || data.metadata?.tipId,
            paymentIntentId: data.paymentIntentId || data.id,
            transactionId: data.transactionId || `tx_${eventId}`,
            provider,
          });
        }
        break;
      }

      case 'tip.succeeded':
      case 'payment_intent.succeeded': {
        const tipService = require('./tip.service');
        const tipId = data.tipId || data.metadata?.tipId;
        const paymentIntentId = data.paymentIntentId || data.id;
        const transactionId = data.transactionId || `tx_${eventId}`;

        await tipService.confirmTipPayment({
          tipId,
          paymentIntentId,
          transactionId,
          provider,
        });
        break;
      }

      case 'invoice.payment_failed':
      case 'payment.failed': {
        if (subscriptionId && mongoose.Types.ObjectId.isValid(subscriptionId)) {
          const subscription = await Subscription.findById(subscriptionId);
          if (subscription) {
            subscription.status = 'past_due';
            await subscription.save();

            const amount = data.amount ?? subscription.priceAmount;
            await Payment.create({
              fan: subscription.fan,
              creator: subscription.creator,
              type: 'subscription',
              relatedId: subscription._id,
              amount,
              currency: subscription.currency,
              platformFee: 0,
              creatorEarnings: 0,
              status: 'failed',
              paymentGateway: provider,
              failureReason: data.failureReason || 'Payment failed on gateway',
              gatewayTransactionId: data.transactionId || `tx_failed_${eventId}`,
              metadata: { eventId, eventType },
            });
          }
        }
        break;
      }

      case 'customer.subscription.deleted':
      case 'subscription.expired': {
        if (subscriptionId && mongoose.Types.ObjectId.isValid(subscriptionId)) {
          const subscription = await Subscription.findById(subscriptionId);
          if (subscription) {
            subscription.status = 'expired';
            await subscription.save();

            await Promise.all([
              Tier.findByIdAndUpdate(subscription.tier, { $inc: { currentSubscribers: -1 } }),
              CreatorProfile.findByIdAndUpdate(subscription.creatorProfile, {
                $inc: { subscriberCount: -1 },
              }),
            ]);
          }
        }
        break;
      }

      default:
        break;
    }

    // 4. Record WebhookEvent to ensure idempotency for future retries
    await WebhookEvent.create({
      eventId,
      provider,
      eventType,
      payload: eventPayload,
      status: 'processed',
      processedAt: new Date(),
    });

    return {
      duplicate: false,
      message: `Webhook event '${eventType}' processed successfully`,
      eventId,
    };
  }
}

module.exports = new SubscriptionService();
