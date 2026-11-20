const express = require('express');
const subscriptionController = require('../controllers/subscription.controller');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createSubscriptionSchema,
  changeTierSchema,
} = require('../validators/subscription.validator');

const router = express.Router();

// 1. Create checkout session and pending subscription
router.post(
  '/',
  authenticate,
  validate(createSubscriptionSchema, 'body'),
  subscriptionController.createSubscription
);

// 2. List authenticated user's subscriptions
router.get('/me', authenticate, subscriptionController.getMySubscriptions);

// 3. Subscription details
router.get('/:id', authenticate, subscriptionController.getSubscriptionById);

// 4. Cancel subscription (keeps access until currentPeriodEnd)
router.post('/:id/cancel', authenticate, subscriptionController.cancelSubscription);

// 5. Resume subscription
router.post('/:id/resume', authenticate, subscriptionController.resumeSubscription);

// 6. Change tier
router.post(
  '/:id/change-tier',
  authenticate,
  validate(changeTierSchema, 'body'),
  subscriptionController.changeTier
);

module.exports = router;
