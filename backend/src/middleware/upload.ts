import multer from 'multer';
import { config } from '../config';

const ACCEPTED_MIME_TYPES = new Set([
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
  'application/octet-stream',
]);

export const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1 },
  fileFilter: (_req, file, callback) => {
    const hasCSVExtension = file.originalname.toLowerCase().endsWith('.csv');
    const hasAcceptableMime = ACCEPTED_MIME_TYPES.has(file.mimetype);
    if (hasCSVExtension || hasAcceptableMime) {
      callback(null, true);
    } else {
      callback(new Error(`Unsupported file type "${file.mimetype}". Please upload a .csv file.`));
    }
  },
});
