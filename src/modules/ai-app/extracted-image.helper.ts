import { UPLOAD_DIR } from '@modules/upload/custom-upload.service';
import * as crypto from 'crypto';
import * as fsp from 'fs/promises';
import * as path from 'path';

/**
 * Saves a base64 JPG returned by an AI service and gives back its public path. The name is random,
 * because /uploads is public and the pictures are cut out of customer documents.
 */
export async function saveBase64Image(image: unknown, uploadDir = UPLOAD_DIR): Promise<string | null> {
  if (typeof image !== 'string' || !image) return null;
  const fileName = `extract_${crypto.randomUUID()}.jpg`;
  const bytes = Buffer.from(image.replace(/^data:image\/\w+;base64,/, ''), 'base64');
  await fsp.mkdir(uploadDir, { recursive: true });
  await fsp.writeFile(path.join(uploadDir, fileName), bytes);
  return `/uploads/${fileName}`;
}

/** True only for an absolute link to a file uploaded to this backend. */
export function isOwnUploadUrl(url: string, backendUrl: string): boolean {
  try {
    const base = new URL(backendUrl);
    // Parsing also resolves `..`, so a path cannot step out of /uploads
    const target = new URL(url);
    return (
      target.origin === base.origin &&
      !target.username &&
      !target.password &&
      !/%2f|%5c/i.test(target.pathname) &&
      target.pathname.startsWith(`${base.pathname.replace(/\/+$/, '')}/uploads/`)
    );
  } catch {
    return false;
  }
}
