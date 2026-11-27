// src/controllers/role.controller.js
const { successResponse } = require('../utils/response');

// Fixed list of possible roles in the system
const availableRoles = [
  'learner',      // can take courses / learn photography
  'creator',      // generic creator role
  'photographer', // specialized creator for photos
  'buyer',        // can purchase photos / prints
  'fan',          // follows creators, receives updates
];

exports.getAvailableRoles = async (req, res) => {
  return res.json(successResponse('Available roles retrieved', { roles: availableRoles }));
};
