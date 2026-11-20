const express = require('express');
const messageController = require('../controllers/message.controller');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

// Delete a message (soft delete, sender or admin)
router.delete('/:id', authenticate, messageController.deleteMessage);

module.exports = router;
