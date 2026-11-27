const express = require('express');
const tipController = require('../controllers/tip.controller');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createTipSchema } = require('../validators/tip.validator');

const router = express.Router();

// 1. Create a tip payment intent
router.post(
  '/',
  authenticate,
  validate(createTipSchema, 'body'),
  tipController.createTip
);

// 2. Get tips sent by authenticated user
router.get('/sent', authenticate, tipController.getSentTips);

// 3. Get tips received by authenticated creator
router.get(
  '/received',
  authenticate,
  authorize('creator', 'admin'),
  tipController.getReceivedTips
);

module.exports = router;
