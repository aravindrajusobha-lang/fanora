// src/routes/roles.routes.js
const express = require('express');
const router = express.Router();

// Dummy data store (in real app, use DB)
let userRoles = {};

// Get user roles
router.get('/:userId', (req, res) => {
  const { userId } = req.params;
  const roles = userRoles[userId] || ['fan']; // default role
  res.json({ success: true, data: { userId, roles } });
});

// Update user roles (replace entire role list)
router.post('/:userId', (req, res) => {
  const { userId } = req.params;
  const { roles } = req.body; // expect array of role strings
  if (!Array.isArray(roles)) {
    return res.status(400).json({ success: false, message: 'roles must be an array', data: null, errors: ['Invalid payload'] });
  }
  userRoles[userId] = roles;
  res.json({ success: true, message: 'Roles updated', data: { userId, roles } });
});

module.exports = router;