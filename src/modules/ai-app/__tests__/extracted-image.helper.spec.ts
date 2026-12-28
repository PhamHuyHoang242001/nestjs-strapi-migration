import * as fsp from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { isOwnUploadUrl, saveBase64Image } from '../extracted-image.helper';

describe('isOwnUploadUrl', () => {
  const backend = 'https://portal.test/v2';

  it('accepts files uploaded to this backend', () => {
    expect(isOwnUploadUrl('https://portal.test/v2/uploads/a.pdf', backend)).toBe(true);
    expect(isOwnUploadUrl('http://localhost:3002/uploads/a.pdf', 'http://localhost:3002/')).toBe(true);
  });

  it.each([
    'https://evil.test/uploads/a.pdf',
    'https://portal.test.evil.test/v2/uploads/a.pdf',
    'https://portal.test/v2/uploads/../admin',
    'https://portal.test/v2/uploads/..%2fadmin',
    'https://user:pass@portal.test/v2/uploads/a.pdf',
    'https://portal.test/other/uploads/a.pdf',
    '/uploads/a.pdf',
    'file:///uploads/a.pdf',
  ])('refuses %s', (url) => expect(isOwnUploadUrl(url, backend)).toBe(false));

  it('refuses everything when the backend address is not configured', () => {
    expect(isOwnUploadUrl('https://portal.test/uploads/a.pdf', '')).toBe(false);
  });
});

describe('saveBase64Image', () => {
  it('writes the picture under a random name', async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'extract-'));
    const base64 = Buffer.from('picture').toString('base64');
    const first = await saveBase64Image(`data:image/jpeg;base64,${base64}`, dir);
    const second = await saveBase64Image(base64, dir);
    expect(first).toMatch(/^\/uploads\/extract_[0-9a-f-]{36}\.jpg$/);
    expect(second).not.toBe(first);
    expect(await fsp.readFile(path.join(dir, path.basename(first)), 'utf8')).toBe('picture');
    await fsp.rm(dir, { recursive: true });
  });

  it('gives null when there is no picture', async () => {
    expect(await saveBase64Image(undefined)).toBeNull();
    expect(await saveBase64Image('')).toBeNull();
  });
});
