const messageService = require('../services/message.service');
const { sendResponse } = require('../utils/response');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    List all conversations for the authenticated user
 * @route   GET /api/v1/conversations
 * @access  Private
 */
const getConversations = asyncHandler(async (req, res) => {
  const conversations = await messageService.getConversations(req.user);
  return sendResponse(res, 200, 'Conversations retrieved successfully', conversations);
});

/**
 * @desc    Open or get an existing conversation with target user
 * @route   POST /api/v1/conversations
 * @access  Private
 */
const openConversation = asyncHandler(async (req, res) => {
  const { userId } = req.body;
  const conversation = await messageService.openConversation(req.user, userId);
  return sendResponse(res, 200, 'Conversation retrieved or created successfully', conversation);
});

/**
 * @desc    Get messages in a conversation using cursor pagination
 * @route   GET /api/v1/conversations/:id/messages
 * @access  Private (Participant or Admin)
 */
const getConversationMessages = asyncHandler(async (req, res) => {
  const result = await messageService.getConversationMessages(req.params.id, req.user, req.query);
  return sendResponse(res, 200, 'Messages retrieved successfully', result);
});

/**
 * @desc    Send a message in a conversation (REST)
 * @route   POST /api/v1/conversations/:id/messages
 * @access  Private (Participant or Admin)
 */
const sendMessage = asyncHandler(async (req, res) => {
  const message = await messageService.sendMessage(req.user, req.params.id, req.body);
  return sendResponse(res, 201, 'Message sent successfully', message);
});

/**
 * @desc    Mark all unread messages in conversation as read
 * @route   PATCH /api/v1/conversations/:id/read
 * @access  Private (Participant or Admin)
 */
const markAsRead = asyncHandler(async (req, res) => {
  const result = await messageService.markAsRead(req.params.id, req.user);
  return sendResponse(res, 200, 'Conversation marked as read successfully', result);
});

/**
 * @desc    Block participant in a conversation
 * @route   POST /api/v1/conversations/:id/block
 * @access  Private (Participant or Admin)
 */
const blockConversation = asyncHandler(async (req, res) => {
  const result = await messageService.blockConversation(req.params.id, req.user);
  return sendResponse(res, 200, 'Conversation blocked successfully', result);
});

/**
 * @desc    Soft-delete a message (ownership verified)
 * @route   DELETE /api/v1/messages/:id
 * @access  Private (Sender or Admin)
 */
const deleteMessage = asyncHandler(async (req, res) => {
  const result = await messageService.deleteMessage(req.params.id, req.user);
  return sendResponse(res, 200, 'Message deleted successfully', result);
});

module.exports = {
  getConversations,
  openConversation,
  getConversationMessages,
  sendMessage,
  markAsRead,
  blockConversation,
  deleteMessage,
};
