const env = require('../config/env');
const AppError = require('../utils/AppError');

/**
 * Centralized Error Handling Middleware
 * Converts any operational error or unhandled exception into a standard JSON envelope:
 * {
 *   success: false,
 *   message: string,
 *   data: null,
 *   errors: array | object | null
 * }
 */
const errorHandler = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let errors = err.errors || null;

  // Handle JSON Syntax Error from body-parser
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Malformed JSON in request body';
    errors = [{ message: err.message }];
  }

  // Handle Zod Validation Errors
  if (err.name === 'ZodError' || Array.isArray(err.issues)) {
    statusCode = 400;
    message = 'Validation failed';
    errors = (err.issues || []).map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
  }

  // Handle Mongoose Validation Error
  if (err.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    message = 'Database validation failed';
    errors = Object.keys(err.errors).map((key) => ({
      field: key,
      message: err.errors[key].message,
    }));
  }

  // Handle Mongoose CastError (e.g. invalid ObjectId)
  if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid value for parameter '${err.path}': ${err.value}`;
    errors = [{ field: err.path, message: `Resource with identifier '${err.value}' is invalid` }];
  }

  // Handle Mongoose Duplicate Key Error (E11000)
  if (err.code === 11000) {
    statusCode = 409;
    const duplicatedKeys = Object.keys(err.keyValue || {});
    const field = duplicatedKeys[0] || 'field';
    const value = err.keyValue ? err.keyValue[field] : '';
    message = `Duplicate value '${value}' for field '${field}'. Please provide a unique value.`;
    errors = [{ field, message: `Value '${value}' already exists` }];
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid authentication token. Please log in again.';
    errors = null;
  }

  if (err.name === 'TokenExpiredError') {
    statusCode = 401;
    message = 'Authentication token has expired. Please log in again.';
    errors = null;
  }

  // Log error stack for 500s or in development
  if (statusCode >= 500 && env.NODE_ENV !== 'test') {
    console.error('[Error:Internal]', err);
  } else if (env.NODE_ENV === 'development') {
    console.warn(`[Error:${statusCode}]`, err.message);
  }

  // Do not leak internal server details in production if error is non-operational
  if (statusCode >= 500 && env.NODE_ENV === 'production' && !err.isOperational) {
    message = 'An unexpected error occurred. Please try again later.';
    errors = null;
  }

  return res.status(statusCode).json({
    success: false,
    message,
    data: null,
    errors,
  });
};

module.exports = errorHandler;
