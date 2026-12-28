import {
  assertUploadedFile,
  buildDocumentPaths,
  DocumentPathInput,
  resolveValidateMode,
  toCsvName,
  toDownloadName,
} from './ma-tool-document-path.helper';

const input = (extra: Partial<DocumentPathInput> = {}): DocumentPathInput => ({
  documentId: 12,
  savedAt: new Date(2026, 0, 2, 3, 4, 5),
  workspaceName: 'Finance',
  templateName: 'Loan-book  2026',
  uploadMethod: 'append',
  fileUrl: '/uploads/abc.XLSX',
  fileNameOriginal: 'Dữ liệu_vay',
  isConvert: false,
  ...extra,
});

describe('assertUploadedFile', () => {
  it.each(['/uploads/a.xlsx', '/uploads/2026/a_b-1.csv'])('accepts %s', (url) => {
    expect(() => assertUploadedFile(url)).not.toThrow();
  });

  it.each([
    '/uploads/../../etc/passwd.csv',
    '/uploads/a/../b.csv',
    '/uploads/..%2Fa.csv',
    '/uploads/..\\a.csv',
    '/etc/a.csv',
    'uploads/a.csv',
    'https://host/uploads/a.csv',
    '/uploads/a b.csv',
    '/uploads/a.csv\n',
  ])('rejects %j', (url) => {
    expect(() => assertUploadedFile(url)).toThrow('Invalid fileUrl');
  });
});

describe('resolveValidateMode', () => {
  it('reads the extension in any case and rejects other files', () => {
    expect(resolveValidateMode('/uploads/a.CSV')).toBe('csv');
    expect(resolveValidateMode('/uploads/a.xlsb')).toBe('excel');
    expect(() => resolveValidateMode('/uploads/a.exe')).toThrow();
  });
});

describe('buildDocumentPaths', () => {
  it('builds the portal and the workspace key', () => {
    expect(buildDocumentPaths(input())).toEqual({
      original: 'portal/ma/Finance/Loan-book  2026/Dữ-liệu-vay_12_20260102030405.xlsx',
      converted: null,
      destination: 'portal/ma/append/Loan_book_2026/Du-lieu-vay__12_20260102030405.xlsx',
    });
  });

  it('adds a CSV copy for a template that converts, and reuses the file when it is CSV already', () => {
    const excel = buildDocumentPaths(input({ isConvert: true }));
    expect(excel.converted).toBe('portal/ma/Finance/Loan-book  2026/convert/Dữ-liệu-vay_12_20260102030405.csv');
    expect(excel.destination).toMatch(/\.csv$/);
    const csv = buildDocumentPaths(input({ fileUrl: '/uploads/a.csv' }));
    expect(csv.converted).toBe(csv.original);
  });

  it('puts the back date in the final name', () => {
    const paths = buildDocumentPaths(
      input({ backDateMode: true, backDateType: 'REUPDATE', backDateTime: '2025-12-31' }),
    );
    expect(paths.destination).toContain('Du-lieu-vay__12_REUPDATE_20251231_20260102030405.xlsx');
  });

  it('keeps names with slashes inside their own folder', () => {
    const paths = buildDocumentPaths(input({ fileNameOriginal: '../../HR/x', workspaceName: 'a/b', templateName: 'c/d' }));
    expect(paths.original).toBe('portal/ma/a-b/c-d/..-..-HR-x_12_20260102030405.xlsx');
    expect(paths.destination.split('/')).toHaveLength(5);
  });
});

describe('download names', () => {
  it('cannot break out of the header', () => {
    expect(toDownloadName('Báo cáo "Đ"\r\nX-Evil: 1.xlsx')).toBe('Bao-cao--D--X-Evil--1.xlsx');
    expect(toDownloadName(null)).toBe('downloaded-file');
  });

  it('names the converted copy .csv', () => {
    expect(toCsvName('a.xlsx.xlsm')).toBe('a.xlsx.csv');
    expect(toCsvName('a.csv')).toBe('a.csv');
  });
});
