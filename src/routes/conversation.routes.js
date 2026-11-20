const express = require('express');
const messageController = require('../controllers/message.controller');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  openConversationSchema,
  sendMessageSchema,
} = require('../validators/message.validator');

const router = express.Router();

// 1. Get user conversations
router.get('/', authenticate, messageController.getConversations);

// 2. Open or retrieve 1-on-1 conversation
router.post(
  '/',
  authenticate,
  validate(openConversationSchema, 'body'),
  messageController.openConversation
);

// 3. Get messages in a conversation (cursor pagination)
router.get('/:id/messages', authenticate, messageController.getConversationMessages);

// 4. Send message via REST (fallback / API access)
router.post(
  '/:id/messages',
  authenticate,
  validate(sendMessageSchema, 'body'),
  messageController.sendMessage
);

// 5. Mark messages in conversation as read
router.patch('/:id/read', authenticate, messageController.markAsRead);

// 6. Block participant in conversation
router.post('/:id/block', authenticate, messageController.blockConversation);

module.exports = router;
