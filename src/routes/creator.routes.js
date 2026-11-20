const express = require('express');
const creatorController = require('../controllers/creator.controller');
const tierController = require('../controllers/tier.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  becomeCreatorSchema,
  updateCreatorProfileSchema,
} = require('../validators/creator.validator');

const router = express.Router();

// Apply to become a creator (open to any authenticated user)
router.post('/become', authenticate, validate(becomeCreatorSchema), creatorController.becomeCreator);

// List/search creators (public, paginated & filtered)
router.get('/', creatorController.getCreators);

// Update creator profile (restricted to creators)
router.patch(
  '/me',
  authenticate,
  authorize('creator'),
  validate(updateCreatorProfileSchema),
  creatorController.updateMyCreatorProfile
);

// Get creator public statistics
router.get('/:id/stats-public', creatorController.getCreatorPublicStats);

// Get all tiers for a creator (public)
router.get('/:id/tiers', tierController.getCreatorTiers);

// Get creator posts (public / optional auth)
router.get('/:id/posts', require('../controllers/post.controller').getCreatorPosts);

// Get creator profile by ID or handle (public)
router.get('/:id', creatorController.getCreatorById);

module.exports = router;
