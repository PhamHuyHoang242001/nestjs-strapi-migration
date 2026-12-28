import { SubmissionType } from '@common/enums/ma-tool.enums';
import { BadRequestException } from '@nestjs/common';
import {
  buildDownloadFileName,
  buildExplainedFileName,
  buildNilDownloadFileName,
  buildNoteFileName,
  formatReportPeriod,
} from '../helpers/download-filename.helper';

const { INITIAL_SUBMISSION: FIRST, LATE_SUBMISSION: LATE } = SubmissionType;
const CODES = { wholeBank: 'WB', headOffice: 'HO' };

describe('buildDownloadFileName', () => {
  it('marks the submission type and version', () => {
    expect(buildDownloadFileName({ file_name: 'S1-B1-HO-202601-XI-M.xlsx' }, FIRST, '2')).toBe(
      'S1-B1-HO-202601-SI-M-2.xlsx',
    );
    expect(buildDownloadFileName({ output_file_path: 'out/S1-HO-HO-202601-XT-M.xlsx' }, LATE, '1')).toBe(
      'S1-HO-HO-202601-BT-M-1.xlsx',
    );
  });

  it('only adds the version to a name in another format', () => {
    expect(buildDownloadFileName({ file_name: 'plain.xlsx' }, FIRST, '1')).toBe('plain-1.xlsx');
    expect(buildDownloadFileName({}, FIRST, '1')).toBe('report-1.xlsx');
  });
});

it('names a report without data by unit or whole bank', () => {
  const report = { sbvCode: 'S1', branch: 'B1', period: '202601', perUnit: true };
  expect(buildNilDownloadFileName(report, FIRST, '1', CODES)).toBe('S1-B1-HO-202601-SI-N-1.xlsx');
  expect(buildNilDownloadFileName({ ...report, perUnit: false }, LATE, '1', CODES)).toBe('S1-B1-HO-202601-BT-N-1.xlsx');
  expect(buildNilDownloadFileName({ ...report, branch: 'WB' }, FIRST, '1', CODES)).toBe('S1-HO-HO-202601-ST-N-1.xlsx');
});

describe('formatReportPeriod', () => {
  it.each([
    ['D', '20260520'],
    ['M3', '20260520'],
    ['M', '202605'],
    ['Q', '202606'],
    ['Y2', '202606'],
    ['Y', '2026'],
  ])('%s', (frqCode, expected) => expect(formatReportPeriod('2026-05-20', frqCode)).toBe(expected));

  it('reads a month and refuses a date that does not exist', () => {
    expect(formatReportPeriod('2026-12', 'Q')).toBe('202612');
    for (const date of ['2026-02-30', '2026-13', 'x']) {
      expect(() => formatReportPeriod(date, 'D')).toThrow(BadRequestException);
    }
  });
});

describe('explanation file names', () => {
  const base = { reportDate: '2026-01-31', submissionType: FIRST, verNo: '1', rptType: 'M' };
  const meta = (perBranch: boolean) => ({ sbvCode: 'S1', frqCode: 'M', perBranch });

  it.each([
    [true, 'B1', 'S1-B1-HO-202601-SI-R-01.xlsx', 'S1-B1-HO-202601-SI-M-1.xlsx'],
    [true, 'WB', 'S1-HO-HO-202601-ST-R-01.xlsx', 'S1-HO-HO-202601-ST-M-1.xlsx'],
    [true, 'HO', 'S1-HO-HO-202601-SI-R-01.xlsx', 'S1-HO-HO-202601-SI-M-1.xlsx'],
    [false, 'WB', 'S1-HO-HO-202601-ST-R-01.xlsx', 'S1-HO-HO-202601-ST-M-1.xlsx'],
  ])('per branch %s, branch %s', (perBranch, branch, note, explained) => {
    const params = { ...base, branch, meta: meta(perBranch) };
    expect(buildNoteFileName(params, CODES)).toBe(note);
    expect(buildExplainedFileName(params, CODES)).toBe(explained);
  });
});
