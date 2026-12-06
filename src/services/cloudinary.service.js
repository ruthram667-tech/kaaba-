const { cloudinary, isCloudinaryConfigured } = require('../config/cloudinary');
const { AppError } = require('../utils/errors');

async function uploadDishImage(file) {
  if (!file) {
    throw new AppError(400, 'Image file is required (field name: image)', 'FILE_REQUIRED');
  }

  if (!isCloudinaryConfigured()) {
    throw new AppError(
      503,
      'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
      'CLOUDINARY_NOT_CONFIGURED'
    );
  }

  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: 'kaaba-restaurant/menu',
        resource_type: 'image',
        transformation: [{ width: 1000, height: 1000, crop: 'limit', quality: 'auto', fetch_format: 'auto' }],
      },
      (error, result) => {
        if (error) {
          return reject(new AppError(502, 'Failed to upload image to Cloudinary', 'CLOUDINARY_UPLOAD_FAILED'));
        }
        return resolve({
          imageUrl: result.secure_url,
          publicId: result.public_id,
          width: result.width,
          height: result.height,
        });
      }
    );

    uploadStream.end(file.buffer);
  });
}

module.exports = {
  uploadDishImage,
};
