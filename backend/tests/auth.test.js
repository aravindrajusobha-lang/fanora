const request = require('supertest');
const mongoose = require('mongoose');
const os = require('os');
const jwt = require('jsonwebtoken');

const app = require('../src/app');
const { User, RefreshToken, Post } = require('../src/models');
const { authenticate, authorize, requireOwnership } = require('../src/middleware/auth');
const env = require('../src/config/env');

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fanora_test_auth';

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
});

describe('Authentication & Authorization Suite (Phase 2)', () => {
  const validUserData = {
    username: 'fan_sarah',
    email: 'sarah@example.com',
    password: 'Password123!@#',
    displayName: 'Sarah Connor',
  };

  describe('POST /api/v1/auth/register', () => {
    it('should register a new user with default fan role and hashed password', async () => {
      const response = await request(app)
        .post('/api/v1/auth/register')
        .send(validUserData);

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('user');
      expect(response.body.data).toHaveProperty('accessToken');
      expect(response.body.data).toHaveProperty('refreshToken');

      const { user } = response.body.data;
      expect(user.username).toBe(validUserData.username);
      expect(user.email).toBe(validUserData.email);
      expect(user.roles).toEqual(['fan']);
      expect(user.password).toBeUndefined(); // Stripped from JSON

      // Check cookie was set
      const cookies = response.headers['set-cookie'];
      expect(cookies).toBeDefined();
      expect(cookies.some((c) => c.includes('refreshToken='))).toBe(true);
    });

    it('should prevent role escalation: client-supplied roles MUST be ignored', async () => {
      const response = await request(app)
        .post('/api/v1/auth/register')
        .send({
          ...validUserData,
          username: 'hacker_dave',
          email: 'dave@example.com',
          roles: ['admin', 'creator'], // Malicious attempt to self-assign admin role
        });

      expect(response.status).toBe(201);
      expect(response.body.data.user.roles).toEqual(['fan']); // Strictly forced to fan

      // Verify in DB directly
      const userInDb = await User.findOne({ email: 'dave@example.com' });
      expect(userInDb.roles).toEqual(['fan']);
    });

    it('should reject registration with weak password', async () => {
      const response = await request(app)
        .post('/api/v1/auth/register')
        .send({
          ...validUserData,
          password: 'weak', // Less than 8 chars, missing special/numbers
        });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Validation failed');
    });

    it('should reject duplicate email or username with 409 Conflict', async () => {
      await request(app).post('/api/v1/auth/register').send(validUserData);

      // Duplicate email
      const dupEmail = await request(app)
        .post('/api/v1/auth/register')
        .send({ ...validUserData, username: 'another_user' });
      expect(dupEmail.status).toBe(409);

      // Duplicate username
      const dupUser = await request(app)
        .post('/api/v1/auth/register')
        .send({ ...validUserData, email: 'another@example.com' });
      expect(dupUser.status).toBe(409);
    });
  });

  describe('POST /api/v1/auth/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/v1/auth/register').send(validUserData);
    });

    it('should log in successfully with valid credentials and return tokens', async () => {
      const response = await request(app).post('/api/v1/auth/login').send({
        email: validUserData.email,
        password: validUserData.password,
      });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('accessToken');
      expect(response.body.data).toHaveProperty('refreshToken');
      expect(response.body.data.user.email).toBe(validUserData.email);
    });

    it('should reject wrong password with generic error message (no enumeration)', async () => {
      const response = await request(app).post('/api/v1/auth/login').send({
        email: validUserData.email,
        password: 'WrongPassword123!',
      });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid email or password');
    });

    it('should reject non-existent email with identical generic error message', async () => {
      const response = await request(app).post('/api/v1/auth/login').send({
        email: 'does_not_exist@example.com',
        password: 'Password123!@#',
      });

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe('Invalid email or password');
    });

    it('should lock out account after repeated failed login attempts', async () => {
      // 5 failed attempts
      for (let i = 0; i < 5; i++) {
        await request(app).post('/api/v1/auth/login').send({
          email: validUserData.email,
          password: 'WrongPassword!',
        });
      }

      // 6th attempt should return 423 Account Locked
      const lockResponse = await request(app).post('/api/v1/auth/login').send({
        email: validUserData.email,
        password: validUserData.password, // Even correct password fails while locked
      });

      expect(lockResponse.status).toBe(423);
      expect(lockResponse.body.message).toMatch(/Account is temporarily locked/);
    });
  });

  describe('GET /api/v1/auth/me (Protected Route & Token Verification)', () => {
    let accessToken;

    beforeEach(async () => {
      const regRes = await request(app).post('/api/v1/auth/register').send(validUserData);
      accessToken = regRes.body.data.accessToken;
    });

    it('should access /auth/me with valid Bearer token', async () => {
      const response = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.user.email).toBe(validUserData.email);
    });

    it('should reject request without token with 401', async () => {
      const response = await request(app).get('/api/v1/auth/me');

      expect(response.status).toBe(401);
      expect(response.body.success).toBe(false);
    });

    it('should reject tampered token with 401', async () => {
      const tamperedToken = `${accessToken}tampered`;
      const response = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${tamperedToken}`);

      expect(response.status).toBe(401);
      expect(response.body.message).toMatch(/Invalid or corrupted access token/);
    });

    it('should reject expired token with 401', async () => {
      // Create token expired in the past (-10 seconds)
      const expiredToken = jwt.sign(
        { id: new mongoose.Types.ObjectId(), roles: ['fan'] },
        env.JWT_ACCESS_SECRET,
        { expiresIn: '-10s' }
      );

      const response = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);

      expect(response.status).toBe(401);
      expect(response.body.message).toMatch(/Access token has expired/);
    });
  });

  describe('POST /api/v1/auth/refresh & Token Rotation with Reuse Detection', () => {
    let initialRefreshToken;

    beforeEach(async () => {
      const regRes = await request(app).post('/api/v1/auth/register').send(validUserData);
      initialRefreshToken = regRes.body.data.refreshToken;
    });

    it('should rotate refresh token and issue a new access token', async () => {
      const response = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: initialRefreshToken });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('accessToken');
      expect(response.body.data).toHaveProperty('refreshToken');

      // The new refresh token must differ from the old one
      const rotatedRefreshToken = response.body.data.refreshToken;
      expect(rotatedRefreshToken).not.toBe(initialRefreshToken);

      // Verify old token is marked revoked in database
      const oldTokenRecord = await RefreshToken.findOne({
        replacedByTokenHash: { $ne: null },
      });
      expect(oldTokenRecord).toBeDefined();
      expect(oldTokenRecord.revokedAt).not.toBeNull();
    });

    it('should DETECT REUSE of revoked token and revoke entire token family with 403', async () => {
      // 1. First legitimate refresh
      const firstRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: initialRefreshToken });
      expect(firstRefresh.status).toBe(200);
      const activeRefreshToken = firstRefresh.body.data.refreshToken;

      // 2. Adversary attempts to REUSE initialRefreshToken
      const attackResponse = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: initialRefreshToken });

      expect(attackResponse.status).toBe(403);
      expect(attackResponse.body.message).toMatch(/Refresh token reuse detected/);

      // 3. Verify that the whole token family was revoked: even activeRefreshToken should now be revoked!
      const subsequentRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: activeRefreshToken });

      expect(subsequentRefresh.status).toBe(403);
    });
  });

  describe('POST /api/v1/auth/logout & /logout-all', () => {
    let accessToken;
    let refreshToken;

    beforeEach(async () => {
      const res = await request(app).post('/api/v1/auth/register').send(validUserData);
      accessToken = res.body.data.accessToken;
      refreshToken = res.body.data.refreshToken;
    });

    it('should revoke current refresh token on logout', async () => {
      const response = await request(app)
        .post('/api/v1/auth/logout')
        .send({ refreshToken });

      expect(response.status).toBe(200);

      // Using this refresh token now should fail
      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken });
      expect(refreshRes.status).toBe(403); // Revoked reuse detection
    });

    it('should revoke ALL active sessions on logout-all', async () => {
      // Generate a second login session
      const login2 = await request(app).post('/api/v1/auth/login').send({
        email: validUserData.email,
        password: validUserData.password,
      });
      const refreshToken2 = login2.body.data.refreshToken;

      // Logout-all
      const logoutAllRes = await request(app)
        .post('/api/v1/auth/logout-all')
        .set('Authorization', `Bearer ${accessToken}`);

      expect(logoutAllRes.status).toBe(200);

      // Both refresh tokens should now be rejected
      const tryRefresh1 = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken });
      expect(tryRefresh1.status).toBe(403);

      const tryRefresh2 = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: refreshToken2 });
      expect(tryRefresh2.status).toBe(403);
    });
  });

  describe('POST /api/v1/auth/change-password', () => {
    let accessToken;
    let refreshToken;

    beforeEach(async () => {
      const res = await request(app).post('/api/v1/auth/register').send(validUserData);
      accessToken = res.body.data.accessToken;
      refreshToken = res.body.data.refreshToken;
    });

    it('should reject change-password if current password is wrong', async () => {
      const response = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: 'IncorrectPassword1!',
          newPassword: 'BrandNewPassword123!@#',
        });

      expect(response.status).toBe(401);
      expect(response.body.message).toMatch(/Current password is incorrect/);
    });

    it('should change password, revoke other sessions, and allow login with new password', async () => {
      const newPassword = 'BrandNewPassword123!@#';

      const changeRes = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: validUserData.password,
          newPassword,
        });

      expect(changeRes.status).toBe(200);

      // Old refresh token is revoked
      const refreshAttempt = await request(app)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken });
      expect(refreshAttempt.status).toBe(403);

      // Old password fails to log in
      const oldLogin = await request(app).post('/api/v1/auth/login').send({
        email: validUserData.email,
        password: validUserData.password,
      });
      expect(oldLogin.status).toBe(401);

      // New password succeeds
      const newLogin = await request(app).post('/api/v1/auth/login').send({
        email: validUserData.email,
        password: newPassword,
      });
      expect(newLogin.status).toBe(200);
      expect(newLogin.body.data).toHaveProperty('accessToken');
    });
  });

  describe('RBAC & Resource Ownership Middleware Verification', () => {
    let fanToken;
    let creatorToken;
    let adminToken;
    let fanUser;
    let creatorUser;
    let adminUser;

    beforeEach(async () => {
      // 1. Create fan user
      const fRes = await request(app).post('/api/v1/auth/register').send(validUserData);
      fanToken = fRes.body.data.accessToken;
      fanUser = fRes.body.data.user;

      // 2. Create creator user directly in DB
      creatorUser = await User.create({
        username: 'creator_bob',
        email: 'creator@example.com',
        password: 'Password123!@#',
        displayName: 'Bob Creator',
        roles: ['fan', 'creator'],
      });
      const cRes = await request(app).post('/api/v1/auth/login').send({
        email: 'creator@example.com',
        password: 'Password123!@#',
      });
      creatorToken = cRes.body.data.accessToken;

      // 3. Create admin user directly in DB
      adminUser = await User.create({
        username: 'admin_eve',
        email: 'admin@example.com',
        password: 'Password123!@#',
        displayName: 'Eve Admin',
        roles: ['fan', 'admin'],
      });
      const aRes = await request(app).post('/api/v1/auth/login').send({
        email: 'admin@example.com',
        password: 'Password123!@#',
      });
      adminToken = aRes.body.data.accessToken;
    });

    it('authorize middleware: should permit matching role and reject non-matching role with 403', async () => {
      const express = require('express');
      const errorHandler = require('../src/middleware/errorHandler');

      const testApp = express();
      testApp.use(express.json());
      testApp.get(
        '/creator-only',
        authenticate,
        authorize('creator'),
        (req, res) => res.json({ success: true, message: 'Welcome Creator' })
      );
      testApp.use(errorHandler);

      // Fan accessing creator-only -> 403 Forbidden
      const fanAttempt = await request(testApp)
        .get('/creator-only')
        .set('Authorization', `Bearer ${fanToken}`);

      expect(fanAttempt.status).toBe(403);
      expect(fanAttempt.body.message).toMatch(/Forbidden/);

      // Creator accessing creator-only -> 200 OK
      const creatorAttempt = await request(testApp)
        .get('/creator-only')
        .set('Authorization', `Bearer ${creatorToken}`);

      expect(creatorAttempt.status).toBe(200);
      expect(creatorAttempt.body.message).toBe('Welcome Creator');
    });

    it('requireOwnership middleware: should allow owner and admin, reject foreign user with 403', async () => {
      // Create a test post owned by creatorUser
      const post = await Post.create({
        creator: creatorUser._id,
        creatorProfile: new mongoose.Types.ObjectId(),
        title: 'Ownership Test Post',
        content: 'Post content',
        visibility: 'public',
      });

      const express = require('express');
      const errorHandler = require('../src/middleware/errorHandler');

      const testApp = express();
      testApp.use(express.json());
      testApp.delete(
        '/posts/:id',
        authenticate,
        requireOwnership(Post, 'id', 'creator'),
        (req, res) => res.json({ success: true, message: 'Resource Deleted' })
      );
      testApp.use(errorHandler);

      // Fan attempting to delete creator's post -> 403 Forbidden
      const fanAttempt = await request(testApp)
        .delete(`/posts/${post._id}`)
        .set('Authorization', `Bearer ${fanToken}`);

      expect(fanAttempt.status).toBe(403);
      expect(fanAttempt.body.message).toMatch(/Forbidden/);

      // Owner (creator) deleting their own post -> 200 OK
      const ownerAttempt = await request(testApp)
        .delete(`/posts/${post._id}`)
        .set('Authorization', `Bearer ${creatorToken}`);

      expect(ownerAttempt.status).toBe(200);
      expect(ownerAttempt.body.message).toBe('Resource Deleted');

      // Admin deleting creator's post -> 200 OK (admin bypasses ownership)
      const adminAttempt = await request(testApp)
        .delete(`/posts/${post._id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(adminAttempt.status).toBe(200);
      expect(adminAttempt.body.message).toBe('Resource Deleted');
    });
  });
});
