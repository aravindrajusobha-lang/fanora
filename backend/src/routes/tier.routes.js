const express = require('express');
const tierController = require('../controllers/tier.controller');
const { authenticate, authorize, requireOwnership } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createTierSchema,
  updateTierSchema,
  reorderTiersSchema,
} = require('../validators/tier.validator');
const Tier = require('../models/Tier');

const router = express.Router();

// 1. Create a new tier (creator only)
router.post(
  '/',
  authenticate,
  authorize('creator', 'admin'),
  validate(createTierSchema, 'body'),
  tierController.createTier
);

// 2. Reorder creator tiers (creator only) - Must precede /:id routes
router.patch(
  '/reorder',
  authenticate,
  authorize('creator', 'admin'),
  validate(reorderTiersSchema, 'body'),
  tierController.reorderTiers
);

// 3. Get single tier details (public)
router.get('/:id', tierController.getTierById);

// 4. Update tier (creator ownership enforced)
router.patch(
  '/:id',
  authenticate,
  authorize('creator', 'admin'),
  requireOwnership(Tier, 'id', 'creator'),
  validate(updateTierSchema, 'body'),
  tierController.updateTier
);

// 5. Delete or archive tier (creator ownership enforced; blocks/archives if active subscribers exist)
router.delete(
  '/:id',
  authenticate,
  authorize('creator', 'admin'),
  requireOwnership(Tier, 'id', 'creator'),
  tierController.deleteTier
);

module.exports = router;
