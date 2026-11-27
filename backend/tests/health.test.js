const request = require('supertest');
const app = require('../src/app');

describe('API Health & Core Middleware Suite', () => {
  describe('GET /api/v1/health', () => {
    it('should return 200 OK with standardized JSON envelope and health metadata', async () => {
      const response = await request(app).get('/api/v1/health');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/json/);

      // Verify envelope schema: { success, message, data, errors }
      expect(response.body).toHaveProperty('success', true);
      expect(response.body).toHaveProperty('message', 'Service is healthy');
      expect(response.body).toHaveProperty('errors', null);
      expect(response.body).toHaveProperty('data');

      // Verify health payload data
      const { data } = response.body;
      expect(data).toHaveProperty('status', 'UP');
      expect(typeof data.uptime).toBe('number');
      expect(typeof data.timestamp).toBe('string');
      expect(data.environment).toBe('test');
      expect(data).toHaveProperty('database');
      expect(data.version).toBe('1.0.0');
    });

    it('should include Helmet security headers on responses', async () => {
      const response = await request(app).get('/api/v1/health');

      expect(response.headers).toHaveProperty('x-content-type-options', 'nosniff');
      expect(response.headers).toHaveProperty('x-frame-options');
    });
  });

  describe('404 Route Catch-All Handler', () => {
    it('should return 404 with standardized error envelope for nonexistent routes', async () => {
      const response = await request(app).get('/api/v1/non-existent-route-xyz');

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        success: false,
        message: 'Route GET /api/v1/non-existent-route-xyz not found',
        data: null,
        errors: null,
      });
    });
  });

  describe('Centralized Error Handling & Security', () => {
    it('should catch malformed JSON and return 400 formatted in JSON envelope', async () => {
      const response = await request(app)
        .post('/api/v1/health')
        .set('Content-Type', 'application/json')
        .send('{"invalidJson": ');

      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty('success', false);
      expect(response.body.message).toBe('Malformed JSON in request body');
      expect(response.body.data).toBeNull();
      expect(Array.isArray(response.body.errors)).toBe(true);
    });

    it('should reject unauthorized origin with CORS blocked message', async () => {
      const response = await request(app)
        .get('/api/v1/health')
        .set('Origin', 'https://unauthorized-malicious-domain.com');

      expect(response.status).toBe(403);
      expect(response.body).toHaveProperty('success', false);
      expect(response.body.message).toMatch(/CORS blocked/);
    });
  });
});
