const request = require('supertest');
const mongoose = require('mongoose');
const os = require('os');
const app = require('../src/app');
const {
  User,
  CreatorProfile,
  Tier,
  Subscription,
  Payment,
  WebhookEvent,
} = require('../src/models');
const { SandboxPaymentProvider } = require('../src/services/paymentProvider.service');

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fanora_test_subscriptions';
const TEST_WEBHOOK_SECRET = 'fanora_webhook_signing_secret_key_32chars';
const sandboxProvider = new SandboxPaymentProvider(TEST_WEBHOOK_SECRET);

describe('Subscription Lifecycle & Payment Provider Suite (Phase 6)', () => {
  let fanUser, fanToken;
  let fan2User, fan2Token;
  let creatorUser, creatorToken, creatorProfile;
  let tierBasic, tierPremium;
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
      username: 'fan_subscriber',
      email: 'fan.subscriber@example.com',
      password: 'Password123!@#',
      displayName: 'Fan Subscriber',
    });
    fanUser = fanRes.body.data.user;
    fanToken = fanRes.body.data.accessToken;

    // 2. Create Fan User 2
    const fan2Res = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_two',
      email: 'fan.two@example.com',
      password: 'Password123!@#',
      displayName: 'Fan Two',
    });
    fan2User = fan2Res.body.data.user;
    fan2Token = fan2Res.body.data.accessToken;

    // 3. Create Creator User
    creatorUser = await User.create({
      username: 'creator_artist',
      email: 'creator.artist@example.com',
      password: 'Password123!@#',
      displayName: 'Creator Artist',
      roles: ['fan', 'creator'],
    });
    const cLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'creator.artist@example.com',
      password: 'Password123!@#',
    });
    creatorToken = cLogin.body.data.accessToken;

    creatorProfile = await CreatorProfile.create({
      user: creatorUser._id,
      pageName: 'artist-studio',
      displayName: 'Artist Studio',
      bio: 'Digital art studio',
      category: 'art',
      subscriberCount: 0,
    });

    // 4. Create Tiers
    tierBasic = await Tier.create({
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      title: 'Basic Fan Club',
      description: 'Access to monthly feed',
      priceAmount: 1000, // $10.00 in minor units
      currency: 'USD',
      billingInterval: 'monthly',
      benefits: ['Discord role', 'Monthly wallpaper'],
      order: 0,
    });

    tierPremium = await Tier.create({
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      title: 'VIP Gold Club',
      description: 'Exclusive 1-on-1 Q&A and all posts',
      priceAmount: 2500, // $25.00
      currency: 'USD',
      billingInterval: 'monthly',
      benefits: ['All Basic perks', 'VIP stream access'],
      order: 1,
    });

    // 5. Create Admin User
    adminUser = await User.create({
      username: 'admin_audit',
      email: 'admin.audit@example.com',
      password: 'Password123!@#',
      displayName: 'Platform Admin',
      roles: ['fan', 'admin'],
    });
    const aLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin.audit@example.com',
      password: 'Password123!@#',
    });
    adminToken = aLogin.body.data.accessToken;
  });

  // ============================================================================
  // 1. CHECKOUT SESSION CREATION & STATUS FORGERY PREVENTION
  // ============================================================================
  describe('1. Checkout Session Creation & Validation Rules (POST /api/v1/subscriptions)', () => {
    it('should create pending subscription and checkout session for valid tier', async () => {
      const res = await request(app)
        .post('/api/v1/subscriptions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          tierId: tierBasic._id.toString(),
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.subscription).toBeDefined();
      expect(res.body.data.subscription.status).toBe('pending');
      expect(res.body.data.subscription.priceAmount).toBe(1000);
      expect(res.body.data.sessionId).toBeDefined();
      expect(res.body.data.checkoutUrl).toContain('checkout.sandbox.fanora.io');
    });

    it('STATUS FORGERY ATTEMPT: should reject client attempting to pass status or priceAmount', async () => {
      const res = await request(app)
        .post('/api/v1/subscriptions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          tierId: tierBasic._id.toString(),
          status: 'active', // Forgery attempt!
          priceAmount: 0, // Bypass price attempt!
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);

      // Verify no active subscription was created
      const sub = await Subscription.findOne({ fan: fanUser._id, status: 'active' });
      expect(sub).toBeNull();
    });

    it('DUPLICATE PREVENTION: should prevent duplicate active subscriptions to the same creator', async () => {
      // 1. Create an existing active subscription
      const futureDate = new Date();
      futureDate.setMonth(futureDate.getMonth() + 1);

      await Subscription.create({
        fan: fanUser._id,
        creator: creatorUser._id,
        creatorProfile: creatorProfile._id,
        tier: tierBasic._id,
        priceAmount: 1000,
        currency: 'USD',
        status: 'active',
        currentPeriodStart: new Date(),
        currentPeriodEnd: futureDate,
      });

      // 2. Attempt to subscribe again to the same creator
      const res = await request(app)
        .post('/api/v1/subscriptions')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          tierId: tierPremium._id.toString(),
        });

      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/already have an active subscription/i);
    });

    it('should reject creator subscribing to their own tier', async () => {
      const res = await request(app)
        .post('/api/v1/subscriptions')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
          tierId: tierBasic._id.toString(),
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/cannot subscribe to your own tier/i);
    });
  });

  // ============================================================================
  // 2. WEBHOOK PAYMENT PROCESSING, SIGNATURES & IDEMPOTENCY
  // ============================================================================
  describe('2. Webhook Processing, Signatures & Idempotency (POST /api/v1/webhooks/payment)', () => {
    let pendingSub;

    beforeEach(async () => {
      const now = new Date();
      const end = new Date(now);
      end.setMonth(end.getMonth() + 1);

      pendingSub = await Subscription.create({
        fan: fanUser._id,
        creator: creatorUser._id,
        creatorProfile: creatorProfile._id,
        tier: tierBasic._id,
        priceAmount: 1000,
        currency: 'USD',
        status: 'pending',
        currentPeriodStart: now,
        currentPeriodEnd: end,
      });
    });

    it('SIGNATURE FAILURE: should reject webhook with missing or invalid signature header with 400', async () => {
      const payload = {
        eventId: 'evt_invalid_sig_1',
        eventType: 'payment.succeeded',
        data: { subscriptionId: pendingSub._id.toString() },
      };

      // 1. Missing signature
      const resMissing = await request(app)
        .post('/api/v1/webhooks/payment')
        .send(payload);

      expect(resMissing.status).toBe(400);
      expect(resMissing.body.message).toMatch(/Missing webhook signature/i);

      // 2. Invalid signature
      const resInvalid = await request(app)
        .post('/api/v1/webhooks/payment')
        .set('x-webhook-signature', 'invalidsignaturehex1234567890abcdef1234567890abcdef1234567890abcdef')
        .send(payload);

      expect(resInvalid.status).toBe(400);
      expect(resInvalid.body.message).toMatch(/Invalid webhook signature/i);
    });

    it('SUCCESSFUL PAYMENT: should verify signature, activate subscription, record Transaction with platform fee, and increment subscriber counts', async () => {
      const payload = {
        eventId: 'evt_success_101',
        eventType: 'checkout.session.completed',
        data: {
          subscriptionId: pendingSub._id.toString(),
          amount: 1000,
          currency: 'USD',
          transactionId: 'tx_gate_101',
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
      expect(res.body.success).toBe(true);

      // 1. Verify subscription is now active
      const updatedSub = await Subscription.findById(pendingSub._id);
      expect(updatedSub.status).toBe('active');

      // 2. Verify Transaction recorded with 5% platform fee
      const transaction = await Payment.findOne({ relatedId: pendingSub._id });
      expect(transaction).toBeDefined();
      expect(transaction.status).toBe('succeeded');
      expect(transaction.amount).toBe(1000);
      expect(transaction.platformFee).toBe(50); // 5% of 1000
      expect(transaction.creatorEarnings).toBe(950); // 1000 - 50

      // 3. Verify WebhookEvent stored
      const webhookEvent = await WebhookEvent.findOne({ eventId: 'evt_success_101' });
      expect(webhookEvent).toBeDefined();
      expect(webhookEvent.status).toBe('processed');

      // 4. Verify subscriber counters incremented
      const updatedTier = await Tier.findById(tierBasic._id);
      expect(updatedTier.currentSubscribers).toBe(1);

      const updatedCreator = await CreatorProfile.findById(creatorProfile._id);
      expect(updatedCreator.subscriberCount).toBe(1);
    });

    it('REPLAYED WEBHOOK: should detect duplicate eventId in WebhookEvent and ignore duplicate execution (idempotency)', async () => {
      const payload = {
        eventId: 'evt_replay_202',
        eventType: 'payment.succeeded',
        data: {
          subscriptionId: pendingSub._id.toString(),
          amount: 1000,
          currency: 'USD',
          transactionId: 'tx_replay_202',
        },
      };

      const rawString = JSON.stringify(payload);
      const signature = sandboxProvider.generateSignature(rawString);

      // First run: processes event
      const res1 = await request(app)
        .post('/api/v1/webhooks/payment')
        .set('x-webhook-signature', signature)
        .set('Content-Type', 'application/json')
        .send(rawString);

      expect(res1.status).toBe(200);
      expect(res1.body.data.duplicate).toBe(false);

      // Second run: replay attempt
      const res2 = await request(app)
        .post('/api/v1/webhooks/payment')
        .set('x-webhook-signature', signature)
        .set('Content-Type', 'application/json')
        .send(rawString);

      expect(res2.status).toBe(200);
      expect(res2.body.data.duplicate).toBe(true);
      expect(res2.body.message).toMatch(/already processed/i);

      // Ensure transaction was NOT created twice
      const count = await Payment.countDocuments({ relatedId: pendingSub._id });
      expect(count).toBe(1);
    });

    it('FAILED PAYMENT: should mark subscription as past_due and record failed transaction', async () => {
      const payload = {
        eventId: 'evt_failed_303',
        eventType: 'invoice.payment_failed',
        data: {
          subscriptionId: pendingSub._id.toString(),
          amount: 1000,
          failureReason: 'Insufficient funds on credit card',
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

      const updatedSub = await Subscription.findById(pendingSub._id);
      expect(updatedSub.status).toBe('past_due');

      const failedTx = await Payment.findOne({
        relatedId: pendingSub._id,
        status: 'failed',
      });
      expect(failedTx).toBeDefined();
      expect(failedTx.failureReason).toBe('Insufficient funds on credit card');
    });
  });

  // ============================================================================
  // 3. CANCEL-THEN-ACCESS-UNTIL-PERIOD-END & RESUME
  // ============================================================================
  describe('3. Subscription Cancellation, Retention of Access & Resume', () => {
    let activeSub;
    let periodEnd;

    beforeEach(async () => {
      const now = new Date();
      periodEnd = new Date(now);
      periodEnd.setDate(periodEnd.getDate() + 15); // 15 days left in cycle

      activeSub = await Subscription.create({
        fan: fanUser._id,
        creator: creatorUser._id,
        creatorProfile: creatorProfile._id,
        tier: tierBasic._id,
        priceAmount: 1000,
        currency: 'USD',
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        cancelAtPeriodEnd: false,
      });
    });

    it('CANCEL RULE: should keep status as active and retain access until period end', async () => {
      const res = await request(app)
        .post(`/api/v1/subscriptions/${activeSub._id}/cancel`)
        .set('Authorization', `Bearer ${fanToken}`)
        .send();

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.subscription.cancelAtPeriodEnd).toBe(true);
      expect(res.body.data.subscription.status).toBe('active'); // Still active!
      expect(res.body.data.accessUntil).toBeDefined();

      // Verify in DB
      const dbSub = await Subscription.findById(activeSub._id);
      expect(dbSub.status).toBe('active');
      expect(dbSub.cancelAtPeriodEnd).toBe(true);
      expect(dbSub.cancelledAt).toBeDefined();
    });

    it('should reject non-owner attempting to cancel subscription with 403 Forbidden', async () => {
      const res = await request(app)
        .post(`/api/v1/subscriptions/${activeSub._id}/cancel`)
        .set('Authorization', `Bearer ${fan2Token}`)
        .send();

      expect(res.status).toBe(403);
    });

    it('RESUME: should allow resuming a subscription scheduled for cancellation before period end', async () => {
      // 1. Cancel first
      await request(app)
        .post(`/api/v1/subscriptions/${activeSub._id}/cancel`)
        .set('Authorization', `Bearer ${fanToken}`)
        .send();

      // 2. Resume
      const res = await request(app)
        .post(`/api/v1/subscriptions/${activeSub._id}/resume`)
        .set('Authorization', `Bearer ${fanToken}`)
        .send();

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.subscription.cancelAtPeriodEnd).toBe(false);

      const dbSub = await Subscription.findById(activeSub._id);
      expect(dbSub.cancelAtPeriodEnd).toBe(false);
      expect(dbSub.cancelledAt).toBeNull();
    });
  });

  // ============================================================================
  // 4. CHANGE TIER & BILLING HISTORY
  // ============================================================================
  describe('4. Tier Change & Billing History', () => {
    let activeSub;

    beforeEach(async () => {
      const now = new Date();
      const end = new Date(now);
      end.setMonth(end.getMonth() + 1);

      activeSub = await Subscription.create({
        fan: fanUser._id,
        creator: creatorUser._id,
        creatorProfile: creatorProfile._id,
        tier: tierBasic._id,
        priceAmount: 1000,
        currency: 'USD',
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: end,
      });
      await Tier.findByIdAndUpdate(tierBasic._id, { $inc: { currentSubscribers: 1 } });
    });

    it('CHANGE TIER: should upgrade tier to VIP Gold and update tier subscriber counters', async () => {
      const res = await request(app)
        .post(`/api/v1/subscriptions/${activeSub._id}/change-tier`)
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          newTierId: tierPremium._id.toString(),
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.subscription.tier).toBe(tierPremium._id.toString());
      expect(res.body.data.subscription.priceAmount).toBe(2500);

      // Counter verification
      const oldTier = await Tier.findById(tierBasic._id);
      expect(oldTier.currentSubscribers).toBe(0);

      const newTier = await Tier.findById(tierPremium._id);
      expect(newTier.currentSubscribers).toBe(1);
    });

    it('BILLING HISTORY: should retrieve paginated transaction history for authenticated user', async () => {
      // Record sample transactions
      await Payment.create([
        {
          fan: fanUser._id,
          creator: creatorUser._id,
          type: 'subscription',
          relatedId: activeSub._id,
          amount: 1000,
          currency: 'USD',
          platformFee: 50,
          creatorEarnings: 950,
          status: 'succeeded',
        },
        {
          fan: fanUser._id,
          creator: creatorUser._id,
          type: 'tip',
          amount: 500,
          currency: 'USD',
          platformFee: 25,
          creatorEarnings: 475,
          status: 'succeeded',
        },
      ]);

      const res = await request(app)
        .get('/api/v1/billing/history')
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBe(2);
      expect(res.body.data.pagination.total).toBe(2);
      expect(res.body.data.items[0].platformFee).toBeDefined();
    });

    it('GET /api/v1/subscriptions/me: should return paginated list of fan subscriptions', async () => {
      const res = await request(app)
        .get('/api/v1/subscriptions/me')
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.items.length).toBe(1);
      expect(res.body.data.items[0].tier.title).toBe('Basic Fan Club');
    });

    it('GET /api/v1/subscriptions/:id: should return subscription details for fan or creator', async () => {
      // 1. Fan access
      const resFan = await request(app)
        .get(`/api/v1/subscriptions/${activeSub._id}`)
        .set('Authorization', `Bearer ${fanToken}`);
      expect(resFan.status).toBe(200);

      // 2. Creator access
      const resCreator = await request(app)
        .get(`/api/v1/subscriptions/${activeSub._id}`)
        .set('Authorization', `Bearer ${creatorToken}`);
      expect(resCreator.status).toBe(200);

      // 3. Unauthorized other fan
      const resOther = await request(app)
        .get(`/api/v1/subscriptions/${activeSub._id}`)
        .set('Authorization', `Bearer ${fan2Token}`);
      expect(resOther.status).toBe(403);
    });
  });
});
