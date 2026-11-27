const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const mongoSanitize = require('express-mongo-sanitize');
const hpp = require('hpp');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const cors = require('cors')

const env = require('./config/env');
const corsMiddleware = require('./middleware/cors');
const { globalLimiter } = require('./middleware/rateLimiter');
const notFoundHandler = require('./middleware/notFoundHandler');
const errorHandler = require('./middleware/errorHandler');
const apiRoutes = require('./routes');

const app = express();

// Trust reverse proxy (e.g., NGINX, Heroku, AWS ELB)
app.set('trust proxy', 1);

// 1. Security Headers
app.use(helmet());

// 2. Cross-Origin Resource Sharing
app.use(cors());

// 3. HTTP Request Logging (disabled during automated test runs)
if (env.NODE_ENV !== 'test') {
  app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// 4. Request Body & Cookie Parsing (capture rawBody for webhook signature verification)
app.use(
  express.json({
    limit: '10mb',
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// 5. Data Sanitization against NoSQL Query Injection
app.use(mongoSanitize());

// 6. Protection against HTTP Parameter Pollution
app.use(hpp());

// 7. Gzip / Deflate Compression
app.use(compression());

// 8. Global API Rate Limiting (bypassed in test environment for test suite velocity)
if (env.NODE_ENV !== 'test') {
  app.use('/api', globalLimiter);
}

// 9. Static Assets (Uploads)
app.use('/uploads', express.static(path.resolve(__dirname, '../uploads')));

// Serve Frontend static files (HTML, CSS, images)
app.use(express.static(path.resolve(__dirname, '../../frontend')));

// 10. Mount API v1 Routes
app.use('/api/v1', apiRoutes);

// 10. 404 Route Catch-All Handler
app.use(notFoundHandler);

// 11. Centralized Error Handling Middleware
app.use(errorHandler);

module.exports = app;
