const express = require('express');
const webhookController = require('../controllers/webhook.controller');

const router = express.Router();

// Payment provider webhook handler
router.post('/payment', webhookController.handlePaymentWebhook);

module.exports = router;
