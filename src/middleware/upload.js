const multer = require('multer');
const AppError = require('../utils/AppError');

// Memory storage keeps file buffer in RAM for storage abstraction processing
const storage = multer.memoryStorage();

// Supported image MIME types
const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

// Max file size: 5MB
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;

/**
 * File filter validating image MIME types
 */
const imageFileFilter = (req, file, cb) => {
  if (ALLOWED_IMAGE_MIME_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new AppError(
        `Unsupported file type '${file.mimetype}'. Allowed formats: JPEG, PNG, WEBP, GIF`,
        400
      ),
      false
    );
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
  },
  fileFilter: imageFileFilter,
});

/**
 * Wrapper middleware to intercept and format Multer errors into standard AppErrors
 * @param {string} fieldName - Form data field name
 */
const uploadSingle = (fieldName) => {
  const uploadMiddleware = upload.single(fieldName);

  return (req, res, next) => {
    uploadMiddleware(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(new AppError('File size exceeds the 5MB limit', 400));
        }
        return next(new AppError(`Upload error: ${err.message}`, 400));
      }
      if (err) {
        return next(err);
      }
      next();
    });
  };
};

module.exports = {
  upload,
  uploadSingle,
};
