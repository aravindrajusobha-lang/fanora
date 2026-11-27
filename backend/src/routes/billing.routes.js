const express = require('express');
const subscriptionController = require('../controllers/subscription.controller');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Billing history for authenticated user
router.get('/history', authenticate, subscriptionController.getBillingHistory);

module.exports = router;
