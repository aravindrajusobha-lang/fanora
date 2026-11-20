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

const router = express.Router();

// Mount Health Check
router.use('/health', healthRoutes);

// Mount Authentication Routes
router.use('/auth', authRoutes);

// Mount User Routes
router.use('/users', userRoutes);

// Mount Creator Routes
router.use('/creators', creatorRoutes);

// Mount Tier Routes
router.use('/tiers', tierRoutes);

// Mount Subscription Routes
router.use('/subscriptions', subscriptionRoutes);

// Mount Billing Routes
router.use('/billing', billingRoutes);

// Mount Webhook Routes
router.use('/webhooks', webhookRoutes);

// Mount Post Routes
router.use('/posts', postRoutes);

// Mount Tip Routes
router.use('/tips', tipRoutes);

// Mount Conversation Routes
router.use('/conversations', conversationRoutes);

// Mount Message Routes
router.use('/messages', messageRoutes);

module.exports = router;

