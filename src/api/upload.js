import { handleUpload } from '@vercel/blob/client';
import {
  sendJson,
  readJson,
  methodNotAllowed
} from './_utils.js';

const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100MB

const ALLOWED_FILE_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/x-zip-compressed',
  'image/jpeg',
  'image/png',
  'video/mp4',
  'application/octet-stream'
];

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    methodNotAllowed(res, ['POST']);
    return;
  }

  try {
    const body = await readJson(req);

    const jsonResponse = await handleUpload({
      body,
      request: req,

      onBeforeGenerateToken: async () => {
        return {
          allowedContentTypes: ALLOWED_FILE_TYPES,
          maximumSizeInBytes: MAX_FILE_SIZE,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({
            source: 'aol-submission-portal'
          })
        };
      },

      onUploadCompleted: async ({ blob }) => {
        console.log('AOL file upload completed:', blob.url);
      }
    });

    sendJson(res, 200, jsonResponse);
  } catch (error) {
    console.error('File upload error:', error);

    sendJson(res, 400, {
      ok: false,
      message: error.message || 'File upload failed.'
    });
  }
}
