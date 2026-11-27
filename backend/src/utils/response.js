/**
 * Standardized API Response Helper
 * Enforces the envelope: { success, message, data, errors }
 *
 * @param {import('express').Response} res - Express response object
 * @param {number} statusCode - HTTP status code
 * @param {string} message - Response message
 * @param {any} [data=null] - Data payload
 * @param {any} [errors=null] - Error details (if any)
 */
const sendResponse = (res, statusCode, message, data = null, errors = null) => {
  const success = statusCode >= 200 && statusCode < 300;
  return res.status(statusCode).json({
    success,
    message,
    data,
    errors,
  });
};

const successResponse = (message, data = null) => ({
  success: true,
  message,
  data,
  errors: null,
});

module.exports = {
  sendResponse,
  successResponse,
};
