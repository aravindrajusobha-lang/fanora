const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const AppError = require('../utils/AppError');

/**
 * Base Abstract Storage Provider
 */
class StorageProvider {
  /**
   * Upload file to storage
   * @param {object} file - Multer file object
   * @param {string} folder - Destination subfolder
   * @returns {Promise<{ url: string, key: string }>}
   */
  async upload(file, folder) {
    throw new Error('upload() must be implemented by storage provider');
  }

  /**
   * Delete file from storage
   * @param {string} key - File storage key
   * @returns {Promise<boolean>}
   */
  async delete(key) {
    throw new Error('delete() must be implemented by storage provider');
  }
}

/**
 * Local Filesystem Storage Provider
 */
class LocalStorageProvider extends StorageProvider {
  constructor(baseUploadDir = path.resolve(__dirname, '../../uploads')) {
    super();
    this.baseUploadDir = baseUploadDir;

    // Ensure base upload directory exists
    if (!fs.existsSync(this.baseUploadDir)) {
      fs.mkdirSync(this.baseUploadDir, { recursive: true });
    }
  }

  async upload(file, folder = 'misc') {
    if (!file || !file.buffer) {
      throw new AppError('No file data provided for upload', 400);
    }

    const folderPath = path.join(this.baseUploadDir, folder);
    if (!fs.existsSync(folderPath)) {
      fs.mkdirSync(folderPath, { recursive: true });
    }

    // Generate unique random filename preserving original extension
    const extension = path.extname(file.originalname).toLowerCase() || '.png';
    const randomName = crypto.randomBytes(16).toString('hex');
    const filename = `${Date.now()}-${randomName}${extension}`;
    const filePath = path.join(folderPath, filename);

    await fs.promises.writeFile(filePath, file.buffer);

    const key = `${folder}/${filename}`;
    const url = `/uploads/${key}`;

    return {
      url,
      key,
      size: file.size,
      mimetype: file.mimetype,
    };
  }

  async delete(key) {
    if (!key) return false;
    const filePath = path.join(this.baseUploadDir, key);
    if (fs.existsSync(filePath)) {
      await fs.promises.unlink(filePath);
      return true;
    }
    return false;
  }
}

/**
 * AWS S3 Storage Provider (Ready to be configured when S3 credentials are supplied)
 */
class S3StorageProvider extends StorageProvider {
  constructor() {
    super();
    this.bucket = process.env.AWS_S3_BUCKET;
    this.region = process.env.AWS_REGION || 'us-east-1';
  }

  async upload(file, folder = 'misc') {
    if (!this.bucket) {
      throw new AppError('AWS S3 bucket configuration is missing', 500);
    }
    // Stub prepared for @aws-sdk/client-s3 PutObjectCommand
    const extension = path.extname(file.originalname).toLowerCase() || '.png';
    const filename = `${Date.now()}-${crypto.randomBytes(16).toString('hex')}${extension}`;
    const key = `${folder}/${filename}`;
    const url = `https://${this.bucket}.s3.${this.region}.amazonaws.com/${key}`;

    return { url, key, size: file.size, mimetype: file.mimetype };
  }

  async delete(key) {
    // Stub prepared for @aws-sdk/client-s3 DeleteObjectCommand
    return true;
  }
}

// Factory instantiation based on environment
const providerType = (process.env.STORAGE_PROVIDER || 'local').toLowerCase();
const storageProvider =
  providerType === 's3' ? new S3StorageProvider() : new LocalStorageProvider();

module.exports = {
  StorageProvider,
  LocalStorageProvider,
  S3StorageProvider,
  storageService: storageProvider,
};
