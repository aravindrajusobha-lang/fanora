// src/routes/media.routes.js
const express = require('express');
const multer = require('multer');
const asyncHandler = require('../utils/asyncHandler');
const { uploadImage } = require('../services/cloudinary');
const { successResponse } = require('../utils/response');

const router = express.Router();
// Store file in memory so we can send buffer to Cloudinary
const upload = multer({ storage: multer.memoryStorage() });

router.post(
  '/upload',
  upload.single('image'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No file provided',
        data: null,
        errors: ['image field is required'],
      });
    }

    const url = await uploadImage(req.file.buffer);
    return res.json(successResponse('Image uploaded successfully', { url }));
  })
);

module.exports = router;
