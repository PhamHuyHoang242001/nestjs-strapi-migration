import { getArchiveExtension, isAllowedExt, isArchiveContentAllowed } from '@common/archive-scan';
import { UploadedDiskFile } from '@modules/upload/custom-upload.service';
// Namespace import: the package is CommonJS and esModuleInterop is off
import * as sanitizeHtml from 'sanitize-html';

export const NEWS_MAX_FILE_SIZE = 150 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel.sheet.macroEnabled.12',
  'text/csv',
  'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
  'application/zip',
  'application/x-7z-compressed',
  'application/x-rar-compressed',
  'application/x-zip-compressed',
  'application/x-compressed',
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'application/vnd.ms-outlook',
  'message/rfc822',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/octet-stream',
]);

// Fine inside an archive, but a browser would run these when the news file is opened directly
const ACTIVE_CONTENT = /\.(html|svg|js|mjs|cjs)$/i;

export const sanitizeNewsContent = (html?: string): string =>
  sanitizeHtml(html || '', {
    allowedTags: ['p', 'strong', 'em', 'u', 'ul', 'ol', 'li', 'span', 'br', 'a'],
    allowedAttributes: { a: ['href', 'title'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowProtocolRelative: false,
  });

/** Checks type and extension of every file, and the contents of archives. */
export async function areNewsFilesAllowed(files: UploadedDiskFile[]): Promise<boolean> {
  for (const file of files) {
    const name = file.originalname;
    // The client declares the mime type, so the extension has to pass as well
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) return false;
    if (ACTIVE_CONTENT.test(name) || !(isAllowedExt(name) || getArchiveExtension(name))) return false;
  }
  return isArchiveContentAllowed(files);
}
