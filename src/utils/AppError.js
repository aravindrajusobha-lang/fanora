/**
 * Custom Operational Application Error Class
 */
class AppError extends Error {
  /**
   * @param {string} message - Human-readable error message
   * @param {number} statusCode - HTTP status code (default: 500)
   * @param {any} [errors=null] - Detailed error payload or validation array
   * @param {boolean} [isOperational=true] - Indicates if error is operational or programming bug
   */
  constructor(message, statusCode = 500, errors = null, isOperational = true) {
    super(message);
    this.statusCode = statusCode;
    this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
    this.isOperational = isOperational;
    this.errors = errors;

    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
