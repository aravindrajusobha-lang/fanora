const subscriptionService = require('../services/subscription.service');
const { sendResponse } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Handle incoming payment webhooks (Stripe / Sandbox)
 * @route   POST /api/v1/webhooks/payment
 * @access  Public (Signature verification enforced on raw body)
 */
const handlePaymentWebhook = asyncHandler(async (req, res) => {
  const signature =
    req.headers['x-webhook-signature'] ||
    req.headers['stripe-signature'] ||
    req.headers['x-signature'];

  // Prefer raw body captured by express.json verify hook
  const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body));

  const result = await subscriptionService.processPaymentWebhook(rawBody, signature, req.body);
  return sendResponse(res, 200, result.message, result);
});

module.exports = {
  handlePaymentWebhook,
};
