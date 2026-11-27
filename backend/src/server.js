const http = require('http');
const env = require('./config/env');
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const { initSocketServer } = require('./sockets');

let server;

/**
 * Start the HTTP server after initializing database
 */
const startServer = async () => {
  try {
    // 1. Establish database connection
    await connectDB();

    // 2. Initialize HTTP server and real-time Socket.IO
    server = http.createServer(app);
    initSocketServer(server);

    // 3. Listen on configured port
    server.listen(env.PORT, () => {
      console.log(`\n==================================================`);
      console.log(`🚀 Fanora Backend Server running in [${env.NODE_ENV}] mode`);
      console.log(`📡 Listening on http://localhost:${env.PORT}`);
      console.log(`🩺 Health check: http://localhost:${env.PORT}/api/v1/health`);
      console.log(`==================================================\n`);
    });
  } catch (error) {
    console.error('Failed to initialize server:', error);
    process.exit(1);
  }
};

/**
 * Handle graceful termination
 * @param {string} signal - Signal received
 */
const gracefulShutdown = async (signal) => {
  console.log(`\n[Process] ${signal} signal received. Initiating graceful shutdown...`);

  if (server) {
    server.close(async () => {
      console.log('[Server] HTTP server stopped accepting connections.');
      try {
        await disconnectDB();
        console.log('[Process] Cleanup complete. Exiting gracefully.');
        process.exit(0);
      } catch (err) {
        console.error('[Process] Error during database shutdown:', err);
        process.exit(1);
      }
    });

    // Force exit if shutdown takes too long
    setTimeout(() => {
      console.error('[Process] Forcing shutdown after timeout.');
      process.exit(1);
    }, 10000).unref();
  } else {
    process.exit(0);
  }
};

// Process-level exception handling
process.on('uncaughtException', (err) => {
  console.error('[Process] UNCAUGHT EXCEPTION! Shutting down...', err);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  console.error('[Process] UNHANDLED REJECTION! Shutting down...', reason);
  gracefulShutdown('unhandledRejection');
});

// Termination signals
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

startServer();

module.exports = server;
