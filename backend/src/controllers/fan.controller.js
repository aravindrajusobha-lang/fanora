// src/controllers/fan.controller.js
const { successResponse } = require('../utils/response');

// Dummy collaboration list – replace with DB calls later
const collaborations = [
  { id: 'collab1', title: 'Nature Photo Walk', description: 'Join photographers for a sunrise shoot.' },
  { id: 'collab2', title: 'Portrait Workshop', description: 'Learn portrait lighting with a pro.' },
];

exports.getCollaborations = async (req, res) => {
  return res.json(successResponse('Fan collaborations retrieved', { collaborations }));
};
