const { Server } = require('socket.io');
const { verifyAccessToken } = require('../utils/token');
const { User, Conversation } = require('../models');
const messageService = require('../services/message.service');
const env = require('../config/env');

let io = null;

// Track online socket connections per user ID
const onlineUsers = new Map();

// In-memory sliding window rate limiter per socket
const socketMessageCounts = new Map();

/**
 * Initialize Socket.IO server attached to HTTP server
 */
const initSocketServer = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: env.ALLOWED_ORIGINS,
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Optional Redis Adapter for horizontal clustering
  if (env.USE_REDIS_SOCKETS && env.REDIS_URL) {
    try {
      const { createAdapter } = require('@socket.io/redis-adapter');
      const { createClient } = require('redis');
      const pubClient = createClient({ url: env.REDIS_URL });
      const subClient = pubClient.duplicate();
      Promise.all([pubClient.connect(), subClient.connect()]).then(() => {
        io.adapter(createAdapter(pubClient, subClient));
        console.log('[Socket.IO] Redis adapter connected successfully.');
      });
    } catch (err) {
      console.warn('[Socket.IO] Redis adapter enabled but package not loaded:', err.message);
    }
  }

  // 1. Handshake Authentication Middleware
  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '');

      if (!token) {
        return next(new Error('Authentication required. Missing token.'));
      }

      let decoded;
      try {
        decoded = verifyAccessToken(token);
      } catch (err) {
        return next(new Error('Invalid or expired authentication token.'));
      }

      const user = await User.findById(decoded.id);
      if (!user || user.isDeleted || !user.isActive) {
        return next(new Error('User does not exist or account is inactive.'));
      }

      socket.user = user;
      next();
    } catch (error) {
      return next(new Error('Handshake authentication failed.'));
    }
  });

  // 2. Connection Handler
  io.on('connection', async (socket) => {
    const userId = socket.user._id.toString();

    // Join user's personal private room
    socket.join(`user:${userId}`);

    // Track presence online
    const userSockets = onlineUsers.get(userId) || new Set();
    userSockets.add(socket.id);
    onlineUsers.set(userId, userSockets);

    if (userSockets.size === 1) {
      // First connection for this user: announce online presence
      socket.broadcast.emit('presence:online', {
        userId,
        timestamp: new Date().toISOString(),
      });
    }

    // Rate limiting helper
    const checkRateLimit = () => {
      const now = Date.now();
      const windowMs = env.SOCKET_RATE_LIMIT_WINDOW_MS || 60000;
      const maxAllowed = env.SOCKET_RATE_LIMIT_MAX || 60;

      let record = socketMessageCounts.get(socket.id);
      if (!record || now - record.startTime > windowMs) {
        record = { count: 1, startTime: now };
        socketMessageCounts.set(socket.id, record);
        return true;
      }

      record.count += 1;
      return record.count <= maxAllowed;
    };

    // ------------------------------------------------------------------------
    // Event: message:send (with acknowledgment callback & clientMessageId dedupe)
    // ------------------------------------------------------------------------
    socket.on('message:send', async (data, ack) => {
      try {
        if (!checkRateLimit()) {
          const errResponse = { success: false, error: 'Rate limit exceeded. Please slow down.' };
          if (typeof ack === 'function') ack(errResponse);
          return socket.emit('error', errResponse);
        }

        if (!data || !data.conversationId || !data.content) {
          const errResponse = { success: false, error: 'conversationId and content are required' };
          if (typeof ack === 'function') ack(errResponse);
          return;
        }

        if (data.content.length > 4000) {
          const errResponse = { success: false, error: 'Message cannot exceed 4000 characters' };
          if (typeof ack === 'function') ack(errResponse);
          return;
        }

        // Persist message before emitting (enforces participants & blocklist)
        const message = await messageService.sendMessage(socket.user, data.conversationId, {
          content: data.content,
          mediaUrl: data.mediaUrl,
          clientMessageId: data.clientMessageId,
        });

        // Resolve conversation participants to broadcast to recipient
        const conversation = await Conversation.findById(data.conversationId);
        if (conversation) {
          conversation.participants.forEach((participantId) => {
            const pidStr = participantId.toString();
            // Emit to recipient(s) and sender's other tabs
            io.to(`user:${pidStr}`).emit('message:new', {
              conversationId: data.conversationId,
              message,
            });
          });
        }

        // Acknowledge receipt to sender
        if (typeof ack === 'function') {
          ack({ success: true, message });
        }
      } catch (error) {
        const errPayload = { success: false, error: error.message || 'Failed to send message' };
        if (typeof ack === 'function') ack(errPayload);
        socket.emit('error', errPayload);
      }
    });

    // ------------------------------------------------------------------------
    // Event: typing:start / typing:stop
    // ------------------------------------------------------------------------
    socket.on('typing:start', async ({ conversationId }) => {
      if (!conversationId) return;
      const conversation = await Conversation.findById(conversationId);
      if (!conversation) return;

      const isParticipant = conversation.participants.some(
        (id) => (id._id || id).toString() === socket.user._id.toString()
      );
      if (!isParticipant) return;

      conversation.participants.forEach((pid) => {
        const pidStr = (pid._id || pid).toString();
        if (pidStr !== userId) {
          io.to(`user:${pidStr}`).emit('typing:start', {
            conversationId,
            userId,
            username: socket.user.username,
          });
        }
      });
    });

    socket.on('typing:stop', async ({ conversationId }) => {
      if (!conversationId) return;
      const conversation = await Conversation.findById(conversationId);
      if (!conversation) return;

      const isParticipant = conversation.participants.some(
        (id) => (id._id || id).toString() === socket.user._id.toString()
      );
      if (!isParticipant) return;

      conversation.participants.forEach((pid) => {
        const pidStr = (pid._id || pid).toString();
        if (pidStr !== userId) {
          io.to(`user:${pidStr}`).emit('typing:stop', {
            conversationId,
            userId,
          });
        }
      });
    });

    // ------------------------------------------------------------------------
    // Event: message:read
    // ------------------------------------------------------------------------
    socket.on('message:read', async ({ conversationId }) => {
      try {
        if (!conversationId) return;
        await messageService.markAsRead(conversationId, socket.user);

        const conversation = await Conversation.findById(conversationId);
        if (conversation) {
          conversation.participants.forEach((pid) => {
            const pidStr = (pid._id || pid).toString();
            if (pidStr !== userId) {
              io.to(`user:${pidStr}`).emit('message:read', {
                conversationId,
                readerId: userId,
                readAt: new Date().toISOString(),
              });
            }
          });
        }
      } catch (err) {
        // Silently catch read receipt error
      }
    });


    // ------------------------------------------------------------------------
    // Disconnect Handler
    // ------------------------------------------------------------------------
    socket.on('disconnect', () => {
      socketMessageCounts.delete(socket.id);
      const userSockets = onlineUsers.get(userId);
      if (userSockets) {
        userSockets.delete(socket.id);
        if (userSockets.size === 0) {
          onlineUsers.delete(userId);
          socket.broadcast.emit('presence:offline', {
            userId,
            timestamp: new Date().toISOString(),
          });
        }
      }
    });
  });

  return io;
};

const getIO = () => {
  if (!io) {
    throw new Error('Socket.IO is not initialized!');
  }
  return io;
};

module.exports = {
  initSocketServer,
  getIO,
  onlineUsers,
};
