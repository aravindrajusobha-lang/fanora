const request = require('supertest');
const mongoose = require('mongoose');
const os = require('os');

const app = require('../src/app');
const { User, CreatorProfile, Tier, Subscription } = require('../src/models');
const { MAX_TIERS_PER_CREATOR } = require('../src/services/tier.service');

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fanora_test_tiers';

describe('Tier Management & Creator Ownership Suite (Phase 5)', () => {
  let fanUser, fanToken;
  let creatorA, creatorAToken, creatorAProfile;
  let creatorB, creatorBToken, creatorBProfile;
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

    // 1. Create Fan User
    const fanRes = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_tier_tester',
      email: 'fan@example.com',
      password: 'Password123!@#',
      displayName: 'Fan Tester',
    });
    fanUser = fanRes.body.data.user;
    fanToken = fanRes.body.data.accessToken;

    // 2. Create Creator A
    creatorA = await User.create({
      username: 'creator_alpha',
      email: 'alpha@example.com',
      password: 'Password123!@#',
      displayName: 'Alpha Creator',
      roles: ['fan', 'creator'],
    });
    creatorAProfile = await CreatorProfile.create({
      user: creatorA._id,
      pageName: 'alpha-channel',
      displayName: 'Alpha Creator',
      category: 'technology',
      bio: 'High-tech coding tutorials',
    });
    const loginAlphaRes = await request(app).post('/api/v1/auth/login').send({
      email: 'alpha@example.com',
      password: 'Password123!@#',
    });
    creatorAToken = loginAlphaRes.body.data.accessToken;

    // 3. Create Creator B
    creatorB = await User.create({
      username: 'creator_beta',
      email: 'beta@example.com',
      password: 'Password123!@#',
      displayName: 'Beta Creator',
      roles: ['fan', 'creator'],
    });
    creatorBProfile = await CreatorProfile.create({
      user: creatorB._id,
      pageName: 'beta-music',
      displayName: 'Beta Musician',
      category: 'music',
      bio: 'Exclusive music tracks',
    });
    const loginBetaRes = await request(app).post('/api/v1/auth/login').send({
      email: 'beta@example.com',
      password: 'Password123!@#',
    });
    creatorBToken = loginBetaRes.body.data.accessToken;

    // 4. Create Admin User
    adminUser = await User.create({
      username: 'admin_tiers',
      email: 'admin_tiers@example.com',
      password: 'Password123!@#',
      displayName: 'Tier Admin',
      roles: ['fan', 'admin'],
    });
    const loginAdminRes = await request(app).post('/api/v1/auth/login').send({
      email: 'admin_tiers@example.com',
      password: 'Password123!@#',
    });
    adminToken = loginAdminRes.body.data.accessToken;
  });

  describe('1. Tier Creation (POST /api/v1/tiers)', () => {
    it('should permit authenticated creator to create a tier with minor units and benefits', async () => {
      const payload = {
        title: 'Silver Supporter',
        description: 'Access to patron-only posts and Discord badge',
        priceAmount: 500, // $5.00 in minor units
        currency: 'USD',
        billingInterval: 'monthly',
        benefits: ['Patron Discord Role', 'Early Access Posts'],
        maxSubscribers: 100,
      };

      const res = await request(app)
        .post('/api/v1/tiers')
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tier).toBeDefined();
      expect(res.body.data.tier.title).toBe('Silver Supporter');
      expect(res.body.data.tier.priceAmount).toBe(500);
      expect(res.body.data.tier.billingInterval).toBe('monthly');
      expect(res.body.data.tier.benefits).toEqual(['Patron Discord Role', 'Early Access Posts']);
      expect(res.body.data.tier.creator).toBe(creatorA._id.toString());
      expect(res.body.data.tier.creatorProfile).toBe(creatorAProfile._id.toString());
      expect(res.body.data.tier.order).toBe(0);
      expect(res.body.data.tier.isActive).toBe(true);
      expect(res.body.data.tier.isArchived).toBe(false);
    });

    it('should reject tier creation by fan role with 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/v1/tiers')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          title: 'Unauthorized Fan Tier',
          description: 'Fans should not create tiers',
          priceAmount: 1000,
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should reject tier creation by unauthenticated guest with 401 Unauthorized', async () => {
      const res = await request(app).post('/api/v1/tiers').send({
        title: 'Guest Tier',
        description: 'No auth',
        priceAmount: 500,
      });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should reject non-integer price amounts (minor units enforcement)', async () => {
      const res = await request(app)
        .post('/api/v1/tiers')
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          title: 'Float Price Tier',
          description: 'Invalid price amount with cents as decimals',
          priceAmount: 4.99, // Float: must be 499
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].message).toMatch(/minor units|integer/i);
    });

    it('should reject negative price amounts', async () => {
      const res = await request(app)
        .post('/api/v1/tiers')
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          title: 'Negative Price Tier',
          description: 'Invalid negative price',
          priceAmount: -500,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].message).toMatch(/negative/i);
    });

    it('should reject invalid billing intervals (only monthly/yearly allowed)', async () => {
      const res = await request(app)
        .post('/api/v1/tiers')
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          title: 'Weekly Tier',
          description: 'Invalid billing interval',
          priceAmount: 200,
          billingInterval: 'weekly',
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].message).toMatch(/monthly.*yearly/i);
    });

    it('should enforce MAX_TIERS_PER_CREATOR limit (10 tiers)', async () => {
      // Create 10 tiers directly in database
      const tierDocs = [];
      for (let i = 0; i < MAX_TIERS_PER_CREATOR; i++) {
        tierDocs.push({
          creator: creatorA._id,
          creatorProfile: creatorAProfile._id,
          title: `Tier ${i + 1}`,
          description: `Description for tier ${i + 1}`,
          priceAmount: (i + 1) * 100,
          billingInterval: 'monthly',
          order: i,
        });
      }
      await Tier.insertMany(tierDocs);

      // Attempt to create the 11th tier via API
      const res = await request(app)
        .post('/api/v1/tiers')
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          title: 'Tier 11 (Exceeding Limit)',
          description: 'Should be rejected',
          priceAmount: 1100,
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/maximum limit of 10 active tiers/i);
    });
  });

  describe('2. Listing & Retrieving Tiers (GET /creators/:id/tiers & GET /tiers/:id)', () => {
    let tierA1, tierA2, tierAArchived;

    beforeEach(async () => {
      tierA1 = await Tier.create({
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        title: 'Tier 1 - Bronze',
        description: 'Bronze perk level',
        priceAmount: 300,
        billingInterval: 'monthly',
        order: 0,
        isActive: true,
        isArchived: false,
      });

      tierA2 = await Tier.create({
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        title: 'Tier 2 - Gold',
        description: 'Gold perk level',
        priceAmount: 1500,
        billingInterval: 'monthly',
        order: 1,
        isActive: true,
        isArchived: false,
      });

      tierAArchived = await Tier.create({
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        title: 'Tier Archived - Legacy',
        description: 'Legacy discontinued tier',
        priceAmount: 500,
        billingInterval: 'monthly',
        order: 2,
        isActive: false,
        isArchived: true,
      });
    });

    it('should return public active tiers for a creator (by CreatorProfile ID)', async () => {
      const res = await request(app).get(`/api/v1/creators/${creatorAProfile._id}/tiers`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tiers).toHaveLength(2);
      expect(res.body.data.tiers[0].title).toBe('Tier 1 - Bronze');
      expect(res.body.data.tiers[1].title).toBe('Tier 2 - Gold');
    });

    it('should return public active tiers for a creator (by User ID)', async () => {
      const res = await request(app).get(`/api/v1/creators/${creatorA._id}/tiers`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tiers).toHaveLength(2);
    });

    it('should include archived tiers when requested via ?includeArchived=true', async () => {
      const res = await request(app).get(
        `/api/v1/creators/${creatorAProfile._id}/tiers?includeArchived=true`
      );

      expect(res.status).toBe(200);
      expect(res.body.data.tiers).toHaveLength(3);
    });

    it('should get a single tier by ID (GET /api/v1/tiers/:id)', async () => {
      const res = await request(app).get(`/api/v1/tiers/${tierA1._id}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tier._id).toBe(tierA1._id.toString());
      expect(res.body.data.tier.title).toBe('Tier 1 - Bronze');
      expect(res.body.data.tier.creator).toBeDefined();
    });

    it('should return 404 for a nonexistent tier ID', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const res = await request(app).get(`/api/v1/tiers/${fakeId}`);

      expect(res.status).toBe(404);
      expect(res.body.success).toBe(false);
    });
  });

  describe('3. Updating Tiers & Future-Billing Rule (PATCH /api/v1/tiers/:id)', () => {
    let tierA;

    beforeEach(async () => {
      tierA = await Tier.create({
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        title: 'Original Tier Title',
        description: 'Original description',
        priceAmount: 500, // $5.00
        billingInterval: 'monthly',
        benefits: ['Benefit 1'],
      });
    });

    it('should allow the owner creator to update tier attributes', async () => {
      const res = await request(app)
        .patch(`/api/v1/tiers/${tierA._id}`)
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          title: 'Updated VIP Tier',
          priceAmount: 800, // $8.00
          benefits: ['Benefit 1', 'Benefit 2 VIP'],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tier.title).toBe('Updated VIP Tier');
      expect(res.body.data.tier.priceAmount).toBe(800);
      expect(res.body.data.tier.benefits).toHaveLength(2);
    });

    it('should ENFORCE OWNERSHIP: Creator B CANNOT update Creator A tier (403 Forbidden)', async () => {
      const res = await request(app)
        .patch(`/api/v1/tiers/${tierA._id}`)
        .set('Authorization', `Bearer ${creatorBToken}`)
        .send({
          title: 'Hacked by Creator B',
          priceAmount: 100,
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);

      // Verify DB was NOT modified
      const freshTier = await Tier.findById(tierA._id);
      expect(freshTier.title).toBe('Original Tier Title');
    });

    it('should allow Admin to update any creator tier (administrative bypass)', async () => {
      const res = await request(app)
        .patch(`/api/v1/tiers/${tierA._id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Admin Moderated Tier',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.tier.title).toBe('Admin Moderated Tier');
    });

    it('FUTURE BILLING RULE: Tier price updates MUST NOT alter existing subscription locked rates', async () => {
      // 1. Existing Fan has subscribed to tierA at original priceAmount (500)
      const existingSub = await Subscription.create({
        fan: fanUser._id,
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        tier: tierA._id,
        status: 'active',
        priceAmount: 500, // snapshot of tier price at subscription time
        currency: 'USD',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      });

      // 2. Creator A updates the tier price to 1200 minor units ($12.00)
      const updateRes = await request(app)
        .patch(`/api/v1/tiers/${tierA._id}`)
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          priceAmount: 1200,
        });

      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.tier.priceAmount).toBe(1200);

      // 3. Verify the existing subscription document priceAmount was NOT changed!
      const refreshedSub = await Subscription.findById(existingSub._id);
      expect(refreshedSub.priceAmount).toBe(500); // Subscribed price preserved
      expect(refreshedSub.status).toBe('active');
    });
  });

  describe('4. Deleting & Archiving Tiers (DELETE /api/v1/tiers/:id)', () => {
    let tierWithoutSubs, tierWithSubs;

    beforeEach(async () => {
      // Tier 1: No subscribers
      tierWithoutSubs = await Tier.create({
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        title: 'Empty Tier',
        description: 'Has no subscribers',
        priceAmount: 400,
        billingInterval: 'monthly',
      });

      // Tier 2: With active subscriber
      tierWithSubs = await Tier.create({
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        title: 'Populated Tier',
        description: 'Has active subscribers',
        priceAmount: 1000,
        billingInterval: 'monthly',
      });

      await Subscription.create({
        fan: fanUser._id,
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        tier: tierWithSubs._id,
        status: 'active',
        priceAmount: 1000,
        currency: 'USD',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      });
    });

    it('should ENFORCE OWNERSHIP: Creator B CANNOT delete Creator A tier (403 Forbidden)', async () => {
      const res = await request(app)
        .delete(`/api/v1/tiers/${tierWithoutSubs._id}`)
        .set('Authorization', `Bearer ${creatorBToken}`);

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);

      const unchangedTier = await Tier.findById(tierWithoutSubs._id);
      expect(unchangedTier.isDeleted).toBe(false);
    });

    it('ARCHIVE RULE: should ARCHIVE instead of deleting when tier has active subscribers', async () => {
      const res = await request(app)
        .delete(`/api/v1/tiers/${tierWithSubs._id}`)
        .set('Authorization', `Bearer ${creatorAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.archived).toBe(true);
      expect(res.body.data.deleted).toBe(false);
      expect(res.body.data.activeSubscribers).toBe(1);

      // Verify in DB: Tier is marked isArchived=true, isActive=false, NOT isDeleted=true
      const archivedTier = await Tier.findById(tierWithSubs._id);
      expect(archivedTier.isArchived).toBe(true);
      expect(archivedTier.isActive).toBe(false);
      expect(archivedTier.isDeleted).toBe(false);
    });

    it('ARCHIVE RULE: should BLOCK deletion with 400 if block=true query param is set', async () => {
      const res = await request(app)
        .delete(`/api/v1/tiers/${tierWithSubs._id}?block=true`)
        .set('Authorization', `Bearer ${creatorAToken}`);

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/active subscriber|must be archived/i);
    });

    it('SAFE DELETION: should soft-delete tier when it has NO active subscribers', async () => {
      const res = await request(app)
        .delete(`/api/v1/tiers/${tierWithoutSubs._id}`)
        .set('Authorization', `Bearer ${creatorAToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.deleted).toBe(true);
      expect(res.body.data.archived).toBe(false);

      // Verify in DB: isDeleted=true, deletedAt is timestamped
      const deletedTier = await Tier.findById(tierWithoutSubs._id);
      expect(deletedTier.isDeleted).toBe(true);
      expect(deletedTier.isActive).toBe(false);
      expect(deletedTier.deletedAt).toBeInstanceOf(Date);
    });
  });

  describe('5. Reordering Tiers (PATCH /api/v1/tiers/reorder)', () => {
    let t0, t1, t2;

    beforeEach(async () => {
      t0 = await Tier.create({
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        title: 'Tier 0',
        description: 'T0',
        priceAmount: 100,
        order: 0,
      });
      t1 = await Tier.create({
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        title: 'Tier 1',
        description: 'T1',
        priceAmount: 200,
        order: 1,
      });
      t2 = await Tier.create({
        creator: creatorA._id,
        creatorProfile: creatorAProfile._id,
        title: 'Tier 2',
        description: 'T2',
        priceAmount: 300,
        order: 2,
      });
    });

    it('should reorder creator tiers using an array of tier IDs', async () => {
      // Desired new order: t2 (0), t0 (1), t1 (2)
      const res = await request(app)
        .patch('/api/v1/tiers/reorder')
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          tierIds: [t2._id.toString(), t0._id.toString(), t1._id.toString()],
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.tiers).toHaveLength(3);

      const refreshedT2 = await Tier.findById(t2._id);
      const refreshedT0 = await Tier.findById(t0._id);
      const refreshedT1 = await Tier.findById(t1._id);

      expect(refreshedT2.order).toBe(0);
      expect(refreshedT0.order).toBe(1);
      expect(refreshedT1.order).toBe(2);
    });

    it('should ENFORCE OWNERSHIP: cannot reorder when list includes another creator tier', async () => {
      // Creator B's tier
      const tForeign = await Tier.create({
        creator: creatorB._id,
        creatorProfile: creatorBProfile._id,
        title: 'Creator B Tier',
        description: 'Foreign',
        priceAmount: 500,
        order: 0,
      });

      // Creator A attempts to reorder including Creator B's tier
      const res = await request(app)
        .patch('/api/v1/tiers/reorder')
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          tierIds: [t0._id.toString(), tForeign._id.toString()],
        });

      expect(res.status).toBe(403);
      expect(res.body.success).toBe(false);
    });

    it('should reject reordering with non-existent tier IDs', async () => {
      const fakeId = new mongoose.Types.ObjectId();
      const res = await request(app)
        .patch('/api/v1/tiers/reorder')
        .set('Authorization', `Bearer ${creatorAToken}`)
        .send({
          tierIds: [t0._id.toString(), fakeId.toString()],
        });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });
  });
});
