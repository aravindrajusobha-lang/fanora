const mongoose = require('mongoose');
const os = require('os');
const {
  User,
  RefreshToken,
  CreatorProfile,
  Tier,
  Subscription,
  Payment,
  WebhookEvent,
  Post,
  PostUnlock,
  LiveSession,
  Conversation,
  Message,
  Tip,
  Report,
  AuditLog,
  AnalyticsEvent,
  AIConversation,
} = require('../src/models');

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fanora_test_models';

beforeAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  await mongoose.connect(TEST_DB_URI, {
    serverSelectionTimeoutMS: 5000,
    runtimeAdapters: { os },
  });
  // Ensure indexes are built in test database
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  }
});

beforeEach(async () => {
  // Clean collections between tests
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});

describe('Mongoose Models Test Suite', () => {
  describe('User Model', () => {
    it('should create a valid user with default fan role and hashed password', async () => {
      const user = await User.create({
        username: 'alice_wonder',
        email: 'alice@example.com',
        password: 'Password123!',
        displayName: 'Alice Wonderland',
      });

      expect(user._id).toBeDefined();
      expect(user.roles).toEqual(['fan']);
      expect(user.isDeleted).toBe(false);
      expect(user.password).not.toBe('Password123!');

      // Test comparePassword instance method
      const isMatch = await user.comparePassword('Password123!');
      expect(isMatch).toBe(true);

      const isWrongMatch = await user.comparePassword('WrongPassword');
      expect(isWrongMatch).toBe(false);

      // Test toJSON removes password
      const json = user.toJSON();
      expect(json.password).toBeUndefined();
    });

    it('should support multiple roles (both fan and creator)', async () => {
      const user = await User.create({
        username: 'bob_creator',
        email: 'bob@example.com',
        password: 'Password123!',
        displayName: 'Bob The Creator',
        roles: ['fan', 'creator'],
      });

      expect(user.roles).toContain('fan');
      expect(user.roles).toContain('creator');
    });

    it('should reject invalid role or empty roles array', async () => {
      await expect(
        User.create({
          username: 'invalid_role_user',
          email: 'invalid@example.com',
          password: 'Password123!',
          displayName: 'Invalid User',
          roles: [],
        })
      ).rejects.toThrow();

      await expect(
        User.create({
          username: 'invalid_role_user2',
          email: 'invalid2@example.com',
          password: 'Password123!',
          displayName: 'Invalid User 2',
          roles: ['superadmin'],
        })
      ).rejects.toThrow();
    });

    it('should enforce unique email and username constraints', async () => {
      await User.create({
        username: 'unique_user',
        email: 'unique@example.com',
        password: 'Password123!',
        displayName: 'Unique One',
      });

      // Duplicate email
      await expect(
        User.create({
          username: 'other_user',
          email: 'unique@example.com',
          password: 'Password123!',
          displayName: 'Other One',
        })
      ).rejects.toThrow(/duplicate key|E11000/i);

      // Duplicate username
      await expect(
        User.create({
          username: 'unique_user',
          email: 'other@example.com',
          password: 'Password123!',
          displayName: 'Other Two',
        })
      ).rejects.toThrow(/duplicate key|E11000/i);
    });
  });

  describe('Tier Model & Minor Units Validation', () => {
    it('should enforce integer minor units for priceAmount and reject float values', async () => {
      const creatorId = new mongoose.Types.ObjectId();
      const profileId = new mongoose.Types.ObjectId();

      // Float amount like 9.99 should fail validator
      await expect(
        Tier.create({
          creator: creatorId,
          creatorProfile: profileId,
          title: 'Gold Tier',
          description: 'Access to everything',
          priceAmount: 9.99,
          currency: 'USD',
        })
      ).rejects.toThrow(/must be an integer represented in minor units/i);

      // Integer minor units (e.g. 999 = $9.99) should succeed
      const validTier = await Tier.create({
        creator: creatorId,
        creatorProfile: profileId,
        title: 'Gold Tier',
        description: 'Access to everything',
        priceAmount: 999,
        currency: 'USD',
      });

      expect(validTier._id).toBeDefined();
      expect(validTier.priceAmount).toBe(999);
      expect(validTier.isDeleted).toBe(false);
    });
  });

  describe('WebhookEvent Model (Idempotency)', () => {
    it('should enforce compound unique constraint on eventId and provider', async () => {
      await WebhookEvent.create({
        eventId: 'evt_test_12345',
        provider: 'sandbox',
        eventType: 'payment.succeeded',
        payload: { amount: 1500 },
      });

      // Same eventId and provider must throw duplicate key error
      await expect(
        WebhookEvent.create({
          eventId: 'evt_test_12345',
          provider: 'sandbox',
          eventType: 'payment.succeeded',
          payload: { amount: 1500 },
        })
      ).rejects.toThrow(/duplicate key|E11000/i);

      // Same eventId with DIFFERENT provider is permitted
      const otherProviderEvent = await WebhookEvent.create({
        eventId: 'evt_test_12345',
        provider: 'stripe',
        eventType: 'payment.succeeded',
        payload: { amount: 1500 },
      });

      expect(otherProviderEvent._id).toBeDefined();
    });
  });

  describe('PostUnlock Model (Duplicate Unlock Prevention)', () => {
    it('should enforce unique compound constraint on post and fan', async () => {
      const postId = new mongoose.Types.ObjectId();
      const fanId = new mongoose.Types.ObjectId();
      const paymentId = new mongoose.Types.ObjectId();

      await PostUnlock.create({
        post: postId,
        fan: fanId,
        payment: paymentId,
        amountPaid: 500,
        currency: 'USD',
      });

      // Second unlock for the same post by the same fan must fail
      await expect(
        PostUnlock.create({
          post: postId,
          fan: fanId,
          payment: new mongoose.Types.ObjectId(),
          amountPaid: 500,
          currency: 'USD',
        })
      ).rejects.toThrow(/duplicate key|E11000/i);
    });
  });

  describe('Payment / Transaction Accounting', () => {
    it('should record payment with integer minor units for amount, fee, and earnings', async () => {
      const fanId = new mongoose.Types.ObjectId();
      const creatorId = new mongoose.Types.ObjectId();

      const payment = await Payment.create({
        fan: fanId,
        creator: creatorId,
        type: 'subscription',
        amount: 1000, // $10.00
        currency: 'USD',
        platformFee: 100, // $1.00 (10%)
        creatorEarnings: 900, // $9.00 (90%)
        status: 'succeeded',
        paymentGateway: 'sandbox',
      });

      expect(payment._id).toBeDefined();
      expect(payment.amount).toBe(1000);
      expect(payment.platformFee).toBe(100);
      expect(payment.creatorEarnings).toBe(900);
    });
  });

  describe('TTL Indexes Verification', () => {
    it('should have TTL index defined on RefreshToken expiresAt', () => {
      const indexes = RefreshToken.schema.indexes();
      const ttlIndex = indexes.find(
        ([fields, options]) => fields.expiresAt === 1 && options && options.expireAfterSeconds === 0
      );
      expect(ttlIndex).toBeDefined();
    });

    it('should have 180-day TTL index defined on AnalyticsEvent timestamp', () => {
      const indexes = AnalyticsEvent.schema.indexes();
      const ttlIndex = indexes.find(
        ([fields, options]) =>
          fields.timestamp === 1 && options && options.expireAfterSeconds === 15552000
      );
      expect(ttlIndex).toBeDefined();
    });
  });

  describe('All Remaining Schemas Validation', () => {
    it('should instantiate and validate all remaining models correctly', async () => {
      const userId = new mongoose.Types.ObjectId();
      const creatorId = new mongoose.Types.ObjectId();

      // 1. CreatorProfile
      const profile = new CreatorProfile({
        user: userId,
        pageName: 'tech-guru',
        displayName: 'Tech Guru',
        category: 'technology',
      });
      await expect(profile.validate()).resolves.toBeUndefined();

      // 2. Subscription
      const sub = new Subscription({
        fan: userId,
        creator: creatorId,
        creatorProfile: profile._id,
        tier: new mongoose.Types.ObjectId(),
        priceAmount: 1500,
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      });
      await expect(sub.validate()).resolves.toBeUndefined();

      // 3. Post
      const post = new Post({
        creator: creatorId,
        creatorProfile: profile._id,
        title: 'Welcome to my exclusive feed',
        content: '# Hello Fans!\nExclusive content inside.',
        visibility: 'tier_only',
      });
      await expect(post.validate()).resolves.toBeUndefined();

      // 4. LiveSession
      const session = new LiveSession({
        creator: creatorId,
        creatorProfile: profile._id,
        title: 'Q&A Livestream',
        scheduledStartTime: new Date(Date.now() + 3600000),
      });
      await expect(session.validate()).resolves.toBeUndefined();

      // 5. Conversation & Message
      const conversation = new Conversation({
        participants: [userId, creatorId],
      });
      await expect(conversation.validate()).resolves.toBeUndefined();

      const message = new Message({
        conversation: conversation._id,
        sender: userId,
        content: 'Hi creator, love your work!',
      });
      await expect(message.validate()).resolves.toBeUndefined();

      // 6. Tip
      const tip = new Tip({
        fan: userId,
        creator: creatorId,
        payment: new mongoose.Types.ObjectId(),
        amount: 500, // $5.00
      });
      await expect(tip.validate()).resolves.toBeUndefined();

      // 7. Report
      const report = new Report({
        reporter: userId,
        targetType: 'post',
        targetId: post._id,
        reason: 'spam',
      });
      await expect(report.validate()).resolves.toBeUndefined();

      // 8. AuditLog
      const audit = new AuditLog({
        actor: userId,
        action: 'user.update_profile',
        targetType: 'User',
        targetId: userId,
      });
      await expect(audit.validate()).resolves.toBeUndefined();

      // 9. AIConversation
      const aiConv = new AIConversation({
        user: userId,
        creator: creatorId,
        title: 'Brainstorming Video Topics',
        messages: [{ role: 'user', content: 'Give me 3 video ideas.' }],
      });
      await expect(aiConv.validate()).resolves.toBeUndefined();
    });
  });
});
