import { SubmissionType } from '@common/enums/ma-tool.enums';
import { BadRequestException } from '@nestjs/common';

// S/B = first or late submission; T = whole bank, I = one unit
export interface BankCodes {
  wholeBank: string;
  headOffice: string;
}

export interface NoteReportMeta {
  sbvCode: string;
  frqCode: string;
  // branch_rpt_ind = 'Y': one file per branch instead of one for the whole bank
  perBranch: boolean;
}

// Name of a converted report: marks the submission type in the fifth part and adds the version
export function buildDownloadFileName(
  record: { file_name?: string; output_file_path?: string },
  submissionType: SubmissionType,
  verNo: string,
): string {
  const original = (record.file_name || record.output_file_path || '').split('/').pop() || 'report.xlsx';
  const dot = original.lastIndexOf('.');
  const base = dot === -1 ? original : original.slice(0, dot);
  const extension = dot === -1 ? '' : original.slice(dot);
  const parts = base.split('-');
  if (parts.length >= 6) parts[4] = `${submissionType}${parts[4] === 'XI' ? 'I' : 'T'}`;
  return `${parts.join('-')}-${verNo}${extension}`;
}

export function buildNilDownloadFileName(
  report: { sbvCode: string; branch: string; period: string; perUnit: boolean },
  submissionType: SubmissionType,
  verNo: string,
  codes: BankCodes,
): string {
  const wholeBank = report.branch === codes.wholeBank;
  const unit = wholeBank ? codes.headOffice : report.branch;
  const type = `${submissionType}${report.perUnit && !wholeBank ? 'I' : 'T'}`;
  return `${report.sbvCode}-${unit}-${codes.headOffice}-${report.period}-${type}-N-${verNo}.xlsx`;
}

// Period part of a file name. Read from the text itself, so the server time zone cannot shift the day
export function formatReportPeriod(reportDate: string, frqCode: string): string {
  const [, year, month, day = '01'] = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(reportDate) ?? [];
  const date = new Date(Date.UTC(+year, +month - 1, +day));
  if (!year || date.getUTCMonth() !== +month - 1 || date.getUTCDate() !== +day) {
    throw new BadRequestException('Invalid reportDate');
  }
  switch (frqCode) {
    case 'M':
      return `${year}${month}`;
    case 'Q':
      return `${year}${String(Math.ceil(+month / 3) * 3).padStart(2, '0')}`;
    case 'Y2':
      return `${year}${+month <= 6 ? '06' : '12'}`;
    case 'Y':
      return year;
    default:
      return `${year}${month}${day}`;
  }
}

interface NoteReportParams {
  meta: NoteReportMeta;
  branch: string;
  reportDate: string;
  submissionType: SubmissionType;
  verNo: string;
}

// Name of the explanation file itself
export function buildNoteFileName(params: NoteReportParams, codes: BankCodes): string {
  const { meta, branch, reportDate, submissionType, verNo } = params;
  const perUnit = meta.perBranch && branch !== codes.wholeBank;
  const unit = perUnit ? branch : codes.headOffice;
  const period = formatReportPeriod(reportDate, meta.frqCode);
  return `${meta.sbvCode}-${unit}-${codes.headOffice}-${period}-${submissionType}${perUnit ? 'I' : 'T'}-R-${verNo.padStart(2, '0')}.xlsx`;
}

// Name of the report the explanation is about, written inside the file
export function buildExplainedFileName(params: NoteReportParams & { rptType: string }, codes: BankCodes): string {
  const { meta, branch, reportDate, submissionType, verNo, rptType } = params;
  const wholeBank = branch === codes.wholeBank;
  const unit = wholeBank ? codes.headOffice : branch;
  const perUnit = !wholeBank && (meta.perBranch || branch === codes.headOffice);
  const period = formatReportPeriod(reportDate, meta.frqCode);
  return `${meta.sbvCode}-${unit}-${codes.headOffice}-${period}-${submissionType}${perUnit ? 'I' : 'T'}-${rptType}-${verNo}.xlsx`;
}
