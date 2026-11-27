const http = require('http');
const request = require('supertest');
const mongoose = require('mongoose');
const os = require('os');
const ioClient = require('socket.io-client');

const app = require('../src/app');
const { initSocketServer, onlineUsers } = require('../src/sockets');
const {
  User,
  CreatorProfile,
  Conversation,
  Message,
  Subscription,
  Tier,
} = require('../src/models');
const env = require('../src/config/env');

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fanora_test_messaging';

describe('Phase 9: Private Messaging & Real-Time Socket.IO Suite', () => {
  let httpServer;
  let socketUrl;
  let ioInstance;

  let fan1User, fan1Token;
  let fan2User, fan2Token;
  let creatorUser, creatorToken, creatorProfile;
  let adminUser, adminToken;

  beforeAll(async () => {
    // 1. Database Connection
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI, {
      serverSelectionTimeoutMS: 5000,
      runtimeAdapters: { os },
    });
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));

    // 2. Start HTTP Server and Socket.IO on Ephemeral Port
    httpServer = http.createServer(app);
    ioInstance = initSocketServer(httpServer);
    await new Promise((resolve) => {
      httpServer.listen(0, () => {
        const port = httpServer.address().port;
        socketUrl = `http://localhost:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    // Teardown sockets, server, and DB
    if (ioInstance) {
      ioInstance.close();
    }
    if (httpServer) {
      await new Promise((resolve) => httpServer.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  beforeEach(async () => {
    // Clear collections
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      await collections[key].deleteMany({});
    }
    onlineUsers.clear();

    // 1. Register Fan 1
    const fan1Res = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_alice',
      email: 'alice@fan.com',
      password: 'Password123!@#',
      displayName: 'Alice Fan',
    });
    fan1User = fan1Res.body.data.user;
    fan1Token = fan1Res.body.data.accessToken;

    // 2. Register Fan 2 (Third-party eavesdrop tester)
    const fan2Res = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_mallory',
      email: 'mallory@fan.com',
      password: 'Password123!@#',
      displayName: 'Mallory Observer',
    });
    fan2User = fan2Res.body.data.user;
    fan2Token = fan2Res.body.data.accessToken;

    // 3. Register Creator
    const creatorRes = await request(app).post('/api/v1/auth/register').send({
      username: 'creator_bob',
      email: 'bob@creator.com',
      password: 'Password123!@#',
      displayName: 'Bob Creator',
    });
    creatorUser = creatorRes.body.data.user;
    creatorToken = creatorRes.body.data.accessToken;

    // Grant creator role directly in database
    await User.findByIdAndUpdate(creatorUser._id, { $addToSet: { roles: 'creator' } });
    creatorUser.roles = ['fan', 'creator'];

    creatorProfile = await CreatorProfile.create({
      user: creatorUser._id,
      pageName: 'bobthecreator',
      displayName: 'Bob The Creator',
      bio: 'Creating exclusive content',
      category: 'art',
    });

    // 4. Register Admin
    const adminRes = await request(app).post('/api/v1/auth/register').send({
      username: 'admin_eve',
      email: 'eve@admin.com',
      password: 'Password123!@#',
      displayName: 'Eve Admin',
    });
    adminUser = adminRes.body.data.user;
    adminToken = adminRes.body.data.accessToken;

    // Grant admin role directly in database
    await User.findByIdAndUpdate(adminUser._id, { $addToSet: { roles: 'admin' } });
    adminUser.roles = ['fan', 'admin'];

  });

  const createSocket = (token) => {
    return ioClient(socketUrl, {
      auth: { token },
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
  };

  // ==========================================================================
  // SECTION 1: REST API Endpoints
  // ==========================================================================
  describe('REST API Endpoints', () => {
    describe('POST /api/v1/conversations', () => {
      it('should require authentication', async () => {
        const res = await request(app)
          .post('/api/v1/conversations')
          .send({ userId: creatorUser._id });

        expect(res.status).toBe(401);
      });

      it('should reject opening a conversation with oneself', async () => {
        const res = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: fan1User._id });

        expect(res.status).toBe(400);
        expect(res.body.message).toMatch(/cannot open a conversation with yourself/i);
      });

      it('should successfully open a new conversation between fan and creator', async () => {
        const res = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: creatorUser._id });

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.participants).toHaveLength(2);
      });

      it('should return existing conversation idempotently when called multiple times', async () => {
        const firstRes = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: creatorUser._id });

        const secondRes = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${creatorToken}`)
          .send({ userId: fan1User._id });

        expect(firstRes.status).toBe(200);
        expect(secondRes.status).toBe(200);
        expect(firstRes.body.data._id).toBe(secondRes.body.data._id);
      });
    });

    describe('GET /api/v1/conversations', () => {
      it('should list all conversations for authenticated user', async () => {
        await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: creatorUser._id });

        const res = await request(app)
          .get('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data).toHaveLength(1);
      });
    });

    describe('GET /api/v1/conversations/:id/messages', () => {
      let conversationId;

      beforeEach(async () => {
        const convRes = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: creatorUser._id });
        conversationId = convRes.body.data._id;

        // Seed 5 messages
        for (let i = 1; i <= 5; i++) {
          await Message.create({
            conversation: conversationId,
            sender: i % 2 === 0 ? creatorUser._id : fan1User._id,
            content: `Message ${i}`,
            readBy: [{ user: fan1User._id }],
          });
        }
      });

      it('should reject access if user is not a participant in the conversation', async () => {
        const res = await request(app)
          .get(`/api/v1/conversations/${conversationId}/messages`)
          .set('Authorization', `Bearer ${fan2Token}`);

        expect(res.status).toBe(403);
        expect(res.body.message).toMatch(/not a participant/i);
      });

      it('should retrieve messages with cursor pagination', async () => {
        const res = await request(app)
          .get(`/api/v1/conversations/${conversationId}/messages?limit=3`)
          .set('Authorization', `Bearer ${fan1Token}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.items).toHaveLength(3);
        expect(res.body.data.hasMore).toBe(true);
        expect(res.body.data.nextCursor).toBeDefined();

        // Query second page using cursor
        const nextRes = await request(app)
          .get(
            `/api/v1/conversations/${conversationId}/messages?limit=3&cursor=${res.body.data.nextCursor}`
          )
          .set('Authorization', `Bearer ${fan1Token}`);

        expect(nextRes.status).toBe(200);
        expect(nextRes.body.data.items.length).toBeGreaterThan(0);
      });
    });

    describe('PATCH /api/v1/conversations/:id/read', () => {
      let conversationId;

      beforeEach(async () => {
        const convRes = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: creatorUser._id });
        conversationId = convRes.body.data._id;

        // Fan sends a message
        await Message.create({
          conversation: conversationId,
          sender: fan1User._id,
          content: 'Hey Bob, check this out!',
          readBy: [{ user: fan1User._id }],
        });

        // Set creator unread count
        await Conversation.findByIdAndUpdate(conversationId, {
          $set: { 'unreadCounts.$[elem].count': 1 },
        }, {
          arrayFilters: [{ 'elem.user': creatorUser._id }],
        });
      });

      it('should allow recipient to mark conversation as read', async () => {
        const res = await request(app)
          .patch(`/api/v1/conversations/${conversationId}/read`)
          .set('Authorization', `Bearer ${creatorToken}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const conv = await Conversation.findById(conversationId);
        const creatorUnread = conv.unreadCounts.find(
          (u) => u.user.toString() === creatorUser._id.toString()
        );
        expect(creatorUnread.count).toBe(0);
      });
    });

    describe('POST /api/v1/conversations/:id/block', () => {
      let conversationId;

      beforeEach(async () => {
        const convRes = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: creatorUser._id });
        conversationId = convRes.body.data._id;
      });

      it('should allow participant to block conversation', async () => {
        const res = await request(app)
          .post(`/api/v1/conversations/${conversationId}/block`)
          .set('Authorization', `Bearer ${creatorToken}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data.conversation.isBlocked).toBe(true);

        // Attempting to send message via REST should be rejected
        const sendRes = await request(app)
          .post(`/api/v1/conversations/${conversationId}/messages`)
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ content: 'Hello?' });

        expect(sendRes.status).toBe(400);
        expect(sendRes.body.message).toMatch(/blocked/i);
      });
    });

    describe('DELETE /api/v1/messages/:id', () => {
      let conversationId, messageId;

      beforeEach(async () => {
        const convRes = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: creatorUser._id });
        conversationId = convRes.body.data._id;

        const msg = await Message.create({
          conversation: conversationId,
          sender: fan1User._id,
          content: 'Message to be deleted',
          readBy: [{ user: fan1User._id }],
        });
        messageId = msg._id;
      });

      it('should prevent non-sender from deleting the message', async () => {
        const res = await request(app)
          .delete(`/api/v1/messages/${messageId}`)
          .set('Authorization', `Bearer ${creatorToken}`);

        expect(res.status).toBe(403);
      });

      it('should allow sender to soft-delete their own message', async () => {
        const res = await request(app)
          .delete(`/api/v1/messages/${messageId}`)
          .set('Authorization', `Bearer ${fan1Token}`);

        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const checkMsg = await Message.findById(messageId);
        expect(checkMsg.isDeleted).toBe(true);
      });
    });
  });

  // ==========================================================================
  // SECTION 2: Real-time Socket.IO Tests
  // ==========================================================================
  describe('Real-Time Socket.IO Subsystem', () => {
    it('should reject connection handshake without authentication token', (done) => {
      const socket = ioClient(socketUrl, {
        transports: ['websocket'],
        reconnection: false,
      });

      socket.on('connect_error', (err) => {
        expect(err.message).toMatch(/Authentication required/i);
        socket.close();
        done();
      });
    });

    it('should reject connection handshake with invalid token', (done) => {
      const socket = ioClient(socketUrl, {
        auth: { token: 'invalid_malformed_token_here' },
        transports: ['websocket'],
        reconnection: false,
      });

      socket.on('connect_error', (err) => {
        expect(err.message).toMatch(/Invalid or expired/i);
        socket.close();
        done();
      });
    });

    it('should successfully authenticate and connect with valid JWT access token', (done) => {
      const socket = createSocket(fan1Token);

      socket.on('connect', () => {
        expect(socket.connected).toBe(true);
        socket.close();
        done();
      });
    });

    it('should ensure cross-user eavesdrop isolation: 3rd party cannot receive messages', async () => {
      // Setup conversation between fan1 and creator
      const convRes = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ userId: creatorUser._id });
      const conversationId = convRes.body.data._id;

      const fan1Socket = createSocket(fan1Token);
      const creatorSocket = createSocket(creatorToken);
      const eavesdropperSocket = createSocket(fan2Token);

      await Promise.all([
        new Promise((resolve) => fan1Socket.on('connect', resolve)),
        new Promise((resolve) => creatorSocket.on('connect', resolve)),
        new Promise((resolve) => eavesdropperSocket.on('connect', resolve)),
      ]);

      let eavesdropperReceived = false;
      eavesdropperSocket.on('message:new', () => {
        eavesdropperReceived = true;
      });

      // Fan1 sends message to Creator
      const receivedByCreator = new Promise((resolve) => {
        creatorSocket.on('message:new', (payload) => {
          expect(payload.conversationId.toString()).toBe(conversationId.toString());
          expect(payload.message.content).toBe('Secret message for Creator');
          resolve();
        });
      });

      // Send via message:send event
      await new Promise((resolve) => {
        fan1Socket.emit(
          'message:send',
          {
            conversationId,
            content: 'Secret message for Creator',
            clientMessageId: 'sec-msg-1',
          },
          (ack) => {
            expect(ack.success).toBe(true);
            resolve();
          }
        );
      });

      await receivedByCreator;

      // Small delay to verify eavesdropper never receives the event
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(eavesdropperReceived).toBe(false);

      fan1Socket.close();
      creatorSocket.close();
      eavesdropperSocket.close();
    });

    it('should handle clientMessageId deduplication on message:send', async () => {
      const convRes = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ userId: creatorUser._id });
      const conversationId = convRes.body.data._id;

      const fan1Socket = createSocket(fan1Token);
      await new Promise((resolve) => fan1Socket.on('connect', resolve));

      const clientMessageId = 'client-dedupe-999';

      // 1. Send first time
      const firstAck = await new Promise((resolve) => {
        fan1Socket.emit(
          'message:send',
          {
            conversationId,
            content: 'Deduplicated message test',
            clientMessageId,
          },
          (ack) => resolve(ack)
        );
      });

      expect(firstAck.success).toBe(true);
      const firstMsgId = firstAck.message._id;

      // 2. Send second time with identical clientMessageId
      const secondAck = await new Promise((resolve) => {
        fan1Socket.emit(
          'message:send',
          {
            conversationId,
            content: 'Deduplicated message test',
            clientMessageId,
          },
          (ack) => resolve(ack)
        );
      });

      expect(secondAck.success).toBe(true);
      expect(secondAck.message._id).toBe(firstMsgId);

      // Verify only 1 message in database
      const count = await Message.countDocuments({
        conversation: conversationId,
        clientMessageId,
      });
      expect(count).toBe(1);

      fan1Socket.close();
    });

    it('should broadcast typing:start and typing:stop only to participants', async () => {
      const convRes = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ userId: creatorUser._id });
      const conversationId = convRes.body.data._id;

      const fan1Socket = createSocket(fan1Token);
      const creatorSocket = createSocket(creatorToken);
      const observerSocket = createSocket(fan2Token);

      await Promise.all([
        new Promise((resolve) => fan1Socket.on('connect', resolve)),
        new Promise((resolve) => creatorSocket.on('connect', resolve)),
        new Promise((resolve) => observerSocket.on('connect', resolve)),
      ]);

      let observerSawTyping = false;
      observerSocket.on('typing:start', () => {
        observerSawTyping = true;
      });

      const creatorSawTyping = new Promise((resolve) => {
        creatorSocket.on('typing:start', (data) => {
          expect(data.conversationId.toString()).toBe(conversationId.toString());
          expect(data.userId.toString()).toBe(fan1User._id.toString());
          resolve();
        });
      });

      fan1Socket.emit('typing:start', { conversationId });
      await creatorSawTyping;

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(observerSawTyping).toBe(false);

      fan1Socket.close();
      creatorSocket.close();
      observerSocket.close();
    });

    it('should broadcast message:read receipt to participants', async () => {
      const convRes = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ userId: creatorUser._id });
      const conversationId = convRes.body.data._id;

      const fan1Socket = createSocket(fan1Token);
      const creatorSocket = createSocket(creatorToken);

      await Promise.all([
        new Promise((resolve) => fan1Socket.on('connect', resolve)),
        new Promise((resolve) => creatorSocket.on('connect', resolve)),
      ]);

      const readReceiptReceived = new Promise((resolve) => {
        fan1Socket.on('message:read', (data) => {
          expect(data.conversationId.toString()).toBe(conversationId.toString());
          expect(data.readerId.toString()).toBe(creatorUser._id.toString());
          resolve();
        });
      });

      // Creator marks messages read via socket
      creatorSocket.emit('message:read', { conversationId });
      await readReceiptReceived;

      fan1Socket.close();
      creatorSocket.close();
    });

    it('should reject message:send in a blocked conversation', async () => {
      const convRes = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ userId: creatorUser._id });
      const conversationId = convRes.body.data._id;

      // Creator blocks conversation
      await request(app)
        .post(`/api/v1/conversations/${conversationId}/block`)
        .set('Authorization', `Bearer ${creatorToken}`);

      const fan1Socket = createSocket(fan1Token);
      await new Promise((resolve) => fan1Socket.on('connect', resolve));

      const ackResult = await new Promise((resolve) => {
        fan1Socket.emit(
          'message:send',
          {
            conversationId,
            content: 'Are you there?',
          },
          (ack) => resolve(ack)
        );
      });

      expect(ackResult.success).toBe(false);
      expect(ackResult.error).toMatch(/blocked/i);

      fan1Socket.close();
    });

    it('should sanitize script tags from message content to prevent XSS', async () => {
      const convRes = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ userId: creatorUser._id });
      const conversationId = convRes.body.data._id;

      const fan1Socket = createSocket(fan1Token);
      await new Promise((resolve) => fan1Socket.on('connect', resolve));

      const ackResult = await new Promise((resolve) => {
        fan1Socket.emit(
          'message:send',
          {
            conversationId,
            content: '<script>alert("hack")</script>Hello safe world!',
          },
          (ack) => resolve(ack)
        );
      });

      expect(ackResult.success).toBe(true);
      expect(ackResult.message.content).toBe('Hello safe world!');
      expect(ackResult.message.content).not.toContain('<script>');

      fan1Socket.close();
    });

    it('should emit presence:online when a user connects and presence:offline when disconnected', async () => {
      const observerSocket = createSocket(fan2Token);
      await new Promise((resolve) => observerSocket.on('connect', resolve));

      const onlinePromise = new Promise((resolve) => {
        observerSocket.on('presence:online', (data) => {
          if (data.userId === fan1User._id.toString()) {
            resolve();
          }
        });
      });

      const fan1Socket = createSocket(fan1Token);
      await onlinePromise;

      const offlinePromise = new Promise((resolve) => {
        observerSocket.on('presence:offline', (data) => {
          if (data.userId === fan1User._id.toString()) {
            resolve();
          }
        });
      });

      fan1Socket.close();
      await offlinePromise;

      observerSocket.close();
    });

    it('should enforce configurable subscription requirement for fan -> creator DMs', async () => {
      const originalSetting = env.REQUIRE_SUBSCRIPTION_FOR_DM;
      try {
        env.REQUIRE_SUBSCRIPTION_FOR_DM = true;

        // 1. Without active subscription: fan cannot open DM with creator
        const failRes = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: creatorUser._id });

        expect(failRes.status).toBe(403);
        expect(failRes.body.message).toMatch(/subscription is required/i);

        // 2. Create tier and active subscription
        const tier = await Tier.create({
          creator: creatorUser._id,
          creatorProfile: creatorProfile._id,
          title: 'VIP DM Tier',
          description: 'Tier with DM perks',
          priceAmount: 1500,
          currency: 'USD',
          order: 1,
        });

        await Subscription.create({
          fan: fan1User._id,
          creator: creatorUser._id,
          creatorProfile: creatorProfile._id,
          tier: tier._id,
          status: 'active',
          currentPeriodStart: new Date(),
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          priceAmount: 1500,
          currency: 'USD',
        });

        // 3. With active subscription: fan can open DM
        const successRes = await request(app)
          .post('/api/v1/conversations')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ userId: creatorUser._id });

        expect(successRes.status).toBe(200);
        expect(successRes.body.success).toBe(true);
      } finally {
        env.REQUIRE_SUBSCRIPTION_FOR_DM = originalSetting;
      }
    });

    it('should reject socket message if max length (4000 chars) is exceeded', async () => {
      const convRes = await request(app)
        .post('/api/v1/conversations')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ userId: creatorUser._id });
      const conversationId = convRes.body.data._id;

      const fan1Socket = createSocket(fan1Token);
      await new Promise((resolve) => fan1Socket.on('connect', resolve));

      const oversizedContent = 'A'.repeat(4005);
      const ackResult = await new Promise((resolve) => {
        fan1Socket.emit(
          'message:send',
          {
            conversationId,
            content: oversizedContent,
          },
          (ack) => resolve(ack)
        );
      });

      expect(ackResult.success).toBe(false);
      expect(ackResult.error).toMatch(/cannot exceed 4000 characters/i);

      fan1Socket.close();
    });
  });
});

