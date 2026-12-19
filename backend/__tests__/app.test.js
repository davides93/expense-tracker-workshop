const request = require('supertest');
const app = require('../index');

// Mock the database module
jest.mock('../config/database', () => ({
  query: jest.fn(),
  pool: {
    connect: jest.fn(),
    end: jest.fn()
  }
}));

const db = require('../config/database');

describe('Express App', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Health Check Endpoint', () => {
    it('should return healthy status when database is connected', async () => {
      db.query.mockResolvedValue({
        rows: [{ status: 1 }]
      });

      const response = await request(app)
        .get('/health')
        .expect(200);

      expect(response.body).toHaveProperty('status', 'ok');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('version');
      expect(response.body).toHaveProperty('environment');
      expect(response.body).toHaveProperty('database', 'healthy');
      expect(response.body).toHaveProperty('uptime');
    });

    it('should return error status when database connection fails', async () => {
      db.query.mockRejectedValue(new Error('Database connection failed'));

      const response = await request(app)
        .get('/health')
        .expect(503);

      expect(response.body).toHaveProperty('status', 'error');
      expect(response.body).toHaveProperty('error', 'Database connection failed');
      expect(response.body).toHaveProperty('timestamp');
      expect(response.body).toHaveProperty('uptime');
    });
  });

  describe('Readiness Check Endpoint', () => {
    it('should return ready status when services are ready', async () => {
      db.query.mockResolvedValue({ rows: [{}] });

      const response = await request(app)
        .get('/ready')
        .expect(200);

      expect(response.body).toHaveProperty('status', 'ready');
      expect(response.body).toHaveProperty('timestamp');
    });

    it('should return not ready status when services are not ready', async () => {
      db.query.mockRejectedValue(new Error('Service not ready'));

      const response = await request(app)
        .get('/ready')
        .expect(503);

      expect(response.body).toHaveProperty('status', 'not ready');
      expect(response.body).toHaveProperty('timestamp');
    });
  });

  describe('404 Handler', () => {
    it('should return 404 for non-existent routes', async () => {
      const response = await request(app)
        .get('/non-existent-route')
        .expect(404);

      expect(response.body).toHaveProperty('error', 'Route not found');
    });
  });

  describe('CORS and Middleware', () => {
    it('should handle CORS properly', async () => {
      const response = await request(app)
        .options('/health')
        .set('Origin', 'http://localhost:3000')
        .expect(200);

      expect(response.headers).toHaveProperty('access-control-allow-origin');
    });

    it('should parse JSON bodies', async () => {
      db.query.mockResolvedValue({
        rows: [{ id: 1, amount: 100 }]
      });

      const response = await request(app)
        .post('/api/expenses')
        .send({ amount: 100, expense_date: '2023-12-01' })
        .expect(201);

      expect(response.body).toHaveProperty('id');
    });
  });

  describe('Error Handling Middleware', () => {
    it.each(['production', 'development'])('handles malformed JSON in %s', async nodeEnv => {
      const previous = process.env.NODE_ENV;
      process.env.NODE_ENV = nodeEnv;
      try {
        const { body } = await request(app).post('/api/expenses')
          .set('Content-Type', 'application/json').send('{').expect(400);
        if (nodeEnv === 'production') expect(body.error).toBe('Internal server error');
        else expect(body.error).toMatch(/JSON/);
      } finally {
        process.env.NODE_ENV = previous;
      }
    });

    it('serves JSON for missing APIs', async () => {
      await request(app).get('/api/missing').expect(404, { error: 'Route not found' });
    });
  });

});