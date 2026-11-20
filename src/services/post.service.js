const mongoose = require('mongoose');
const {
  Post,
  CreatorProfile,
  PostUnlock,
  Payment,
  Comment,
} = require('../models');
const accessService = require('./access.service');
const { parsePagination, formatPaginatedResponse } = require('../utils/pagination');
const env = require('../config/env');
const AppError = require('../utils/AppError');

/**
 * Service managing posts, feed distribution, pay-per-post unlocking, media protection, and interactions
 */
class PostService {
  /**
   * Create a new post (creator role required)
   */
  async createPost(currentUser, postData) {
    const creatorProfile = await CreatorProfile.findOne({
      user: currentUser._id,
      isDeleted: false,
    });

    if (!creatorProfile) {
      throw new AppError('Creator profile not found. You must register as a creator first.', 404);
    }

    const post = await Post.create({
      creator: currentUser._id,
      creatorProfile: creatorProfile._id,
      title: postData.title,
      body: postData.body || postData.content || '',
      content: postData.content || postData.body || '',
      previewText: postData.previewText || (postData.body ? postData.body.slice(0, 150) : ''),
      media: postData.media || [],
      visibility: postData.visibility || 'public',
      requiredTier: postData.requiredTier || null,
      allowedTiers: postData.allowedTiers || [],
      minTierOrder: postData.minTierOrder || 0,
      payPerPostPrice: postData.payPerPostPrice || 0,
      currency: postData.currency || 'USD',
      status: postData.status || 'published',
      scheduledFor: postData.scheduledFor ? new Date(postData.scheduledFor) : null,
      isPublished: postData.status ? postData.status === 'published' : true,
    });

    // Increment post count on creator profile
    await CreatorProfile.findByIdAndUpdate(creatorProfile._id, { $inc: { postCount: 1 } });

    return post;
  }

  /**
   * Get public or user feed with access evaluation and field sanitation
   */
  async getPosts(currentUser, query = {}) {
    const { page, limit, skip } = parsePagination(query, 10, 50);

    const filter = { isDeleted: false };

    // Non-owner feed shows only published posts
    filter.status = 'published';

    if (query.visibility) {
      filter.visibility = query.visibility;
    }

    if (query.creatorId && mongoose.Types.ObjectId.isValid(query.creatorId)) {
      filter.$or = [{ creator: query.creatorId }, { creatorProfile: query.creatorId }];
    }

    if (query.search) {
      const searchRegex = new RegExp(query.search.trim(), 'i');
      filter.$or = [{ title: searchRegex }, { previewText: searchRegex }];
    }

    const [posts, total] = await Promise.all([
      Post.find(filter)
        .sort({ publishedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('creator', 'username displayName avatarUrl')
        .populate('creatorProfile', 'pageName displayName avatarUrl category'),
      Post.countDocuments(filter),
    ]);

    // Evaluate access for each post concurrently and sanitize restricted fields
    const sanitizedItems = await Promise.all(
      posts.map(async (post) => {
        const { hasAccess } = await accessService.canAccess(currentUser, post);
        return accessService.sanitizePost(post, hasAccess);
      })
    );

    return formatPaginatedResponse(sanitizedItems, total, page, limit);
  }

  /**
   * Get single post detail by ID with access evaluation
   */
  async getPostById(postId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format', 400);
    }

    const post = await Post.findOne({
      _id: postId,
      isDeleted: false,
    })
      .populate('creator', 'username displayName avatarUrl')
      .populate('creatorProfile', 'pageName displayName avatarUrl category')
      .populate('requiredTier', 'title priceAmount currency billingInterval order');

    if (!post) {
      throw new AppError('Post not found', 404);
    }

    const { hasAccess, reason } = await accessService.canAccess(currentUser, post);

    // If draft/scheduled and caller has no access (not owner/admin), return 404
    if (post.status !== 'published' && !hasAccess) {
      throw new AppError('Post not found', 404);
    }

    const sanitized = accessService.sanitizePost(post, hasAccess);
    return {
      post: sanitized,
      accessReason: reason,
    };
  }

  /**
   * Update an existing post (ownership enforced)
   */
  async updatePost(postId, currentUser, updateData) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format', 400);
    }

    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      throw new AppError('Post not found', 404);
    }

    const isOwner = post.creator.toString() === currentUser._id.toString();
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isOwner && !isAdmin) {
      throw new AppError('You do not have permission to modify this post', 403);
    }

    const allowedFields = [
      'title',
      'body',
      'content',
      'previewText',
      'media',
      'visibility',
      'requiredTier',
      'allowedTiers',
      'minTierOrder',
      'payPerPostPrice',
      'currency',
      'status',
      'scheduledFor',
    ];

    allowedFields.forEach((field) => {
      if (updateData[field] !== undefined) {
        post[field] = updateData[field];
      }
    });

    await post.save();
    return post;
  }

  /**
   * Soft-delete a post (ownership enforced)
   */
  async deletePost(postId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format', 400);
    }

    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      throw new AppError('Post not found', 404);
    }

    const isOwner = post.creator.toString() === currentUser._id.toString();
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isOwner && !isAdmin) {
      throw new AppError('You do not have permission to delete this post', 403);
    }

    post.isDeleted = true;
    post.deletedAt = new Date();
    await post.save();

    await CreatorProfile.findByIdAndUpdate(post.creatorProfile, { $inc: { postCount: -1 } });

    return { message: 'Post deleted successfully' };
  }

  /**
   * Get posts belonging to a specific creator
   */
  async getCreatorPosts(creatorId, currentUser, query = {}) {
    if (!mongoose.Types.ObjectId.isValid(creatorId)) {
      throw new AppError('Invalid creator ID format', 400);
    }

    const { page, limit, skip } = parsePagination(query, 10, 50);

    const filter = {
      $or: [{ creator: creatorId }, { creatorProfile: creatorId }],
      isDeleted: false,
    };

    // If viewer is not the creator, show only published posts
    const isOwner = currentUser && currentUser._id.toString() === creatorId.toString();
    if (!isOwner) {
      filter.status = 'published';
    }

    const [posts, total] = await Promise.all([
      Post.find(filter)
        .sort({ publishedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('creator', 'username displayName avatarUrl')
        .populate('creatorProfile', 'pageName displayName avatarUrl category'),
      Post.countDocuments(filter),
    ]);

    const sanitizedItems = await Promise.all(
      posts.map(async (post) => {
        const { hasAccess } = await accessService.canAccess(currentUser, post);
        return accessService.sanitizePost(post, hasAccess);
      })
    );

    return formatPaginatedResponse(sanitizedItems, total, page, limit);
  }

  /**
   * Pay-per-post purchase and unlocking
   */
  async unlockPost(postId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format', 400);
    }

    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      throw new AppError('Post not found', 404);
    }

    if (post.visibility !== 'pay_per_post') {
      throw new AppError('This post is not configured for pay-per-post unlock', 400);
    }

    // Prevent creator from unlocking their own post
    if (post.creator.toString() === currentUser._id.toString()) {
      throw new AppError('You are the author of this post and already have full access', 400);
    }

    // Check if user already unlocked this post
    const existingUnlock = await PostUnlock.findOne({
      post: post._id,
      fan: currentUser._id,
    });

    if (existingUnlock) {
      throw new AppError('You have already unlocked this post', 409);
    }

    const amount = post.payPerPostPrice;
    if (amount <= 0) {
      throw new AppError('Pay-per-post price is invalid', 400);
    }

    // Platform fee calculation
    const platformFeeRate = (env.PLATFORM_FEE_PERCENT || 5) / 100;
    const platformFee = Math.round(amount * platformFeeRate);
    const creatorEarnings = amount - platformFee;

    // Record Transaction
    const transaction = await Payment.create({
      fan: currentUser._id,
      creator: post.creator,
      type: 'post_unlock',
      relatedId: post._id,
      amount,
      currency: post.currency,
      platformFee,
      creatorEarnings,
      status: 'succeeded',
      paymentGateway: env.PAYMENT_PROVIDER || 'sandbox',
      gatewayTransactionId: `tx_unlock_${Date.now()}_${Math.random().toString(36).substring(7)}`,
      metadata: { postId: post._id, title: post.title },
    });

    // Create PostUnlock record
    const unlock = await PostUnlock.create({
      post: post._id,
      fan: currentUser._id,
      payment: transaction._id,
      amountPaid: amount,
      currency: post.currency,
    });

    // Return post with access granted
    const sanitized = accessService.sanitizePost(post, true);

    return {
      post: sanitized,
      unlock,
      transaction,
      message: 'Post unlocked successfully',
    };
  }

  /**
   * Get protected media signed URLs for authorized users
   */
  async getProtectedMedia(postId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format', 400);
    }

    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      throw new AppError('Post not found', 404);
    }

    const { hasAccess } = await accessService.canAccess(currentUser, post);
    if (!hasAccess) {
      throw new AppError('You do not have permission to view media for this post', 403);
    }

    const signedMedia = accessService.generateSignedMediaUrls(post, 300);

    return {
      postId: post._id,
      media: signedMedia,
    };
  }

  /**
   * Get list of posts unlocked by current authenticated user
   */
  async getMyUnlockedPosts(currentUser, query = {}) {
    const { page, limit, skip } = parsePagination(query, 10, 50);

    const filter = { fan: currentUser._id };

    const [unlocks, total] = await Promise.all([
      PostUnlock.find(filter)
        .sort({ unlockedAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate({
          path: 'post',
          populate: { path: 'creator', select: 'username displayName avatarUrl' },
        })
        .populate('payment', 'amount currency platformFee status createdAt'),
      PostUnlock.countDocuments(filter),
    ]);

    const items = unlocks.map((u) => ({
      unlockId: u._id,
      unlockedAt: u.unlockedAt,
      amountPaid: u.amountPaid,
      currency: u.currency,
      post: u.post ? accessService.sanitizePost(u.post, true) : null,
      payment: u.payment,
    }));

    return formatPaginatedResponse(items, total, page, limit);
  }

  /**
   * Add a comment to a post
   */
  async addComment(postId, currentUser, { text }) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format', 400);
    }

    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      throw new AppError('Post not found', 404);
    }

    const { hasAccess } = await accessService.canAccess(currentUser, post);
    if (!hasAccess) {
      throw new AppError('You must have access to this post to comment', 403);
    }

    const comment = await Comment.create({
      post: post._id,
      user: currentUser._id,
      text,
    });

    await Post.findByIdAndUpdate(post._id, { $inc: { commentCount: 1 } });

    await comment.populate('user', 'username displayName avatarUrl');

    return comment;
  }

  /**
   * Get comments for a post
   */
  async getComments(postId, currentUser, query = {}) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format', 400);
    }

    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      throw new AppError('Post not found', 404);
    }

    const { page, limit, skip } = parsePagination(query, 20, 50);

    const [comments, total] = await Promise.all([
      Comment.find({ post: post._id, isDeleted: false })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('user', 'username displayName avatarUrl'),
      Comment.countDocuments({ post: post._id, isDeleted: false }),
    ]);

    return formatPaginatedResponse(comments, total, page, limit);
  }

  /**
   * Toggle like on a post
   */
  async toggleLike(postId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID format', 400);
    }

    const post = await Post.findOne({ _id: postId, isDeleted: false });
    if (!post) {
      throw new AppError('Post not found', 404);
    }

    const { hasAccess } = await accessService.canAccess(currentUser, post);
    if (!hasAccess) {
      throw new AppError('You must have access to this post to like it', 403);
    }

    const userLikedIndex = post.likes.findIndex((id) => id.equals(currentUser._id));
    let liked = false;

    if (userLikedIndex > -1) {
      post.likes.splice(userLikedIndex, 1);
      post.likeCount = Math.max(0, post.likeCount - 1);
      liked = false;
    } else {
      post.likes.push(currentUser._id);
      post.likeCount += 1;
      liked = true;
    }

    await post.save();

    return {
      liked,
      likeCount: post.likeCount,
    };
  }
}

module.exports = new PostService();
