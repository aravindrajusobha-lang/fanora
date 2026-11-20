const crypto = require('crypto');
const { Subscription, PostUnlock, Tier } = require('../models');
const env = require('../config/env');

/**
 * Central Access Engine for determining resource permissions
 */
class AccessService {
  /**
   * Determine whether a user can access the full content and media of a post
   * @param {Object|null} user - Authenticated user or null
   * @param {Object} post - Post Mongoose document or plain object
   * @returns {Promise<{ hasAccess: boolean, reason: string }>}
   */
  async canAccess(user, post) {
    if (!post) {
      return { hasAccess: false, reason: 'not_found' };
    }

    // 1. Owner & Admin Bypass
    if (user && user._id) {
      const isOwner = post.creator && post.creator._id
        ? post.creator._id.equals(user._id)
        : post.creator && post.creator.toString() === user._id.toString();

      if (isOwner) {
        return { hasAccess: true, reason: 'owner' };
      }

      if (user.roles && user.roles.includes('admin')) {
        return { hasAccess: true, reason: 'admin' };
      }
    }

    // 2. Draft / Scheduled Access: Only Owner and Admin can see non-published posts
    if (post.status && post.status !== 'published') {
      return { hasAccess: false, reason: 'not_published' };
    }

    // 3. Public Posts
    if (post.visibility === 'public') {
      return { hasAccess: true, reason: 'public' };
    }

    // All non-public access requires an authenticated user
    if (!user || !user._id) {
      return { hasAccess: false, reason: 'unauthenticated' };
    }

    // 4. Tier-Required Posts ('tier' or 'tier_only')
    if (post.visibility === 'tier' || post.visibility === 'tier_only') {
      const activeSubscription = await Subscription.findOne({
        fan: user._id,
        creator: post.creator,
        isDeleted: false,
        status: { $in: ['active', 'past_due'] },
        currentPeriodEnd: { $gt: new Date() },
      }).populate('tier');

      if (!activeSubscription || !activeSubscription.tier) {
        return { hasAccess: false, reason: 'no_active_subscription' };
      }

      const subscriberTier = activeSubscription.tier;

      // Check minTierOrder rank
      if (typeof post.minTierOrder === 'number' && post.minTierOrder > 0) {
        if (subscriberTier.order < post.minTierOrder) {
          return { hasAccess: false, reason: 'tier_rank_insufficient' };
        }
      }

      // Check specific allowed tiers list if defined
      if (post.allowedTiers && post.allowedTiers.length > 0) {
        const allowedTierIds = post.allowedTiers.map((t) => (t._id || t).toString());
        const subTierId = subscriberTier._id.toString();

        if (!allowedTierIds.includes(subTierId)) {
          // If tier order meets or exceeds the highest allowed tier's order, grant access
          const allowedTierDocs = await Tier.find({ _id: { $in: post.allowedTiers } });
          const minAllowedOrder = Math.min(...allowedTierDocs.map((t) => t.order));
          if (subscriberTier.order < minAllowedOrder) {
            return { hasAccess: false, reason: 'tier_not_allowed' };
          }
        }
      }

      // Check specific requiredTier if defined
      if (post.requiredTier) {
        const reqTierId = (post.requiredTier._id || post.requiredTier).toString();
        if (subscriberTier._id.toString() !== reqTierId) {
          const reqTierDoc = await Tier.findById(post.requiredTier);
          if (reqTierDoc && subscriberTier.order < reqTierDoc.order) {
            return { hasAccess: false, reason: 'tier_rank_insufficient' };
          }
        }
      }

      return { hasAccess: true, reason: 'tier_subscription' };
    }

    // 5. Pay-Per-Post Access ('pay_per_post')
    if (post.visibility === 'pay_per_post') {
      const unlock = await PostUnlock.findOne({
        post: post._id,
        fan: user._id,
      });

      if (unlock) {
        return { hasAccess: true, reason: 'pay_per_post_unlocked' };
      }

      return { hasAccess: false, reason: 'pay_per_post_required' };
    }

    return { hasAccess: false, reason: 'access_denied' };
  }

  /**
   * Sanitize a post document according to access status
   * CRITICAL: Strip content, body, and media URLs completely if hasAccess is false
   */
  sanitizePost(postDoc, hasAccess) {
    const raw = typeof postDoc.toObject === 'function' ? postDoc.toObject() : { ...postDoc };

    if (hasAccess) {
      return {
        ...raw,
        isLocked: false,
        hasAccess: true,
      };
    }

    // LOCKED POST: Strictly sanitize and hide restricted fields
    return {
      _id: raw._id,
      creator: raw.creator,
      creatorProfile: raw.creatorProfile,
      title: raw.title,
      previewText: raw.previewText || (raw.body ? raw.body.slice(0, 100) : ''),
      visibility: raw.visibility,
      status: raw.status,
      likeCount: raw.likeCount || 0,
      commentCount: raw.commentCount || 0,
      payPerPostPrice: raw.payPerPostPrice || 0,
      currency: raw.currency || 'USD',
      requiredTier: raw.requiredTier || null,
      allowedTiers: raw.allowedTiers || [],
      minTierOrder: raw.minTierOrder || 0,
      mediaCount: raw.media ? raw.media.length : 0,
      publishedAt: raw.publishedAt,
      createdAt: raw.createdAt,
      isLocked: true,
      hasAccess: false,
      // Restricted fields MUST be undefined / omitted
      body: undefined,
      content: undefined,
      media: undefined,
    };
  }

  /**
   * Generate short-lived signed URLs for protected post media
   */
  generateSignedMediaUrls(post, expiresInSeconds = 300) {
    const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const media = post.media || [];

    return media.map((item, index) => {
      const dataToSign = `${post._id}:${index}:${expiresAt}`;
      const token = crypto
        .createHmac('sha256', env.JWT_SECRET)
        .update(dataToSign)
        .digest('hex');

      const signedUrl = `${item.url}?token=${token}&expires=${expiresAt}`;

      return {
        index,
        type: item.type,
        caption: item.caption,
        thumbnailUrl: item.thumbnailUrl,
        url: signedUrl,
        expiresAt: new Date(expiresAt * 1000).toISOString(),
      };
    });
  }

  /**
   * Verify signed media token
   */
  verifySignedMediaToken(postId, index, token, expires) {
    if (!token || !expires) return false;
    const expiresTimestamp = parseInt(expires, 10);
    if (Math.floor(Date.now() / 1000) > expiresTimestamp) {
      return false; // Expired
    }

    const dataToSign = `${postId}:${index}:${expires}`;
    const expected = crypto
      .createHmac('sha256', env.JWT_SECRET)
      .update(dataToSign)
      .digest('hex');

    return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected));
  }
}

module.exports = new AccessService();
