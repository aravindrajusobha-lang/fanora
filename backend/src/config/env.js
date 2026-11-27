const dotenv = require('dotenv');
const { z } = require('zod');
const path = require('path');

// Both apps load configuration from the project-root .env file.
dotenv.config({ path: path.resolve(__dirname, '../../../.env'), quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required').default('mongodb://127.0.0.1:27017/fanora'),
  CORS_ORIGIN: z.string().default('http://localhost:3000,http://localhost:5173'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000), // 15 mins
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(16).default(10),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters long'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  MAX_FAILED_LOGIN_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOCK_TIME_MINUTES: z.coerce.number().int().positive().default(15),
  PAYMENT_PROVIDER: z.enum(['sandbox', 'stripe']).default('sandbox'),
  WEBHOOK_SECRET: z.string().min(32, 'WEBHOOK_SECRET must be at least 32 characters long'),
  PLATFORM_FEE_PERCENT: z.coerce.number().min(0).max(100).default(5),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  REQUIRE_SUBSCRIPTION_FOR_DM: z.coerce.boolean().default(false),
  SOCKET_RATE_LIMIT_MAX: z.coerce.number().default(60),
  SOCKET_RATE_LIMIT_WINDOW_MS: z.coerce.number().default(60000),
  USE_REDIS_SOCKETS: z.coerce.boolean().default(false),
  REDIS_URL: z.string().optional(),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error('\n❌ Environment Variable Validation Error:');
  const errorDetails = result.error.issues.map(
    (issue) => `  - [${issue.path.join('.')}] ${issue.message}`
  ).join('\n');
  console.error(errorDetails);
  console.error('Please configure the required environment variables in your .env file.\n');
  process.exit(1);
}

const env = result.data;

// Pre-parsed helper for CORS allowlist
const allowedOrigins = env.CORS_ORIGIN.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

module.exports = {
  ...env,
  ALLOWED_ORIGINS: allowedOrigins,
};
