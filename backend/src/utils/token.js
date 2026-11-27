const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

/**
 * Hash a plain-text token using SHA-256 for secure database storage
 * @param {string} token - Raw token string
 * @returns {string} Hexadecimal hash digest
 */
const hashToken = (token) => {
  return crypto.createHash('sha256').update(token).digest('hex');
};

/**
 * Generate a cryptographically secure random refresh token string
 * @returns {string} 80-character hex string
 */
const generateRandomToken = () => {
  return crypto.randomBytes(40).toString('hex');
};

/**
 * Sign a short-lived access JWT
 * @param {object} user - User object
 * @returns {string} Signed JWT
 */
const generateAccessToken = (user) => {
  return jwt.sign(
    {
      id: user._id.toString(),
      email: user.email,
      roles: user.roles,
    },
    env.JWT_ACCESS_SECRET,
    {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN,
    }
  );
};

/**
 * Verify a signed access JWT
 * @param {string} token - Access token
 * @returns {object} Decoded payload
 */
const verifyAccessToken = (token) => {
  return jwt.verify(token, env.JWT_ACCESS_SECRET);
};

/**
 * Set a secure httpOnly cookie with the refresh token
 * @param {import('express').Response} res - Express response
 * @param {string} refreshToken - Raw refresh token string
 */
const setRefreshTokenCookie = (res, refreshToken) => {
  const cookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'strict' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days in milliseconds
    path: '/api/v1/auth',
  };

  res.cookie('refreshToken', refreshToken, cookieOptions);
};

/**
 * Clear the refresh token cookie upon logout
 * @param {import('express').Response} res - Express response
 */
const clearRefreshTokenCookie = (res) => {
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'strict' : 'lax',
    path: '/api/v1/auth',
  });
};

module.exports = {
  hashToken,
  generateRandomToken,
  generateAccessToken,
  verifyAccessToken,
  setRefreshTokenCookie,
  clearRefreshTokenCookie,
};
