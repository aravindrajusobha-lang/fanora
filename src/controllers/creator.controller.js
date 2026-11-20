const creatorService = require('../services/creator.service');
const { sendResponse } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Apply to become a creator
 * @route   POST /api/v1/creators/become
 * @access  Private (Any authenticated user)
 */
const becomeCreator = asyncHandler(async (req, res) => {
  const result = await creatorService.becomeCreator(req.user, req.body);
  return sendResponse(res, 201, 'Creator profile activated successfully', result);
});

/**
 * @desc    List and search creators with filtering and pagination
 * @route   GET /api/v1/creators
 * @access  Public
 */
const getCreators = asyncHandler(async (req, res) => {
  const data = await creatorService.getCreators(req.query);
  return sendResponse(res, 200, 'Creators retrieved successfully', data);
});

/**
 * @desc    Get creator profile by ID or handle
 * @route   GET /api/v1/creators/:id
 * @access  Public
 */
const getCreatorById = asyncHandler(async (req, res) => {
  const profile = await creatorService.getCreatorById(req.params.id);
  return sendResponse(res, 200, 'Creator profile retrieved', { profile });
});

/**
 * @desc    Update creator's own profile
 * @route   PATCH /api/v1/creators/me
 * @access  Private (Creator role required)
 */
const updateMyCreatorProfile = asyncHandler(async (req, res) => {
  const profile = await creatorService.updateMyCreatorProfile(req.user._id, req.body);
  return sendResponse(res, 200, 'Creator profile updated successfully', { profile });
});

/**
 * @desc    Get public stats for a creator
 * @route   GET /api/v1/creators/:id/stats-public
 * @access  Public
 */
const getCreatorPublicStats = asyncHandler(async (req, res) => {
  const stats = await creatorService.getCreatorPublicStats(req.params.id);
  return sendResponse(res, 200, 'Creator public stats retrieved', { stats });
});

module.exports = {
  becomeCreator,
  getCreators,
  getCreatorById,
  updateMyCreatorProfile,
  getCreatorPublicStats,
};
