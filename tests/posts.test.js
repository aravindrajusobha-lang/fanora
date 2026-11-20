const request = require('supertest');
const mongoose = require('mongoose');
const os = require('os');
const app = require('../src/app');
const {
  User,
  CreatorProfile,
  Tier,
  Subscription,
  Post,
  PostUnlock,
  Payment,
  Comment,
} = require('../src/models');

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fanora_test_posts';

describe('Posts & Central Access Engine Suite (Phase 7)', () => {
  let fanGuestToken; // unauthenticated
  let fanBasicUser, fanBasicToken;
  let fanVipUser, fanVipToken;
  let fanExpiredUser, fanExpiredToken;
  let creatorUser, creatorToken, creatorProfile;
  let adminUser, adminToken;

  let tierBasic, tierVip;
  let postPublic, postTierBasic, postTierVip, postPayPerPost, postDraft;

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

    // 1. Create Creator User
    creatorUser = await User.create({
      username: 'creator_photographer',
      email: 'creator@photo.com',
      password: 'Password123!@#',
      displayName: 'Pro Photographer',
      roles: ['fan', 'creator'],
    });
    const cLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'creator@photo.com',
      password: 'Password123!@#',
    });
    creatorToken = cLogin.body.data.accessToken;

    creatorProfile = await CreatorProfile.create({
      user: creatorUser._id,
      pageName: 'pro-photo',
      displayName: 'Pro Photo Studio',
      bio: 'High resolution landscape photos',
      category: 'art',
      postCount: 0,
    });

    // 2. Create Tiers (Basic = order 0, VIP = order 1)
    tierBasic = await Tier.create({
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      title: 'Bronze Member',
      description: 'Bronze level access',
      priceAmount: 500,
      currency: 'USD',
      billingInterval: 'monthly',
      order: 0,
    });

    tierVip = await Tier.create({
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      title: 'Gold VIP Member',
      description: 'Gold level access',
      priceAmount: 2000,
      currency: 'USD',
      billingInterval: 'monthly',
      order: 1,
    });

    // 3. Create Fans
    // Fan Basic (Subscribed to Bronze tier)
    const fan1Res = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_bronze',
      email: 'bronze@fan.com',
      password: 'Password123!@#',
      displayName: 'Bronze Fan',
    });
    fanBasicUser = fan1Res.body.data.user;
    fanBasicToken = fan1Res.body.data.accessToken;

    const futureDate = new Date();
    futureDate.setMonth(futureDate.getMonth() + 1);

    await Subscription.create({
      fan: fanBasicUser._id,
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      tier: tierBasic._id,
      priceAmount: 500,
      currency: 'USD',
      status: 'active',
      currentPeriodStart: new Date(),
      currentPeriodEnd: futureDate,
    });

    // Fan VIP (Subscribed to Gold VIP tier)
    const fan2Res = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_vip',
      email: 'vip@fan.com',
      password: 'Password123!@#',
      displayName: 'VIP Fan',
    });
    fanVipUser = fan2Res.body.data.user;
    fanVipToken = fan2Res.body.data.accessToken;

    await Subscription.create({
      fan: fanVipUser._id,
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      tier: tierVip._id,
      priceAmount: 2000,
      currency: 'USD',
      status: 'active',
      currentPeriodStart: new Date(),
      currentPeriodEnd: futureDate,
    });

    // Fan Expired (Subscription ended in the past)
    const fan3Res = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_expired',
      email: 'expired@fan.com',
      password: 'Password123!@#',
      displayName: 'Expired Fan',
    });
    fanExpiredUser = fan3Res.body.data.user;
    fanExpiredToken = fan3Res.body.data.accessToken;

    const pastDate = new Date();
    pastDate.setDate(pastDate.getDate() - 5);

    await Subscription.create({
      fan: fanExpiredUser._id,
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      tier: tierBasic._id,
      priceAmount: 500,
      currency: 'USD',
      status: 'expired',
      currentPeriodStart: new Date(Date.now() - 35 * 24 * 60 * 60 * 1000),
      currentPeriodEnd: pastDate,
    });

    // 4. Create Admin User
    adminUser = await User.create({
      username: 'admin_inspector',
      email: 'admin@inspect.com',
      password: 'Password123!@#',
      displayName: 'Admin Inspector',
      roles: ['fan', 'admin'],
    });
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'admin@inspect.com',
      password: 'Password123!@#',
    });
    adminToken = adminLogin.body.data.accessToken;

    // 5. Create Posts
    // Post A: Public
    postPublic = await Post.create({
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      title: 'Free Public Gallery',
      previewText: 'A glimpse of nature',
      body: 'SECRET_FULL_BODY: Public landscape high-res details.',
      visibility: 'public',
      status: 'published',
      media: [{ url: '/uploads/public_photo.jpg', type: 'image', caption: 'Public Photo' }],
    });

    // Post B: Tier Basic (minTierOrder: 0)
    postTierBasic = await Post.create({
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      title: 'Bronze Exclusive Shot',
      previewText: 'Exclusive bronze wallpaper preview',
      body: 'SECRET_FULL_BODY: Behind-the-scenes camera setup and RAW photos.',
      visibility: 'tier',
      requiredTier: tierBasic._id,
      minTierOrder: 0,
      status: 'published',
      media: [{ url: '/uploads/bronze_raw.jpg', type: 'image', caption: 'Bronze Exclusive' }],
    });

    // Post C: Tier VIP (minTierOrder: 1)
    postTierVip = await Post.create({
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      title: 'VIP Masterclass Secrets',
      previewText: 'VIP preview text only',
      body: 'SECRET_FULL_BODY: 4K uncompressed project files and tutorial.',
      visibility: 'tier',
      requiredTier: tierVip._id,
      minTierOrder: 1,
      status: 'published',
      media: [{ url: '/uploads/vip_masterclass.zip', type: 'document', caption: 'VIP Asset' }],
    });

    // Post D: Pay-Per-Post
    postPayPerPost = await Post.create({
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      title: 'Limited Edition Photo Bundle',
      previewText: 'Preview of limited edition bundle',
      body: 'SECRET_FULL_BODY: Download key for limited prints.',
      visibility: 'pay_per_post',
      payPerPostPrice: 1500, // $15.00
      currency: 'USD',
      status: 'published',
      media: [{ url: '/uploads/bundle_archive.zip', type: 'document', caption: 'Bundle' }],
    });

    // Post E: Draft Post
    postDraft = await Post.create({
      creator: creatorUser._id,
      creatorProfile: creatorProfile._id,
      title: 'Unpublished Draft Idea',
      previewText: 'Draft preview',
      body: 'SECRET_FULL_BODY: Draft post content.',
      visibility: 'public',
      status: 'draft',
      isPublished: false,
    });
  });

  // ============================================================================
  // 1. POST CREATION & FIELD MANAGEMENT
  // ============================================================================
  describe('1. Post Creation & Updates', () => {
    it('should allow creator to create a post with title, body, previewText, and media', async () => {
      const res = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
          title: 'Night Sky Photography',
          body: 'Capturing the Milky Way with long exposure.',
          previewText: 'Preview: Night sky photography setup',
          visibility: 'public',
          media: [{ url: '/uploads/milky_way.jpg', type: 'image', caption: 'Milky Way' }],
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.post.title).toBe('Night Sky Photography');
      expect(res.body.data.post.body).toBe('Capturing the Milky Way with long exposure.');

      // Verify creatorProfile postCount incremented
      const profile = await CreatorProfile.findById(creatorProfile._id);
      expect(profile.postCount).toBe(1);
    });

    it('should reject non-creator from creating a post with 403 Forbidden', async () => {
      const res = await request(app)
        .post('/api/v1/posts')
        .set('Authorization', `Bearer ${fanBasicToken}`)
        .send({
          title: 'Unauthorized Post',
          body: 'I am a fan trying to post',
        });

      expect(res.status).toBe(403);
    });
  });

  // ============================================================================
  // 2. CENTRAL ACCESS ENGINE & LEAKED-FIELD CHECKS
  // ============================================================================
  describe('2. Central Access Engine & Leaked-Field Verification', () => {
    it('PUBLIC POST: should allow guest (unauthenticated) to see full body and media', async () => {
      const res = await request(app).get(`/api/v1/posts/${postPublic._id}`);

      expect(res.status).toBe(200);
      expect(res.body.data.post.isLocked).toBe(false);
      expect(res.body.data.post.hasAccess).toBe(true);
      expect(res.body.data.post.body).toContain('SECRET_FULL_BODY: Public landscape');
      expect(res.body.data.post.media).toHaveLength(1);
    });

    it('TIER-ONLY POST (GUEST): should lock post and NEVER leak full body or media URLs', async () => {
      const res = await request(app).get(`/api/v1/posts/${postTierBasic._id}`);

      expect(res.status).toBe(200);
      const post = res.body.data.post;

      // Access checks
      expect(post.isLocked).toBe(true);
      expect(post.hasAccess).toBe(false);
      expect(post.previewText).toBe('Exclusive bronze wallpaper preview');

      // CRITICAL LEAKED-FIELD CHECKS:
      expect(post.body).toBeUndefined();
      expect(post.content).toBeUndefined();
      expect(post.media).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('SECRET_FULL_BODY');
      expect(JSON.stringify(res.body)).not.toContain('/uploads/bronze_raw.jpg');
    });

    it('TIER-ONLY POST (INSUFFICIENT TIER RANK): Bronze subscriber CANNOT access Gold VIP post and fields are NOT leaked', async () => {
      const res = await request(app)
        .get(`/api/v1/posts/${postTierVip._id}`)
        .set('Authorization', `Bearer ${fanBasicToken}`);

      expect(res.status).toBe(200);
      const post = res.body.data.post;

      expect(post.isLocked).toBe(true);
      expect(post.hasAccess).toBe(false);
      expect(post.body).toBeUndefined();
      expect(post.media).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('SECRET_FULL_BODY');
      expect(JSON.stringify(res.body)).not.toContain('vip_masterclass.zip');
    });

    it('TIER-ONLY POST (SUFFICIENT TIER RANK): Gold VIP subscriber CAN access both Basic and VIP posts', async () => {
      // 1. VIP access to VIP post
      const resVip = await request(app)
        .get(`/api/v1/posts/${postTierVip._id}`)
        .set('Authorization', `Bearer ${fanVipToken}`);

      expect(resVip.status).toBe(200);
      expect(resVip.body.data.post.isLocked).toBe(false);
      expect(resVip.body.data.post.hasAccess).toBe(true);
      expect(resVip.body.data.post.body).toContain('SECRET_FULL_BODY: 4K uncompressed');
      expect(resVip.body.data.post.media[0].url).toBe('/uploads/vip_masterclass.zip');

      // 2. VIP access to lower Bronze post (hierarchical tier rank)
      const resBasic = await request(app)
        .get(`/api/v1/posts/${postTierBasic._id}`)
        .set('Authorization', `Bearer ${fanVipToken}`);

      expect(resBasic.status).toBe(200);
      expect(resBasic.body.data.post.isLocked).toBe(false);
    });

    it('EXPIRED SUBSCRIPTION: should DENY access to tier posts when subscription is expired', async () => {
      const res = await request(app)
        .get(`/api/v1/posts/${postTierBasic._id}`)
        .set('Authorization', `Bearer ${fanExpiredToken}`);

      expect(res.status).toBe(200);
      const post = res.body.data.post;

      expect(post.isLocked).toBe(true);
      expect(post.hasAccess).toBe(false);
      expect(post.body).toBeUndefined();
      expect(post.media).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('SECRET_FULL_BODY');
    });

    it('CREATOR & ADMIN BYPASS: Creator and platform admin can access any post including drafts', async () => {
      // 1. Creator access to their own VIP post
      const resCreator = await request(app)
        .get(`/api/v1/posts/${postTierVip._id}`)
        .set('Authorization', `Bearer ${creatorToken}`);
      expect(resCreator.body.data.post.isLocked).toBe(false);
      expect(resCreator.body.data.post.body).toContain('SECRET_FULL_BODY');

      // 2. Creator access to draft post
      const resDraft = await request(app)
        .get(`/api/v1/posts/${postDraft._id}`)
        .set('Authorization', `Bearer ${creatorToken}`);
      expect(resDraft.status).toBe(200);
      expect(resDraft.body.data.post.isLocked).toBe(false);

      // 3. Admin access to VIP post
      const resAdmin = await request(app)
        .get(`/api/v1/posts/${postTierVip._id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(resAdmin.body.data.post.isLocked).toBe(false);

      // 4. Guest access to draft post returns 404
      const resGuestDraft = await request(app).get(`/api/v1/posts/${postDraft._id}`);
      expect(resGuestDraft.status).toBe(404);
    });

    it('FEED LEAKED-FIELD CHECK (GET /api/v1/posts): Locked posts in feed NEVER leak body or media URLs', async () => {
      const res = await request(app).get('/api/v1/posts');

      expect(res.status).toBe(200);
      expect(res.body.data.items).toBeDefined();

      const items = res.body.data.items;
      const lockedItems = items.filter((p) => p.isLocked === true);
      expect(lockedItems.length).toBeGreaterThan(0);

      lockedItems.forEach((post) => {
        expect(post.body).toBeUndefined();
        expect(post.content).toBeUndefined();
        expect(post.media).toBeUndefined();
      });
    });
  });

  // ============================================================================
  // 3. PAY-PER-POST UNLOCKING & GET /posts/unlocked/me
  // ============================================================================
  describe('3. Pay-Per-Post Unlocking & Transactions', () => {
    it('PAY-PER-POST: should deny access before unlock and grant access after purchase', async () => {
      // 1. Pre-purchase check: post is locked
      const resBefore = await request(app)
        .get(`/api/v1/posts/${postPayPerPost._id}`)
        .set('Authorization', `Bearer ${fanBasicToken}`);

      expect(resBefore.body.data.post.isLocked).toBe(true);
      expect(resBefore.body.data.post.body).toBeUndefined();

      // 2. Purchase / Unlock post
      const unlockRes = await request(app)
        .post(`/api/v1/posts/${postPayPerPost._id}/unlock`)
        .set('Authorization', `Bearer ${fanBasicToken}`)
        .send();

      expect(unlockRes.status).toBe(200);
      expect(unlockRes.body.success).toBe(true);
      expect(unlockRes.body.data.post.isLocked).toBe(false);
      expect(unlockRes.body.data.post.body).toContain('SECRET_FULL_BODY: Download key');
      expect(unlockRes.body.data.transaction.platformFee).toBe(75); // 5% of 1500
      expect(unlockRes.body.data.transaction.creatorEarnings).toBe(1425); // 1500 - 75

      // 3. Post-purchase check: GET /posts/:id now has access
      const resAfter = await request(app)
        .get(`/api/v1/posts/${postPayPerPost._id}`)
        .set('Authorization', `Bearer ${fanBasicToken}`);

      expect(resAfter.body.data.post.isLocked).toBe(false);
      expect(resAfter.body.data.post.body).toContain('SECRET_FULL_BODY: Download key');

      // 4. Duplicate purchase attempt rejected
      const dupRes = await request(app)
        .post(`/api/v1/posts/${postPayPerPost._id}/unlock`)
        .set('Authorization', `Bearer ${fanBasicToken}`)
        .send();

      expect(dupRes.status).toBe(409);
    });

    it('GET /api/v1/posts/unlocked/me: should return list of posts unlocked by user', async () => {
      // Unlock post first
      await request(app)
        .post(`/api/v1/posts/${postPayPerPost._id}/unlock`)
        .set('Authorization', `Bearer ${fanBasicToken}`)
        .send();

      const res = await request(app)
        .get('/api/v1/posts/unlocked/me')
        .set('Authorization', `Bearer ${fanBasicToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].post.title).toBe('Limited Edition Photo Bundle');
    });
  });

  // ============================================================================
  // 4. PROTECTED MEDIA & SIGNED URLS
  // ============================================================================
  describe('4. Protected Media & Signed URLs (GET /api/v1/posts/:id/media)', () => {
    it('should generate short-lived signed URLs for authorized users', async () => {
      const res = await request(app)
        .get(`/api/v1/posts/${postTierVip._id}/media`)
        .set('Authorization', `Bearer ${fanVipToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.media).toHaveLength(1);
      expect(res.body.data.media[0].url).toContain('token=');
      expect(res.body.data.media[0].url).toContain('expires=');
      expect(res.body.data.media[0].expiresAt).toBeDefined();
    });

    it('should reject unauthorized user attempting to fetch protected media with 403 Forbidden', async () => {
      const res = await request(app)
        .get(`/api/v1/posts/${postTierVip._id}/media`)
        .set('Authorization', `Bearer ${fanBasicToken}`);

      expect(res.status).toBe(403);
    });
  });

  // ============================================================================
  // 5. COMMENTS & LIKES
  // ============================================================================
  describe('5. Comments & Likes Interactions', () => {
    it('should allow authorized user to comment and list comments', async () => {
      // Add comment
      const commentRes = await request(app)
        .post(`/api/v1/posts/${postPublic._id}/comments`)
        .set('Authorization', `Bearer ${fanBasicToken}`)
        .send({
          text: 'Stunning landscape shot!',
        });

      expect(commentRes.status).toBe(201);
      expect(commentRes.body.data.comment.text).toBe('Stunning landscape shot!');

      // List comments
      const listRes = await request(app).get(`/api/v1/posts/${postPublic._id}/comments`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.items).toHaveLength(1);
      expect(listRes.body.data.items[0].text).toBe('Stunning landscape shot!');
    });

    it('should reject unauthorized user commenting on locked post with 403 Forbidden', async () => {
      const res = await request(app)
        .post(`/api/v1/posts/${postTierVip._id}/comments`)
        .set('Authorization', `Bearer ${fanBasicToken}`)
        .send({
          text: 'Trying to comment without VIP tier',
        });

      expect(res.status).toBe(403);
    });

    it('should toggle like on post', async () => {
      // Like
      const likeRes = await request(app)
        .post(`/api/v1/posts/${postPublic._id}/like`)
        .set('Authorization', `Bearer ${fanBasicToken}`);

      expect(likeRes.status).toBe(200);
      expect(likeRes.body.data.liked).toBe(true);
      expect(likeRes.body.data.likeCount).toBe(1);

      // Unlike
      const unlikeRes = await request(app)
        .post(`/api/v1/posts/${postPublic._id}/like`)
        .set('Authorization', `Bearer ${fanBasicToken}`);

      expect(unlikeRes.status).toBe(200);
      expect(unlikeRes.body.data.liked).toBe(false);
      expect(unlikeRes.body.data.likeCount).toBe(0);
    });
  });
});
