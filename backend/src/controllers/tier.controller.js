const tierService = require('../services/tier.service');
const { sendResponse } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Create a new membership tier
 * @route   POST /api/v1/tiers
 * @access  Private (Creator only)
 */
const createTier = asyncHandler(async (req, res) => {
  const tier = await tierService.createTier(req.user, req.body);
  return sendResponse(res, 201, 'Tier created successfully', { tier });
});

/**
 * @desc    Get all tiers for a creator
 * @route   GET /api/v1/creators/:id/tiers
 * @access  Public
 */
const getCreatorTiers = asyncHandler(async (req, res) => {
  const { includeArchived, includeInactive } = req.query;
  const tiers = await tierService.getCreatorTiers(req.params.id, {
    includeArchived: includeArchived === 'true',
    includeInactive: includeInactive === 'true',
  });
  return sendResponse(res, 200, 'Creator tiers retrieved successfully', {
    tiers,
    count: tiers.length,
  });
});

/**
 * @desc    Get a specific tier by ID
 * @route   GET /api/v1/tiers/:id
 * @access  Public
 */
const getTierById = asyncHandler(async (req, res) => {
  const tier = await tierService.getTierById(req.params.id);
  return sendResponse(res, 200, 'Tier retrieved successfully', { tier });
});

/**
 * @desc    Update a tier (ownership enforced; affects only future billing)
 * @route   PATCH /api/v1/tiers/:id
 * @access  Private (Creator owner or Admin)
 */
const updateTier = asyncHandler(async (req, res) => {
  const tier = await tierService.updateTier(req.params.id, req.user, req.body);
  return sendResponse(res, 200, 'Tier updated successfully', { tier });
});

/**
 * @desc    Delete or archive a tier (blocks/archives if active subscribers exist)
 * @route   DELETE /api/v1/tiers/:id
 * @access  Private (Creator owner or Admin)
 */
const deleteTier = asyncHandler(async (req, res) => {
  const block = req.query.block === 'true';
  const result = await tierService.deleteTier(req.params.id, req.user, { block });
  return sendResponse(res, 200, result.message, result);
});

/**
 * @desc    Reorder tiers for authenticated creator
 * @route   PATCH /api/v1/tiers/reorder
 * @access  Private (Creator owner or Admin)
 */
const reorderTiers = asyncHandler(async (req, res) => {
  const tiers = await tierService.reorderTiers(req.user, req.body);
  return sendResponse(res, 200, 'Tiers reordered successfully', { tiers });
});

module.exports = {
  createTier,
  getCreatorTiers,
  getTierById,
  updateTier,
  deleteTier,
  reorderTiers,
};
