const subscriptionService = require('../services/subscription.service');
const { sendResponse } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Create checkout session and pending subscription
 * @route   POST /api/v1/subscriptions
 * @access  Private (Authenticated fan)
 */
const createSubscription = asyncHandler(async (req, res) => {
  const result = await subscriptionService.createSubscription(req.user, req.body);
  return sendResponse(res, 201, 'Checkout session initialized successfully', result);
});

/**
 * @desc    Get subscriptions for authenticated user
 * @route   GET /api/v1/subscriptions/me
 * @access  Private
 */
const getMySubscriptions = asyncHandler(async (req, res) => {
  const result = await subscriptionService.getMySubscriptions(req.user, req.query);
  return sendResponse(res, 200, 'Subscriptions retrieved successfully', result);
});

/**
 * @desc    Get subscription by ID
 * @route   GET /api/v1/subscriptions/:id
 * @access  Private (Fan owner, Creator, or Admin)
 */
const getSubscriptionById = asyncHandler(async (req, res) => {
  const subscription = await subscriptionService.getSubscriptionById(req.params.id, req.user);
  return sendResponse(res, 200, 'Subscription details retrieved successfully', { subscription });
});

/**
 * @desc    Cancel subscription at period end
 * @route   POST /api/v1/subscriptions/:id/cancel
 * @access  Private (Fan owner or Admin)
 */
const cancelSubscription = asyncHandler(async (req, res) => {
  const result = await subscriptionService.cancelSubscription(req.params.id, req.user);
  return sendResponse(res, 200, result.message, result);
});

/**
 * @desc    Resume a cancelled subscription before period end
 * @route   POST /api/v1/subscriptions/:id/resume
 * @access  Private (Fan owner or Admin)
 */
const resumeSubscription = asyncHandler(async (req, res) => {
  const result = await subscriptionService.resumeSubscription(req.params.id, req.user);
  return sendResponse(res, 200, result.message, result);
});

/**
 * @desc    Change subscription tier
 * @route   POST /api/v1/subscriptions/:id/change-tier
 * @access  Private (Fan owner or Admin)
 */
const changeTier = asyncHandler(async (req, res) => {
  const result = await subscriptionService.changeTier(req.params.id, req.user, req.body);
  return sendResponse(res, 200, result.message, result);
});

/**
 * @desc    Get billing and payment transaction history
 * @route   GET /api/v1/billing/history
 * @access  Private
 */
const getBillingHistory = asyncHandler(async (req, res) => {
  const result = await subscriptionService.getBillingHistory(req.user, req.query);
  return sendResponse(res, 200, 'Billing history retrieved successfully', result);
});

module.exports = {
  createSubscription,
  getMySubscriptions,
  getSubscriptionById,
  cancelSubscription,
  resumeSubscription,
  changeTier,
  getBillingHistory,
};
