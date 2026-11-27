// src/routes/fan.routes.js
const express = require('express');
const router = express.Router();
const { getCollaborations } = require('../controllers/fan.controller');

// GET /api/v1/fan/collaborations - list fan collaboration opportunities
router.get('/collaborations', getCollaborations);

module.exports = router;