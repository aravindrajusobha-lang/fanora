const { sendResponse } = require('../utils/response');
const { getConnectionState } = require('../config/db');
const env = require('../config/env');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @desc    Get API service health and runtime diagnostic metadata
 * @route   GET /api/v1/health
 * @access  Public
 */
const getHealth = asyncHandler(async (req, res) => {
  const healthData = {
    status: 'UP',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
    database: getConnectionState(),
    version: '1.0.0',
  };

  return sendResponse(res, 200, 'Service is healthy', healthData);
});

module.exports = {
  getHealth,
};
