/**
 * Upload service — routes photo uploads through Cloudinary when configured,
 * falls back to local disk (multer diskStorage) for local development.
 *
 * Env vars required for Cloudinary:
 *   CLOUDINARY_CLOUD_NAME
 *   CLOUDINARY_API_KEY
 *   CLOUDINARY_API_SECRET
 */
const multer = require('multer');
const path = require('path');

const ALLOWED_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 5 * 1024 * 1024; // 5 MB

// Support either a single CLOUDINARY_URL or the three individual vars.
// The SDK picks up CLOUDINARY_URL automatically; explicit config() is only
// needed when the three separate vars are used instead.
const useCloudinary = Boolean(
  process.env.CLOUDINARY_URL ||
  (process.env.CLOUDINARY_CLOUD_NAME &&
   process.env.CLOUDINARY_API_KEY &&
   process.env.CLOUDINARY_API_SECRET)
);

console.log('[upload] Storage backend:', useCloudinary ? 'Cloudinary' : 'local disk (uploads/)');

let upload;

if (useCloudinary) {
  const cloudinary = require('cloudinary').v2;
  const { CloudinaryStorage } = require('multer-storage-cloudinary');

  // Only call config() when using individual vars; CLOUDINARY_URL is read automatically.
  if (!process.env.CLOUDINARY_URL) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
  }

  const storage = new CloudinaryStorage({
    cloudinary,
    params: {
      folder: 'studentconnect/listings',
      allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
      transformation: [{ width: 1200, height: 900, crop: 'limit', quality: 'auto' }],
    },
  });

  upload = multer({
    storage,
    limits: { fileSize: MAX_SIZE },
    fileFilter(_req, file, cb) {
      if (ALLOWED_MIMES.includes(file.mimetype)) return cb(null, true);
      cb(new Error('Only JPEG, PNG, and WebP images are allowed.'));
    },
  });
} else {
  const fs = require('fs');
  const uploadsDir = path.join(__dirname, '..', 'uploads');
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

  const storage = multer.diskStorage({
    destination(_req, _file, cb) { cb(null, uploadsDir); },
    filename(_req, file, cb) {
      cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${path.extname(file.originalname)}`);
    },
  });

  upload = multer({
    storage,
    limits: { fileSize: MAX_SIZE },
    fileFilter(_req, file, cb) {
      if (ALLOWED_MIMES.includes(file.mimetype)) return cb(null, true);
      cb(new Error('Only JPEG, PNG, and WebP images are allowed.'));
    },
  });
}

/**
 * Get the public URL for an uploaded file.
 * Cloudinary gives req.file.path (the full https URL).
 * Local disk gives req.file.filename → /uploads/<filename>.
 */
function fileToUrl(file) {
  if (useCloudinary) return file.path; // Cloudinary sets path = secure_url
  return `/uploads/${file.filename}`;
}

module.exports = { upload, fileToUrl, useCloudinary };
