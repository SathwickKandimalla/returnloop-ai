import crypto from 'node:crypto';
import type { RequestHandler } from 'express';
import multer from 'multer';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const MIME_TO_EXT: Record<AllowedImageMime, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

/**
 * Inspects file header magic bytes rather than trusting browser MIME type or filename extension.
 */
export function detectImageMimeFromBytes(buffer: Buffer): AllowedImageMime | null {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function buildSafeObjectPath(userId: string, imageHash: string, mime: AllowedImageMime): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
  const ext = MIME_TO_EXT[mime];
  return `items/${safeUser}/${imageHash.slice(0, 24)}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
}

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1
  }
});

export interface ValidatedUpload {
  buffer: Buffer;
  mimeType: AllowedImageMime;
  imageHash: string;
  sizeBytes: number;
}

export const handleOptionalImageUpload: RequestHandler = (req, res, next) => {
  memoryUpload.single('image')(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({
          error: 'Image exceeds the 5 MB upload limit. Please compress or choose a smaller photo.'
        });
        return;
      }
      res.status(400).json({ error: `Upload error: ${err.message}` });
      return;
    }
    if (err) {
      res.status(400).json({ error: 'Invalid upload request.' });
      return;
    }

    if (!req.file) {
      next();
      return;
    }

    const detectedMime = detectImageMimeFromBytes(req.file.buffer);
    if (!detectedMime) {
      res.status(400).json({
        error: 'Unsupported or corrupted image file. Only valid JPEG, PNG, and WebP photos are allowed.'
      });
      return;
    }

    const validated: ValidatedUpload = {
      buffer: req.file.buffer,
      mimeType: detectedMime,
      imageHash: computeSha256(req.file.buffer),
      sizeBytes: req.file.buffer.length
    };

    (req as typeof req & { validatedImage?: ValidatedUpload }).validatedImage = validated;
    next();
  });
};

