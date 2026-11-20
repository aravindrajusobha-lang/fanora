const request = require('supertest');
const mongoose = require('mongoose');
const os = require('os');
const app = require('../src/app');
const {
  User,
  CreatorProfile,
  Tip,
  Payment,
  WebhookEvent,
} = require('../src/models');
const { SandboxPaymentProvider } = require('../src/services/paymentProvider.service');

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fanora_test_tips';
const TEST_WEBHOOK_SECRET = 'fanora_webhook_signing_secret_key_32chars';
const sandboxProvider = new SandboxPaymentProvider(TEST_WEBHOOK_SECRET);

describe('Direct Tips & Webhook Confirmation Suite (Phase 8)', () => {
  let fanUser, fanToken;
  let fan2User, fan2Token;
  let creatorUser, creatorToken, creatorProfile;
  let adminUser, adminToken;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_DB_URI, {
      serverSelectionTimeoutMS: 5000,
      runtimeAdapters: { os },
    });
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  });

  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.dropDatabase();
      await mongoose.connection.close();
    }
  });

  beforeEach(async () => {
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      await collections[key].deleteMany({});
    }

    // 1. Create Fan User 1
    const fanRes = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_tipper',
      email: 'tipper@fan.com',
      password: 'Password123!@#',
      displayName: 'Generous Tipper',
    });
    fanUser = fanRes.body.data.user;
    fanToken = fanRes.body.data.accessToken;

    // 2. Create Fan User 2
    const fan2Res = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_second',
      email: 'second@fan.com',
      password: 'Password123!@#',
      displayName: 'Second Fan',
    });
    fan2User = fan2Res.body.data.user;
    fan2Token = fan2Res.body.data.accessToken;

    // 3. Create Creator User
    creatorUser = await User.create({
      username: 'creator_streamer',
      email: 'streamer@creator.com',
      password: 'Password123!@#',
      displayName: 'Streamer Pro',
      roles: ['fan', 'creator'],
    });
    const cLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'streamer@creator.com',
      password: 'Password123!@#',
    });
    creatorToken = cLogin.body.data.accessToken;

    creatorProfile = await CreatorProfile.create({
      user: creatorUser._id,
      pageName: 'streamer-pro',
      displayName: 'Streamer Pro Official',
      bio: 'Live gaming and community streams',
      category: 'gaming',
      postCount: 0,
    });

    // 4. Create Admin User
    adminUser = await User.create({
      username: 'admin_finops',
      email: 'finops@admin.com',
      password: 'Password123!@#',
      displayName: 'FinOps Admin',
      roles: ['fan', 'admin'],
    });
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'finops@admin.com',
      password: 'Password123!@#',
    });
    adminToken = adminLogin.body.data.accessToken;
  });

  // ============================================================================
  // 1. TIP CREATION & VALIDATION RULES
  // ============================================================================
  describe('1. Tip Intent Creation & Validation Rules (POST /api/v1/tips)', () => {
    it('should create pending tip payment intent with valid amount and optional message', async () => {
      const res = await request(app)
        .post('/api/v1/tips')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          creatorId: creatorUser._id.toString(),
          amount: 500, // $5.00 in minor units
          message: 'Keep up the amazing streams!',
          isPublic: true,
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tip).toBeDefined();
      expect(res.body.data.tip.status).toBe('pending');
      expect(res.body.data.tip.isPaid).toBe(false);
      expect(res.body.data.tip.amount).toBe(500);
      expect(res.body.data.paymentIntentId).toBeDefined();
      expect(res.body.data.clientSecret).toBeDefined();
      expect(res.body.data.gateway).toBe('sandbox');
    });

    it('STATUS FORGERY ATTEMPT: should reject client attempting to forge paid or status fields', async () => {
      const res = await request(app)
        .post('/api/v1/tips')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          creatorId: creatorUser._id.toString(),
          amount: 1000,
          status: 'succeeded', // Forgery!
          isPaid: true, // Forgery!
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);

      // Verify no paid tip exists in database
      const tip = await Tip.findOne({ fan: fanUser._id, isPaid: true });
      expect(tip).toBeNull();
    });

    it('SELF-TIPPING BLOCK: should reject creator attempting to tip themselves with 400 Bad Request', async () => {
      const res = await request(app)
        .post('/api/v1/tips')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
          creatorId: creatorUser._id.toString(),
          amount: 500,
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/cannot tip yourself/i);
    });

    it('MINIMUM AMOUNT: should reject tip amounts below 100 minor units ($1.00)', async () => {
      const res = await request(app)
        .post('/api/v1/tips')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          creatorId: creatorUser._id.toString(),
          amount: 50, // Below $1.00 minimum
        });

      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body.errors)).toMatch(/Minimum tip amount is 100/i);
    });

    it('MAXIMUM AMOUNT: should reject tip amounts exceeding 1,000,000 minor units ($10,000.00)', async () => {
      const res = await request(app)
        .post('/api/v1/tips')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          creatorId: creatorUser._id.toString(),
          amount: 1500000, // Above $10,000.00 maximum
        });

      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body.errors)).toMatch(/Maximum tip amount is 1000000/i);
    });

    it('INTEGER ENFORCEMENT: should reject fractional / decimal tip amounts', async () => {
      const res = await request(app)
        .post('/api/v1/tips')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          creatorId: creatorUser._id.toString(),
          amount: 105.75, // Non-integer
        });

      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body.errors)).toMatch(/must be an integer/i);
    });
  });

  // ============================================================================
  // 2. WEBHOOK TIP CONFIRMATION & PAID STATUS ENFORCEMENT
  // ============================================================================
  describe('2. Webhook Tip Confirmation & Payment Recording', () => {
    let pendingTip;

    beforeEach(async () => {
      pendingTip = await Tip.create({
        fan: fanUser._id,
        creator: creatorUser._id,
        creatorProfile: creatorProfile._id,
        amount: 2000, // $20.00
        currency: 'USD',
        message: 'Super proud of your work!',
        paymentIntentId: 'pi_sandbox_test_tip_101',
        status: 'pending',
        isPaid: false,
      });
    });

    it('VERIFIED WEBHOOK: should mark tip as paid, calculate platform fee, and record Transaction', async () => {
      const payload = {
        eventId: 'evt_tip_success_999',
        eventType: 'payment_intent.succeeded',
        data: {
          tipId: pendingTip._id.toString(),
          paymentIntentId: pendingTip.paymentIntentId,
          amount: 2000,
          currency: 'USD',
          transactionId: 'tx_gate_tip_999',
        },
      };

      const rawString = JSON.stringify(payload);
      const signature = sandboxProvider.generateSignature(rawString);

      const res = await request(app)
        .post('/api/v1/webhooks/payment')
        .set('x-webhook-signature', signature)
        .set('Content-Type', 'application/json')
        .send(rawString);

      expect(res.status).toBe(200);

      // 1. Verify tip is now paid and marked succeeded
      const updatedTip = await Tip.findById(pendingTip._id);
      expect(updatedTip.status).toBe('succeeded');
      expect(updatedTip.isPaid).toBe(true);
      expect(updatedTip.payment).toBeDefined();

      // 2. Verify Transaction recorded with 5% platform fee ($1.00 fee on $20.00)
      const transaction = await Payment.findById(updatedTip.payment);
      expect(transaction).toBeDefined();
      expect(transaction.type).toBe('tip');
      expect(transaction.status).toBe('succeeded');
      expect(transaction.amount).toBe(2000);
      expect(transaction.platformFee).toBe(100); // 5% of 2000
      expect(transaction.creatorEarnings).toBe(1900); // 2000 - 100
    });

    it('SIGNATURE FAILURE: should reject unverified webhook attempting to confirm tip', async () => {
      const payload = {
        eventId: 'evt_forged_tip_1',
        eventType: 'payment_intent.succeeded',
        data: { tipId: pendingTip._id.toString() },
      };

      const res = await request(app)
        .post('/api/v1/webhooks/payment')
        .set('x-webhook-signature', 'forged_fake_signature')
        .set('Content-Type', 'application/json')
        .send(payload);

      expect(res.status).toBe(400);

      // Verify tip remains pending
      const checkTip = await Tip.findById(pendingTip._id);
      expect(checkTip.status).toBe('pending');
      expect(checkTip.isPaid).toBe(false);
    });

    it('IDEMPOTENT WEBHOOK: should ignore duplicate tip confirmation event', async () => {
      const payload = {
        eventId: 'evt_tip_replay_777',
        eventType: 'payment_intent.succeeded',
        data: {
          tipId: pendingTip._id.toString(),
          paymentIntentId: pendingTip.paymentIntentId,
        },
      };

      const rawString = JSON.stringify(payload);
      const signature = sandboxProvider.generateSignature(rawString);

      // First run
      const res1 = await request(app)
        .post('/api/v1/webhooks/payment')
        .set('x-webhook-signature', signature)
        .set('Content-Type', 'application/json')
        .send(rawString);

      expect(res1.status).toBe(200);
      expect(res1.body.data.duplicate).toBe(false);

      // Second run (replay)
      const res2 = await request(app)
        .post('/api/v1/webhooks/payment')
        .set('x-webhook-signature', signature)
        .set('Content-Type', 'application/json')
        .send(rawString);

      expect(res2.status).toBe(200);
      expect(res2.body.data.duplicate).toBe(true);

      // Ensure duplicate payment transaction was not created
      const count = await Payment.countDocuments({ relatedId: pendingTip._id });
      expect(count).toBe(1);
    });
  });

  // ============================================================================
  // 3. SENT & RECEIVED TIPS LISTINGS
  // ============================================================================
  describe('3. Tip Listings (GET /api/v1/tips/sent & GET /api/v1/tips/received)', () => {
    beforeEach(async () => {
      // Create confirmed tips
      const payment1 = await Payment.create({
        fan: fanUser._id,
        creator: creatorUser._id,
        type: 'tip',
        amount: 1000,
        currency: 'USD',
        platformFee: 50,
        creatorEarnings: 950,
        status: 'succeeded',
      });

      await Tip.create({
        fan: fanUser._id,
        creator: creatorUser._id,
        creatorProfile: creatorProfile._id,
        amount: 1000,
        currency: 'USD',
        message: 'Loved your recent video!',
        status: 'succeeded',
        isPaid: true,
        isAnonymous: false,
        payment: payment1._id,
      });

      // Anonymous tip from fan 2
      const payment2 = await Payment.create({
        fan: fan2User._id,
        creator: creatorUser._id,
        type: 'tip',
        amount: 2500,
        currency: 'USD',
        platformFee: 125,
        creatorEarnings: 2375,
        status: 'succeeded',
      });

      await Tip.create({
        fan: fan2User._id,
        creator: creatorUser._id,
        creatorProfile: creatorProfile._id,
        amount: 2500,
        currency: 'USD',
        message: 'A secret admirer gift!',
        status: 'succeeded',
        isPaid: true,
        isAnonymous: true,
        payment: payment2._id,
      });
    });

    it('GET /api/v1/tips/sent: should return paginated list of tips sent by user', async () => {
      const res = await request(app)
        .get('/api/v1/tips/sent')
        .set('Authorization', `Bearer ${fanUser}`)
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].amount).toBe(1000);
      expect(res.body.data.items[0].message).toBe('Loved your recent video!');
    });

    it('GET /api/v1/tips/received: should return confirmed tips for creator and mask anonymous fans', async () => {
      const res = await request(app)
        .get('/api/v1/tips/received')
        .set('Authorization', `Bearer ${creatorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items).toHaveLength(2);

      // Verify anonymous fan is masked
      const anonymousTip = res.body.data.items.find((t) => t.isAnonymous === true);
      expect(anonymousTip).toBeDefined();
      expect(anonymousTip.fan.username).toBe('Anonymous Fan');
      expect(anonymousTip.fan.displayName).toBe('Anonymous');
      expect(anonymousTip.fan.avatarUrl).toBeNull();
    });

    it('GET /api/v1/tips/received: should reject non-creator with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/v1/tips/received')
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Forbidden/i);
    });
  });
});
