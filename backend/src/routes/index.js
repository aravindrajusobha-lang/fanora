// src/routes/index.js
const express = require('express');
const healthRoutes = require('./health.routes');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const creatorRoutes = require('./creator.routes');
const tierRoutes = require('./tier.routes');
const subscriptionRoutes = require('./subscription.routes');
const billingRoutes = require('./billing.routes');
const webhookRoutes = require('./webhook.routes');
const postRoutes = require('./post.routes');
const tipRoutes = require('./tip.routes');
const conversationRoutes = require('./conversation.routes');
const messageRoutes = require('./message.routes');
const mediaRoutes = require('./media.routes');
const categoryRoutes = require('./category.routes');
const rolesRoutes = require('./roles.routes');

const router = express.Router();

// Health
router.use('/health', healthRoutes);
// Auth
router.use('/auth', authRoutes);
// Users
router.use('/users', userRoutes);
// Creators
router.use('/creators', creatorRoutes);
// Tiers
router.use('/tiers', tierRoutes);
// Subscriptions
router.use('/subscriptions', subscriptionRoutes);
// Billing
router.use('/billing', billingRoutes);
// Webhooks
router.use('/webhooks', webhookRoutes);
// Posts
router.use('/posts', postRoutes);
// Tips
router.use('/tips', tipRoutes);
// Conversations
router.use('/conversations', conversationRoutes);
// Messages
router.use('/messages', messageRoutes);
// Media (image upload)
router.use('/media', mediaRoutes);
// Categories (e.g., photography, music, etc.)
router.use('/categories', categoryRoutes);
// User Roles (learner, photographer, fan)
router.use('/roles', rolesRoutes);

module.exports = router;
