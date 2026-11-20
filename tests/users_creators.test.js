const request = require('supertest');
const mongoose = require('mongoose');
const os = require('os');
const path = require('path');
const fs = require('fs');

const app = require('../src/app');
const { User, CreatorProfile, Tier } = require('../src/models');

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fanora_test_users_creators';

describe('User Profile & Creator Management Suite (Phase 4)', () => {
  let fanUser, fanToken;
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
    // Clean up test uploads directory if created
    const testUploadsDir = path.join(process.cwd(), 'uploads');
    if (fs.existsSync(testUploadsDir)) {
      fs.rmSync(testUploadsDir, { recursive: true, force: true });
    }
  });

  beforeEach(async () => {
    const collections = mongoose.connection.collections;
    for (const key in collections) {
      await collections[key].deleteMany({});
    }

    // 1. Create Fan User
    const fanRes = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_anna',
      email: 'anna@example.com',
      password: 'Password123!@#',
      displayName: 'Anna Fan',
    });
    fanUser = fanRes.body.data.user;
    fanToken = fanRes.body.data.accessToken;

    // 2. Create Creator User
    creatorUser = await User.create({
      username: 'creator_marco',
      email: 'marco@example.com',
      password: 'Password123!@#',
      displayName: 'Marco Creator',
      roles: ['fan', 'creator'],
    });
    const cLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'marco@example.com',
      password: 'Password123!@#',
    });
    creatorToken = cLogin.body.data.accessToken;

    creatorProfile = await CreatorProfile.create({
      user: creatorUser._id,
      pageName: 'marco-art',
      displayName: 'Marco Art Studio',
      bio: 'Digital artist and illustrator',
      category: 'art',
      subscriberCount: 25,
      postCount: 10,
    });

    // 3. Create Admin User
    adminUser = await User.create({
      username: 'admin_super',
      email: 'superadmin@example.com',
      password: 'Password123!@#',
      displayName: 'Super Admin',
      roles: ['fan', 'admin'],
    });
    const aLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'superadmin@example.com',
      password: 'Password123!@#',
    });
    adminToken = aLogin.body.data.accessToken;
  });

  // ============================================================================
  // USER PROFILE ENDPOINTS
  // ============================================================================
  describe('GET /api/v1/users/me', () => {
    it('should return authenticated user profile with 200 OK', async () => {
      const res = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('anna@example.com');
      expect(res.body.data.user.displayName).toBe('Anna Fan');
      expect(res.body.data.user.password).toBeUndefined();
    });

    it('should reject unauthenticated request with 401', async () => {
      const res = await request(app).get('/api/v1/users/me');
      expect(res.status).toBe(401);
    });
  });

  describe('PATCH /api/v1/users/me', () => {
    it('should update whitelisted profile fields (displayName, bio) with 200 OK', async () => {
      const res = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          displayName: 'Anna Banana',
          bio: 'Passionate digital art supporter',
        });

      expect(res.status).toBe(200);
      expect(res.body.data.user.displayName).toBe('Anna Banana');
      expect(res.body.data.user.bio).toBe('Passionate digital art supporter');

      // Verify in DB
      const dbUser = await User.findById(fanUser._id);
      expect(dbUser.displayName).toBe('Anna Banana');
      expect(dbUser.bio).toBe('Passionate digital art supporter');
    });

    it('should strip non-whitelisted fields (email, roles, isDeleted) and leave them untouched', async () => {
      const res = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          displayName: 'Anna Clean',
          email: 'hacked_email@example.com',
          roles: ['admin', 'creator'],
          isDeleted: true,
          failedLoginAttempts: 50,
        });

      expect(res.status).toBe(200);

      const dbUser = await User.findById(fanUser._id);
      expect(dbUser.displayName).toBe('Anna Clean');
      expect(dbUser.email).toBe('anna@example.com'); // Untouched
      expect(dbUser.roles).toEqual(['fan']); // Untouched
      expect(dbUser.isDeleted).toBe(false); // Untouched
      expect(dbUser.failedLoginAttempts).toBe(0); // Untouched
    });
  });

  describe('PATCH /api/v1/users/me/avatar', () => {
    it('should upload avatar image and update user avatarUrl with 200 OK', async () => {
      // Mock 1x1 transparent PNG buffer
      const pngBuffer = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        'base64'
      );

      const res = await request(app)
        .patch('/api/v1/users/me/avatar')
        .set('Authorization', `Bearer ${fanToken}`)
        .attach('avatar', pngBuffer, 'avatar.png');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.avatarUrl).toMatch(/^\/uploads\/avatars\//);

      // Verify DB record
      const dbUser = await User.findById(fanUser._id);
      expect(dbUser.avatarUrl).toBe(res.body.data.avatarUrl);
    });

    it('should reject non-image file uploads with 400 Bad Request', async () => {
      const textBuffer = Buffer.from('console.log("malicious code");');

      const res = await request(app)
        .patch('/api/v1/users/me/avatar')
        .set('Authorization', `Bearer ${fanToken}`)
        .attach('avatar', textBuffer, 'malicious.js');

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Unsupported file type/);
    });

    it('should reject request without avatar file with 400 Bad Request', async () => {
      const res = await request(app)
        .patch('/api/v1/users/me/avatar')
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Avatar file is required/);
    });
  });

  describe('DELETE /api/v1/users/me', () => {
    it('should soft-delete user account and revoke all sessions', async () => {
      const res = await request(app)
        .delete('/api/v1/users/me')
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(200);
      expect(res.body.message).toMatch(/Account deactivated successfully/);

      // Verify soft-deleted in DB
      const dbUser = await User.findById(fanUser._id);
      expect(dbUser.isDeleted).toBe(true);
      expect(dbUser.deletedAt).toBeInstanceOf(Date);

      // Subsequent access with old token must be rejected (401)
      const accessAttempt = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${fanToken}`);
      expect(accessAttempt.status).toBe(401);

      // Subsequent login attempt must fail (401)
      const loginAttempt = await request(app).post('/api/v1/auth/login').send({
        email: 'anna@example.com',
        password: 'Password123!@#',
      });
      expect(loginAttempt.status).toBe(401);
    });
  });

  describe('GET /api/v1/users/:id/public', () => {
    it('should return public profile without leaking private information (email, password)', async () => {
      const res = await request(app).get(`/api/v1/users/${fanUser._id}/public`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const { user } = res.body.data;
      expect(user.username).toBe('fan_anna');
      expect(user.displayName).toBe('Anna Fan');
      expect(user.roles).toEqual(['fan']);
      expect(user.createdAt).toBeDefined();

      // Ensure no private leakage
      expect(user.email).toBeUndefined();
      expect(user.password).toBeUndefined();
      expect(user.failedLoginAttempts).toBeUndefined();
    });

    it('should return 404 for soft-deleted user', async () => {
      await User.findByIdAndUpdate(fanUser._id, { isDeleted: true, deletedAt: new Date() });

      const res = await request(app).get(`/api/v1/users/${fanUser._id}/public`);
      expect(res.status).toBe(404);
    });

    it('should return 400 for invalid ObjectId parameter', async () => {
      const res = await request(app).get('/api/v1/users/not-a-valid-id/public');
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/Invalid user ID/);
    });
  });

  // ============================================================================
  // CREATOR ENDPOINTS
  // ============================================================================
  describe('POST /api/v1/creators/become', () => {
    const creatorPayload = {
      pageName: 'anna-tech',
      displayName: 'Anna Tech Reviews',
      bio: 'In-depth reviews on tech gadgets and coding tools',
      category: 'technology',
      socialLinks: {
        youtube: 'https://youtube.com/@annatech',
        twitter: 'https://twitter.com/annatech',
      },
      payoutSettings: {
        currency: 'USD',
      },
    };

    it('should allow any authenticated user to apply and grant creator role on the server', async () => {
      const res = await request(app)
        .post('/api/v1/creators/become')
        .set('Authorization', `Bearer ${fanToken}`)
        .send(creatorPayload);

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.profile.pageName).toBe('anna-tech');
      expect(res.body.data.profile.category).toBe('technology');

      // CRITICAL: Verify server granted 'creator' role
      expect(res.body.data.user.roles).toContain('creator');
      expect(res.body.data.user.roles).toContain('fan');

      // Verify in DB directly
      const updatedUserInDb = await User.findById(fanUser._id);
      expect(updatedUserInDb.roles).toContain('creator');
    });

    it('should reject application if handle / pageName is already taken (409 Conflict)', async () => {
      // 'marco-art' is already taken by creatorProfile
      const res = await request(app)
        .post('/api/v1/creators/become')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          ...creatorPayload,
          pageName: 'marco-art', // Duplicate pageName
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already taken/);
    });

    it('should reject application if user already has an active creator profile (409 Conflict)', async () => {
      // creatorUser already has a profile
      const res = await request(app)
        .post('/api/v1/creators/become')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send(creatorPayload);

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already have an active creator profile/);
    });

    it('should reject invalid category with 400 Bad Request', async () => {
      const res = await request(app)
        .post('/api/v1/creators/become')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          ...creatorPayload,
          category: 'invalid_category_xyz',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toBe('Validation failed');
    });
  });

  describe('GET /api/v1/creators (Listing, Search & Pagination)', () => {
    beforeEach(async () => {
      // Seed additional creators
      const user2 = await User.create({
        username: 'dev_sarah',
        email: 'sarah_dev@example.com',
        password: 'Password123!@#',
        displayName: 'Sarah Code',
        roles: ['fan', 'creator'],
      });
      await CreatorProfile.create({
        user: user2._id,
        pageName: 'sarah-code',
        displayName: 'Sarah Web Dev Tutorials',
        category: 'education',
        subscriberCount: 100,
        postCount: 50,
      });

      const user3 = await User.create({
        username: 'gamer_alex',
        email: 'alex_gamer@example.com',
        password: 'Password123!@#',
        displayName: 'Alex Gaming',
        roles: ['fan', 'creator'],
      });
      await CreatorProfile.create({
        user: user3._id,
        pageName: 'alex-gaming',
        displayName: 'Alex Pro Gaming',
        category: 'gaming',
        subscriberCount: 50,
        postCount: 20,
      });
    });

    it('should return paginated list of creators sorted by popularity', async () => {
      const res = await request(app).get('/api/v1/creators?page=1&limit=2');

      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBe(2);
      expect(res.body.data.pagination).toEqual({
        total: 3,
        page: 1,
        limit: 2,
        totalPages: 2,
        hasNextPage: true,
        hasPrevPage: false,
      });
      // Sarah has highest subscriberCount (100), should be first
      expect(res.body.data.items[0].pageName).toBe('sarah-code');
    });

    it('should filter creators by category', async () => {
      const res = await request(app).get('/api/v1/creators?category=gaming');

      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBe(1);
      expect(res.body.data.items[0].pageName).toBe('alex-gaming');
    });

    it('should search creators by query text across displayName and pageName', async () => {
      const res = await request(app).get('/api/v1/creators?search=tutorials');

      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBe(1);
      expect(res.body.data.items[0].pageName).toBe('sarah-code');
    });
  });

  describe('GET /api/v1/creators/:id', () => {
    it('should find creator profile by MongoDB ID', async () => {
      const res = await request(app).get(`/api/v1/creators/${creatorProfile._id}`);

      expect(res.status).toBe(200);
      expect(res.body.data.profile.pageName).toBe('marco-art');
      expect(res.body.data.profile.displayName).toBe('Marco Art Studio');
      expect(res.body.data.profile.user).toBeDefined();
    });

    it('should find creator profile by slug / handle (pageName)', async () => {
      const res = await request(app).get('/api/v1/creators/marco-art');

      expect(res.status).toBe(200);
      expect(res.body.data.profile.displayName).toBe('Marco Art Studio');
      expect(res.body.data.profile.category).toBe('art');
    });

    it('should return 404 for non-existent handle or ID', async () => {
      const res = await request(app).get('/api/v1/creators/non-existent-handle');
      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /api/v1/creators/me', () => {
    it('should allow creator to update their profile with whitelisted fields', async () => {
      const res = await request(app)
        .patch('/api/v1/creators/me')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
          displayName: 'Marco Art Studio Updated',
          bio: 'New bio description for patrons',
          category: 'other',
          socialLinks: { twitter: 'https://twitter.com/marco' },
        });

      expect(res.status).toBe(200);
      expect(res.body.data.profile.displayName).toBe('Marco Art Studio Updated');
      expect(res.body.data.profile.bio).toBe('New bio description for patrons');
      expect(res.body.data.profile.category).toBe('other');
    });

    it('should prevent non-creator (fan) from accessing creator patch endpoint (403 Forbidden)', async () => {
      const res = await request(app)
        .patch('/api/v1/creators/me')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          displayName: 'Hacked Creator',
        });

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Forbidden/);
    });

    it('should defeat mass-assignment attempts (subscriberCount, postCount, isApproved)', async () => {
      const res = await request(app)
        .patch('/api/v1/creators/me')
        .set('Authorization', `Bearer ${creatorToken}`)
        .send({
          displayName: 'Legitimate Name',
          subscriberCount: 999999, // Malicious attempt to inflate subscriber metric
          postCount: 5000,
          isApproved: false,
          user: new mongoose.Types.ObjectId(), // Attempt to reassign ownership
        });

      expect(res.status).toBe(200);

      const dbProfile = await CreatorProfile.findById(creatorProfile._id);
      expect(dbProfile.displayName).toBe('Legitimate Name');
      expect(dbProfile.subscriberCount).toBe(25); // Preserved
      expect(dbProfile.postCount).toBe(10); // Preserved
      expect(dbProfile.user.toString()).toBe(creatorUser._id.toString()); // Preserved
    });
  });

  describe('GET /api/v1/creators/:id/stats-public', () => {
    beforeEach(async () => {
      // Seed two tiers for creatorProfile
      await Tier.create({
        creator: creatorUser._id,
        creatorProfile: creatorProfile._id,
        title: 'Bronze Supporter',
        description: 'Thank you tier',
        priceAmount: 500,
        currency: 'USD',
        isActive: true,
      });

      await Tier.create({
        creator: creatorUser._id,
        creatorProfile: creatorProfile._id,
        title: 'Gold VIP',
        description: 'VIP access',
        priceAmount: 2500,
        currency: 'USD',
        isActive: true,
      });
    });

    it('should return public statistics for a creator by handle or ID', async () => {
      const res = await request(app).get('/api/v1/creators/marco-art/stats-public');

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      const { stats } = res.body.data;
      expect(stats.pageName).toBe('marco-art');
      expect(stats.subscriberCount).toBe(25);
      expect(stats.postCount).toBe(10);
      expect(stats.activeTiersCount).toBe(2);
      expect(stats.joinedAt).toBeDefined();
    });
  });
});
