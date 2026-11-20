const mongoose = require('mongoose');
const env = require('./env');

const os = require('os');

const MAX_RETRIES = 5;
const RETRY_INTERVAL_MS = 3000;

let retryCount = 0;
let isConnecting = false;

// Register event listeners on connection once
mongoose.connection.on('connected', () => {
  console.log(`[Database] Mongoose connected successfully to ${mongoose.connection.host}/${mongoose.connection.name}`);
});

mongoose.connection.on('error', (err) => {
  console.error('[Database] Mongoose connection error:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.warn('[Database] Mongoose connection disconnected.');
});

/**
 * Connect to MongoDB with retry logic
 */
const connectDB = async () => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (isConnecting) {
    return;
  }

  isConnecting = true;

  while (retryCount < MAX_RETRIES) {
    try {
      await mongoose.connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
        runtimeAdapters: { os },
      });
      retryCount = 0;
      isConnecting = false;
      return mongoose.connection;
    } catch (err) {
      retryCount += 1;
      console.error(
        `[Database] Connection attempt ${retryCount}/${MAX_RETRIES} failed: ${err.message}`
      );

      if (retryCount >= MAX_RETRIES) {
        isConnecting = false;
        console.error('[Database] Max database connection retries exceeded.');
        if (env.NODE_ENV !== 'test') {
          process.exit(1);
        }
        throw err;
      }

      console.log(`[Database] Retrying connection in ${RETRY_INTERVAL_MS / 1000}s...`);
      await new Promise((resolve) => setTimeout(resolve, RETRY_INTERVAL_MS));
    }
  }
};

/**
 * Gracefully close database connection
 */
const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close(false);
    console.log('[Database] Mongoose connection closed gracefully.');
  }
};

/**
 * Helper to get human-readable connection status
 */
const getConnectionState = () => {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return states[mongoose.connection.readyState] || 'unknown';
};

module.exports = {
  connectDB,
  disconnectDB,
  getConnectionState,
};
