const express = require('express');
const userController = require('../controllers/user.controller');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { uploadSingle } = require('../middleware/upload');
const { updateUserSchema } = require('../validators/user.validator');

const router = express.Router();

// Current authenticated user actions
router.get('/me', authenticate, userController.getMyProfile);
router.patch('/me', authenticate, validate(updateUserSchema), userController.updateMyProfile);
router.patch('/me/avatar', authenticate, uploadSingle('avatar'), userController.updateAvatar);
router.delete('/me', authenticate, userController.deleteMyAccount);

// Public user profile
router.get('/:id/public', userController.getPublicProfile);

module.exports = router;
