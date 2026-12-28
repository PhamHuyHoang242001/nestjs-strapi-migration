import { areNewsFilesAllowed, sanitizeNewsContent } from '../news-content.helper';

describe('news content', () => {
  it('keeps simple formatting and drops scripts, handlers and other link schemes', () => {
    const html = '<p onclick="x()">Hi <strong>all</strong><script>x()</script><a href="javascript:x()">a</a></p>';
    expect(sanitizeNewsContent(html)).toBe('<p>Hi <strong>all</strong><a>a</a></p>');
    expect(sanitizeNewsContent('<a href="https://x.test">a</a><img src="x">')).toBe('<a href="https://x.test">a</a>');
    expect(sanitizeNewsContent(undefined)).toBe('');
  });

  it.each([
    ['a.pdf', 'application/pdf', true],
    ['a.msg', 'application/octet-stream', true],
    ['a.exe', 'application/octet-stream', false],
    ['a.html', 'application/octet-stream', false],
    ['a.svg', 'image/png', false],
    ['a.pdf', 'text/html', false],
    ['noextension', 'application/pdf', false],
  ])('%s as %s: %s', async (originalname, mimetype, allowed) => {
    expect(await areNewsFilesAllowed([{ originalname, mimetype, path: '/none', size: 1 }])).toBe(allowed);
  });

  it('refuses an archive that cannot be read', async () => {
    const file = { originalname: 'a.zip', mimetype: 'application/zip', path: '/none', size: 1 };
    expect(await areNewsFilesAllowed([file])).toBe(false);
  });
});
