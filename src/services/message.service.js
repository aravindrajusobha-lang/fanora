const mongoose = require('mongoose');
const {
  Conversation,
  Message,
  User,
  CreatorProfile,
  Subscription,
} = require('../models');
const env = require('../config/env');
const AppError = require('../utils/AppError');

/**
 * Service managing private conversations, cursor-paginated messages, and blocklists
 */
class MessageService {
  /**
   * List all conversations for authenticated user
   */
  async getConversations(currentUser) {
    const conversations = await Conversation.find({
      participants: currentUser._id,
      isDeleted: false,
    })
      .sort({ lastMessageAt: -1 })
      .populate('participants', 'username displayName avatarUrl roles')
      .populate('lastMessage')
      .populate('blockedBy', 'username displayName');

    return conversations;
  }

  /**
   * Open or retrieve an existing 1-on-1 conversation by recipient user ID
   */
  async openConversation(currentUser, targetUserId) {
    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      throw new AppError('Invalid user ID format', 400);
    }

    const currentId = new mongoose.Types.ObjectId(currentUser._id);
    const targetId = new mongoose.Types.ObjectId(targetUserId);

    if (currentId.equals(targetId)) {
      throw new AppError('You cannot open a conversation with yourself', 400);
    }

    const targetUser = await User.findOne({ _id: targetId, isDeleted: false });
    if (!targetUser) {
      throw new AppError('Recipient user not found', 404);
    }

    // Configurable Rule: Require active subscription for Fan -> Creator DMs
    if (env.REQUIRE_SUBSCRIPTION_FOR_DM) {
      const isTargetCreator = targetUser.roles && targetUser.roles.includes('creator');
      const isSenderFan = currentUser.roles && !currentUser.roles.includes('creator');

      if (isTargetCreator && isSenderFan) {
        const activeSub = await Subscription.findOne({
          fan: currentId,
          creator: targetId,
          status: { $in: ['active', 'past_due'] },
          currentPeriodEnd: { $gt: new Date() },
          isDeleted: false,
        });

        if (!activeSub) {
          throw new AppError('An active subscription is required to message this creator', 403);
        }
      }
    }

    // Check for existing conversation between these two users
    let conversation = await Conversation.findOne({
      participants: { $all: [currentId, targetId], $size: 2 },
      isDeleted: false,
    })
      .populate('participants', 'username displayName avatarUrl roles')
      .populate('lastMessage')
      .populate('blockedBy', 'username displayName');

    if (!conversation) {
      conversation = await Conversation.create({
        participants: [currentId, targetId],
        unreadCounts: [
          { user: currentId, count: 0 },
          { user: targetId, count: 0 },
        ],
        lastMessageAt: new Date(),
      });

      await conversation.populate('participants', 'username displayName avatarUrl roles');
    }

    return conversation;
  }


  /**
   * Get messages in a conversation using cursor-based pagination
   */
  async getConversationMessages(conversationId, currentUser, query = {}) {
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new AppError('Invalid conversation ID format', 400);
    }

    const conversation = await Conversation.findOne({
      _id: conversationId,
      isDeleted: false,
    });

    if (!conversation) {
      throw new AppError('Conversation not found', 404);
    }

    // Participant verification
    const isParticipant = conversation.participants.some(
      (id) => (id._id || id).toString() === currentUser._id.toString()
    );
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isParticipant && !isAdmin) {
      throw new AppError('You are not a participant in this conversation', 403);
    }

    const limit = Math.min(Math.max(parseInt(query.limit, 10) || 20, 1), 50);
    const filter = {
      conversation: conversation._id,
      isDeleted: false,
    };

    // Cursor-based pagination (before timestamp or ObjectId)
    if (query.cursor) {
      filter._id = { $lt: new mongoose.Types.ObjectId(query.cursor) };
    } else if (query.before) {
      filter.createdAt = { $lt: new Date(query.before) };
    }

    const messages = await Message.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .populate('sender', 'username displayName avatarUrl');

    const hasMore = messages.length > limit;
    if (hasMore) {
      messages.pop(); // Remove extra peek item
    }

    const nextCursor = messages.length > 0 ? messages[messages.length - 1]._id : null;

    return {
      items: messages.reverse(), // Chronological order
      nextCursor,
      hasMore,
    };
  }

  /**
   * Mark all unread messages in a conversation as read
   */
  async markAsRead(conversationId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new AppError('Invalid conversation ID format', 400);
    }

    const conversation = await Conversation.findOne({
      _id: conversationId,
      isDeleted: false,
    });

    if (!conversation) {
      throw new AppError('Conversation not found', 404);
    }

    const isParticipant = conversation.participants.some(
      (id) => (id._id || id).toString() === currentUser._id.toString()
    );
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isParticipant && !isAdmin) {
      throw new AppError('You are not a participant in this conversation', 403);
    }

    // Mark messages as read by currentUser
    await Message.updateMany(
      {
        conversation: conversation._id,
        sender: { $ne: currentUser._id },
        'readBy.user': { $ne: currentUser._id },
      },
      {
        $push: {
          readBy: {
            user: currentUser._id,
            readAt: new Date(),
          },
        },
      }
    );

    // Reset unread count for current user
    const unreadObj = conversation.unreadCounts.find(
      (item) => (item.user._id || item.user).toString() === currentUser._id.toString()
    );
    if (unreadObj) {
      unreadObj.count = 0;
    }
    await conversation.save();

    return {
      conversationId: conversation._id,
      message: 'Conversation marked as read',
    };
  }

  /**
   * Send a private message (used by REST or Socket.IO)
   */
  async sendMessage(currentUser, conversationId, messageData) {
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new AppError('Invalid conversation ID format', 400);
    }

    const conversation = await Conversation.findOne({
      _id: conversationId,
      isDeleted: false,
    });

    if (!conversation) {
      throw new AppError('Conversation not found', 404);
    }

    // Participant verification
    const isParticipant = conversation.participants.some(
      (id) => (id._id || id).toString() === currentUser._id.toString()
    );
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isParticipant && !isAdmin) {
      throw new AppError('You are not a participant in this conversation', 403);
    }

    // Blocklist check
    if (conversation.isBlocked) {
      throw new AppError('Cannot send messages in a blocked conversation', 400);
    }

    // ClientMessageId deduplication
    if (messageData.clientMessageId) {
      const existing = await Message.findOne({
        conversation: conversation._id,
        sender: currentUser._id,
        clientMessageId: messageData.clientMessageId,
      }).populate('sender', 'username displayName avatarUrl');

      if (existing) {
        return existing;
      }
    }

    // Sanitize message content
    const sanitizedContent = (messageData.content || '')
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .trim();

    // Persist message
    const message = await Message.create({
      conversation: conversation._id,
      sender: currentUser._id,
      content: sanitizedContent,
      mediaUrl: messageData.mediaUrl || null,
      clientMessageId: messageData.clientMessageId || null,
      readBy: [{ user: currentUser._id, readAt: new Date() }],
    });

    // Update conversation metadata
    conversation.lastMessage = message._id;
    conversation.lastMessageAt = message.createdAt;

    // Increment unread count for other participants
    conversation.unreadCounts.forEach((item) => {
      if ((item.user._id || item.user).toString() !== currentUser._id.toString()) {
        item.count += 1;
      }
    });

    await conversation.save();
    await message.populate('sender', 'username displayName avatarUrl');

    return message;
  }

  /**
   * Soft-delete a message (ownership enforced)
   */
  async deleteMessage(messageId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(messageId)) {
      throw new AppError('Invalid message ID format', 400);
    }

    const message = await Message.findOne({ _id: messageId, isDeleted: false });
    if (!message) {
      throw new AppError('Message not found', 404);
    }

    const isSender = message.sender.toString() === currentUser._id.toString();
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isSender && !isAdmin) {
      throw new AppError('You do not have permission to delete this message', 403);
    }

    message.isDeleted = true;
    message.deletedAt = new Date();
    await message.save();

    return { message: 'Message deleted successfully' };
  }

  /**
   * Block participant in a conversation
   */
  async blockConversation(conversationId, currentUser) {
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
      throw new AppError('Invalid conversation ID format', 400);
    }

    const conversation = await Conversation.findOne({
      _id: conversationId,
      isDeleted: false,
    });

    if (!conversation) {
      throw new AppError('Conversation not found', 404);
    }

    const isParticipant = conversation.participants.some(
      (id) => (id._id || id).toString() === currentUser._id.toString()
    );
    const isAdmin = currentUser.roles && currentUser.roles.includes('admin');
    if (!isParticipant && !isAdmin) {
      throw new AppError('You are not a participant in this conversation', 403);
    }

    conversation.isBlocked = true;
    conversation.blockedBy = currentUser._id;
    await conversation.save();

    return {
      conversation,
      message: 'Participant blocked successfully',
    };
  }

}

module.exports = new MessageService();
