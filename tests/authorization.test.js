const request = require('supertest');
const mongoose = require('mongoose');
const os = require('os');
const jwt = require('jsonwebtoken');

const app = require('../src/app');
const { User, RefreshToken, Post } = require('../src/models');
const { authenticate, authorize, requireOwnership } = require('../src/middleware/auth');
const errorHandler = require('../src/middleware/errorHandler');
const env = require('../src/config/env');

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fanora_test_authorization';

describe('Phase 3: Dedicated Authorization & Security Test Suite', () => {
  let fanUser, fanToken, fanRefreshToken;
  let creatorUser, creatorToken, creatorRefreshToken;
  let adminUser, adminToken, adminRefreshToken;
  let victimUser, victimToken;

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

    // 1. Seed Fan User
    const fanRes = await request(app).post('/api/v1/auth/register').send({
      username: 'fan_alice',
      email: 'alice@example.com',
      password: 'Password123!@#',
      displayName: 'Alice Fan',
    });
    fanUser = fanRes.body.data.user;
    fanToken = fanRes.body.data.accessToken;
    fanRefreshToken = fanRes.body.data.refreshToken;

    // 2. Seed Creator User (multi-role: ['fan', 'creator'])
    creatorUser = await User.create({
      username: 'creator_bob',
      email: 'bob@example.com',
      password: 'Password123!@#',
      displayName: 'Bob Creator',
      roles: ['fan', 'creator'],
    });
    const creatorLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'bob@example.com',
      password: 'Password123!@#',
    });
    creatorToken = creatorLogin.body.data.accessToken;
    creatorRefreshToken = creatorLogin.body.data.refreshToken;

    // 3. Seed Admin User (multi-role: ['fan', 'admin'])
    adminUser = await User.create({
      username: 'admin_eve',
      email: 'eve@example.com',
      password: 'Password123!@#',
      displayName: 'Eve Admin',
      roles: ['fan', 'admin'],
    });
    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'eve@example.com',
      password: 'Password123!@#',
    });
    adminToken = adminLogin.body.data.accessToken;
    adminRefreshToken = adminLogin.body.data.refreshToken;

    // 4. Seed Victim User
    const victimRes = await request(app).post('/api/v1/auth/register').send({
      username: 'victim_charlie',
      email: 'charlie@example.com',
      password: 'Password123!@#',
      displayName: 'Charlie Victim',
    });
    victimUser = victimRes.body.data.user;
    victimToken = victimRes.body.data.accessToken;
  });

  // ============================================================================
  // 1. ACCESS MATRIX ON EVERY EXISTING ROUTE (Fan vs Creator vs Admin vs Guest)
  // ============================================================================
  describe('1. Access Matrix: Route Permissions by Role', () => {
    describe('GET /api/v1/health (Public)', () => {
      it('should permit unauthenticated guest', async () => {
        const res = await request(app).get('/api/v1/health');
        expect(res.status).toBe(200);
      });
      it('should permit fan', async () => {
        const res = await request(app).get('/api/v1/health').set('Authorization', `Bearer ${fanToken}`);
        expect(res.status).toBe(200);
      });
      it('should permit creator', async () => {
        const res = await request(app).get('/api/v1/health').set('Authorization', `Bearer ${creatorToken}`);
        expect(res.status).toBe(200);
      });
      it('should permit admin', async () => {
        const res = await request(app).get('/api/v1/health').set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
      });
    });

    describe('POST /api/v1/auth/register (Public)', () => {
      const newUser = (prefix) => ({
        username: `${prefix}_user`,
        email: `${prefix}@example.com`,
        password: 'Password123!@#',
        displayName: 'Test User',
      });

      it('should permit unauthenticated guest', async () => {
        const res = await request(app).post('/api/v1/auth/register').send(newUser('guest'));
        expect(res.status).toBe(201);
      });
      it('should permit fan', async () => {
        const res = await request(app)
          .post('/api/v1/auth/register')
          .set('Authorization', `Bearer ${fanToken}`)
          .send(newUser('fan_reg'));
        expect(res.status).toBe(201);
      });
      it('should permit creator', async () => {
        const res = await request(app)
          .post('/api/v1/auth/register')
          .set('Authorization', `Bearer ${creatorToken}`)
          .send(newUser('creator_reg'));
        expect(res.status).toBe(201);
      });
      it('should permit admin', async () => {
        const res = await request(app)
          .post('/api/v1/auth/register')
          .set('Authorization', `Bearer ${adminToken}`)
          .send(newUser('admin_reg'));
        expect(res.status).toBe(201);
      });
    });

    describe('POST /api/v1/auth/login (Public)', () => {
      it('should permit guest with valid credentials', async () => {
        const res = await request(app).post('/api/v1/auth/login').send({
          email: 'alice@example.com',
          password: 'Password123!@#',
        });
        expect(res.status).toBe(200);
      });
      it('should permit creator with valid credentials', async () => {
        const res = await request(app).post('/api/v1/auth/login').send({
          email: 'bob@example.com',
          password: 'Password123!@#',
        });
        expect(res.status).toBe(200);
      });
      it('should permit admin with valid credentials', async () => {
        const res = await request(app).post('/api/v1/auth/login').send({
          email: 'eve@example.com',
          password: 'Password123!@#',
        });
        expect(res.status).toBe(200);
      });
    });

    describe('POST /api/v1/auth/refresh (Requires Refresh Token)', () => {
      it('should reject guest without refresh token with 401', async () => {
        const res = await request(app).post('/api/v1/auth/refresh').send({});
        expect(res.status).toBe(401);
      });
      it('should permit fan with valid refresh token', async () => {
        const res = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: fanRefreshToken });
        expect(res.status).toBe(200);
      });
      it('should permit creator with valid refresh token', async () => {
        const res = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: creatorRefreshToken });
        expect(res.status).toBe(200);
      });
      it('should permit admin with valid refresh token', async () => {
        const res = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: adminRefreshToken });
        expect(res.status).toBe(200);
      });
    });

    describe('POST /api/v1/auth/logout (Public / Idempotent)', () => {
      it('should respond 200 for guest or token holder', async () => {
        const res = await request(app).post('/api/v1/auth/logout').send({ refreshToken: fanRefreshToken });
        expect(res.status).toBe(200);
      });
    });

    describe('GET /api/v1/auth/me (Protected)', () => {
      it('should REJECT guest with 401 Unauthorized', async () => {
        const res = await request(app).get('/api/v1/auth/me');
        expect(res.status).toBe(401);
      });
      it('should permit fan with 200 OK', async () => {
        const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${fanToken}`);
        expect(res.status).toBe(200);
        expect(res.body.data.user.roles).toEqual(['fan']);
      });
      it('should permit creator with 200 OK', async () => {
        const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${creatorToken}`);
        expect(res.status).toBe(200);
        expect(res.body.data.user.roles).toContain('creator');
      });
      it('should permit admin with 200 OK', async () => {
        const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
        expect(res.body.data.user.roles).toContain('admin');
      });
    });

    describe('POST /api/v1/auth/logout-all (Protected)', () => {
      it('should REJECT guest with 401 Unauthorized', async () => {
        const res = await request(app).post('/api/v1/auth/logout-all');
        expect(res.status).toBe(401);
      });
      it('should permit fan with 200 OK', async () => {
        const res = await request(app).post('/api/v1/auth/logout-all').set('Authorization', `Bearer ${fanToken}`);
        expect(res.status).toBe(200);
      });
      it('should permit creator with 200 OK', async () => {
        const res = await request(app).post('/api/v1/auth/logout-all').set('Authorization', `Bearer ${creatorToken}`);
        expect(res.status).toBe(200);
      });
      it('should permit admin with 200 OK', async () => {
        const res = await request(app).post('/api/v1/auth/logout-all').set('Authorization', `Bearer ${adminToken}`);
        expect(res.status).toBe(200);
      });
    });

    describe('POST /api/v1/auth/change-password (Protected)', () => {
      it('should REJECT guest with 401 Unauthorized', async () => {
        const res = await request(app).post('/api/v1/auth/change-password').send({
          currentPassword: 'Password123!@#',
          newPassword: 'NewPassword123!@#',
        });
        expect(res.status).toBe(401);
      });
      it('should permit fan with 200 OK', async () => {
        const res = await request(app)
          .post('/api/v1/auth/change-password')
          .set('Authorization', `Bearer ${fanToken}`)
          .send({
            currentPassword: 'Password123!@#',
            newPassword: 'NewPassword123!@#',
          });
        expect(res.status).toBe(200);
      });
      it('should permit creator with 200 OK', async () => {
        const res = await request(app)
          .post('/api/v1/auth/change-password')
          .set('Authorization', `Bearer ${creatorToken}`)
          .send({
            currentPassword: 'Password123!@#',
            newPassword: 'NewPassword123!@#',
          });
        expect(res.status).toBe(200);
      });
      it('should permit admin with 200 OK', async () => {
        const res = await request(app)
          .post('/api/v1/auth/change-password')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            currentPassword: 'Password123!@#',
            newPassword: 'NewPassword123!@#',
          });
        expect(res.status).toBe(200);
      });
    });
  });

  // ============================================================================
  // 2. TOKEN SECURITY & TAMPERING PREVENTION
  // ============================================================================
  describe('2. Token Security: Missing, Expired, Malformed, and Tampered Tokens', () => {
    it('should reject missing Authorization header on protected route with 401', async () => {
      const res = await request(app).get('/api/v1/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/Authentication required/);
    });

    it('should reject malformed Authorization header (no Bearer prefix) with 401', async () => {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Basic ${fanToken}`);
      expect(res.status).toBe(401);
    });

    it('should reject empty Bearer token with 401', async () => {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer ');
      expect(res.status).toBe(401);
    });

    it('should reject non-JWT gibberish with 401', async () => {
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer not-a-valid-token-string');
      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/Invalid or corrupted access token/);
    });

    it('should reject expired access token with 401', async () => {
      const expiredToken = jwt.sign(
        { id: fanUser._id.toString(), email: fanUser.email, roles: ['fan'] },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '-1s' }
      );

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);

      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/Access token has expired/);
    });

    it('should reject tampered signature with 401', async () => {
      // Modify last character of signature
      const tampered = fanToken.slice(0, -1) + (fanToken.slice(-1) === 'A' ? 'B' : 'A');
      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${tampered}`);

      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/Invalid or corrupted access token/);
    });

    it('should reject token signed with a forged / foreign secret key with 401', async () => {
      const forgedSecret = 'malicious_unauthorized_signing_key_12345';
      const forgedToken = jwt.sign(
        { id: fanUser._id.toString(), email: fanUser.email, roles: ['admin'] },
        forgedSecret,
        { expiresIn: '15m' }
      );

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${forgedToken}`);

      expect(res.status).toBe(401);
    });

    it('should reject valid token if user has been soft-deleted', async () => {
      await User.findByIdAndUpdate(fanUser._id, { isDeleted: true, deletedAt: new Date() });

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/User belonging to this token no longer exists/);
    });

    it('should reject valid token if user account was deactivated', async () => {
      await User.findByIdAndUpdate(fanUser._id, { isActive: false });

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(401);
      expect(res.body.message).toMatch(/inactive/);
    });
  });

  // ============================================================================
  // 3. FORGED ROLES & PRIVILEGE ESCALATION PREVENTION
  // ============================================================================
  describe('3. Privilege Escalation: Forged Roles in Body vs JWT Payload', () => {
    it('should ignore forged roles in registration request body', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        username: 'attacker_bob',
        email: 'attacker@example.com',
        password: 'Password123!@#',
        displayName: 'Attacker Bob',
        roles: ['admin', 'creator'],
      });

      expect(res.status).toBe(201);
      expect(res.body.data.user.roles).toEqual(['fan']);

      // Double-check DB state
      const dbUser = await User.findOne({ email: 'attacker@example.com' });
      expect(dbUser.roles).toEqual(['fan']);
    });

    it('should defeat forged roles in JWT payload by resolving authoritative roles from DB', async () => {
      // Attacker signs a JWT with the real secret, claiming 'admin' role, but user in DB has only 'fan'
      const forgedJwt = jwt.sign(
        {
          id: fanUser._id.toString(),
          email: fanUser.email,
          roles: ['admin', 'creator'], // Forged role claim in payload
        },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '15m' }
      );

      // Dedicated test router requiring admin role
      const express = require('express');
      const testApp = express();
      testApp.use(express.json());
      testApp.get(
        '/admin-restricted',
        authenticate,
        authorize('admin'),
        (req, res) => res.json({ success: true, message: 'Admin Area Accessed' })
      );
      testApp.use(errorHandler);

      // Accessing with forged JWT claim must be rejected because DB has 'fan'
      const res = await request(testApp)
        .get('/admin-restricted')
        .set('Authorization', `Bearer ${forgedJwt}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Forbidden/);
    });

    it('should defeat forged JWT pointing to non-existent user with 401', async () => {
      const nonExistentId = new mongoose.Types.ObjectId();
      const forgedJwt = jwt.sign(
        { id: nonExistentId.toString(), email: 'ghost@example.com', roles: ['admin'] },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '15m' }
      );

      const res = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${forgedJwt}`);

      expect(res.status).toBe(401);
    });
  });

  // ============================================================================
  // 4. MASS-ASSIGNMENT DEFENSE
  // ============================================================================
  describe('4. Mass-Assignment Vulnerability Defense', () => {
    it('should prevent mass-assignment of sensitive fields during registration', async () => {
      const maliciousPayload = {
        username: 'mass_assignee',
        email: 'mass@example.com',
        password: 'Password123!@#',
        displayName: 'Mass Assignee',
        // Attack payload attempting to preset internal/privileged fields
        isEmailVerified: true,
        isDeleted: true,
        deletedAt: new Date(),
        failedLoginAttempts: 99,
        lockUntil: new Date(Date.now() + 1000000),
        roles: ['admin', 'creator'],
        payoutSettings: { stripeAccountId: 'acct_hacked', isPayoutReady: true },
      };

      const res = await request(app).post('/api/v1/auth/register').send(maliciousPayload);

      expect(res.status).toBe(201);
      const createdUser = await User.findOne({ email: 'mass@example.com' });

      // Verify no privileged or internal fields were mass-assigned
      expect(createdUser.roles).toEqual(['fan']);
      expect(createdUser.isEmailVerified).toBe(false);
      expect(createdUser.isDeleted).toBe(false);
      expect(createdUser.deletedAt).toBeNull();
      expect(createdUser.failedLoginAttempts).toBe(0);
      expect(createdUser.lockUntil).toBeNull();
      expect(createdUser.payoutSettings).toBeUndefined();
    });

    it('should ignore injected userId in change-password to prevent targeting another user', async () => {
      // Fan attempts to pass victimUser's ID in the body to reset victim's password
      const res = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${fanToken}`)
        .send({
          userId: victimUser._id.toString(), // Malicious body spoofing
          currentPassword: 'Password123!@#',
          newPassword: 'BrandNewPassword123!@#',
        });

      expect(res.status).toBe(200);

      // Verify Victim's password remains UNCHANGED (Victim can still log in with original password)
      const victimLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'charlie@example.com',
        password: 'Password123!@#',
      });
      expect(victimLogin.status).toBe(200);

      // Verify Fan's password WAS changed
      const fanOldLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'alice@example.com',
        password: 'Password123!@#',
      });
      expect(fanOldLogin.status).toBe(401);

      const fanNewLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'alice@example.com',
        password: 'BrandNewPassword123!@#',
      });
      expect(fanNewLogin.status).toBe(200);
    });
  });

  // ============================================================================
  // 5. CROSS-TENANT OWNERSHIP & ISOLATION
  // ============================================================================
  describe('5. Cross-Tenant Ownership Isolation (User A vs User B)', () => {
    let postOwnedByCreator;

    beforeEach(async () => {
      postOwnedByCreator = await Post.create({
        creator: creatorUser._id,
        creatorProfile: new mongoose.Types.ObjectId(),
        title: 'Creator Exclusive Masterpiece',
        content: 'Top secret content',
        visibility: 'public',
      });
    });

    it('should prevent User A (Fan) from mutating or deleting User B (Creator) resource (403)', async () => {
      const express = require('express');
      const testApp = express();
      testApp.use(express.json());
      testApp.delete(
        '/posts/:id',
        authenticate,
        requireOwnership(Post, 'id', 'creator'),
        (req, res) => res.json({ success: true, message: 'Resource Deleted' })
      );
      testApp.use(errorHandler);

      // Fan tries to delete Creator's post -> 403 Forbidden
      const res = await request(testApp)
        .delete(`/posts/${postOwnedByCreator._id}`)
        .set('Authorization', `Bearer ${fanToken}`);

      expect(res.status).toBe(403);
      expect(res.body.message).toMatch(/Forbidden/);

      // Verify post still exists in DB
      const postStillExists = await Post.findById(postOwnedByCreator._id);
      expect(postStillExists).toBeDefined();
    });

    it('should allow legitimate owner (Creator) to mutate or delete their own resource (200)', async () => {
      const express = require('express');
      const testApp = express();
      testApp.use(express.json());
      testApp.delete(
        '/posts/:id',
        authenticate,
        requireOwnership(Post, 'id', 'creator'),
        (req, res) => res.json({ success: true, message: 'Resource Deleted' })
      );
      testApp.use(errorHandler);

      // Creator deletes their own post -> 200 OK
      const res = await request(testApp)
        .delete(`/posts/${postOwnedByCreator._id}`)
        .set('Authorization', `Bearer ${creatorToken}`);

      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Resource Deleted');
    });

    it('should allow Admin to mutate or delete any user resource via administrative bypass (200)', async () => {
      const express = require('express');
      const testApp = express();
      testApp.use(express.json());
      testApp.delete(
        '/posts/:id',
        authenticate,
        requireOwnership(Post, 'id', 'creator'),
        (req, res) => res.json({ success: true, message: 'Resource Deleted' })
      );
      testApp.use(errorHandler);

      // Admin deletes Creator's post -> 200 OK
      const res = await request(testApp)
        .delete(`/posts/${postOwnedByCreator._id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.message).toBe('Resource Deleted');
    });

    it('should isolate logout-all: User A logout-all MUST NOT revoke User B sessions', async () => {
      // User A (Fan) calls logout-all
      const res = await request(app)
        .post('/api/v1/auth/logout-all')
        .set('Authorization', `Bearer ${fanToken}`);
      expect(res.status).toBe(200);

      // Fan's refresh token should be revoked
      const fanRefreshAttempt = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: fanRefreshToken });
      expect(fanRefreshAttempt.status).toBe(403);

      // Victim User's session MUST REMAIN ACTIVE AND UNTOUCHED
      const victimProfile = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${victimToken}`);
      expect(victimProfile.status).toBe(200);
      expect(victimProfile.body.data.user.email).toBe('charlie@example.com');
    });
  });
});
