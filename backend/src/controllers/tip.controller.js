const tipService = require('../services/tip.service');
const { sendResponse } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Create a payment intent for tipping a creator
 * @route   POST /api/v1/tips
 * @access  Private (Authenticated fan)
 */
const createTip = asyncHandler(async (req, res) => {
  const result = await tipService.createTip(req.user, req.body);
  return sendResponse(res, 201, 'Tip payment intent created successfully', result);
});

/**
 * @desc    Get tips sent by current authenticated user
 * @route   GET /api/v1/tips/sent
 * @access  Private
 */
const getSentTips = asyncHandler(async (req, res) => {
  const result = await tipService.getSentTips(req.user, req.query);
  return sendResponse(res, 200, 'Sent tips retrieved successfully', result);
});

/**
 * @desc    Get tips received by creator (creator role required)
 * @route   GET /api/v1/tips/received
 * @access  Private (Creator role required)
 */
const getReceivedTips = asyncHandler(async (req, res) => {
  const result = await tipService.getReceivedTips(req.user, req.query);
  return sendResponse(res, 200, 'Received tips retrieved successfully', result);
});

module.exports = {
  createTip,
  getSentTips,
  getReceivedTips,
};
