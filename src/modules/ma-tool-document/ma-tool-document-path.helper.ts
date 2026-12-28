import { BadRequestException } from '@nestjs/common';
import * as dayjs from 'dayjs';
import * as path from 'path';
import { ValidateMode } from './ma-tool-document.constants';

const PORTAL_PREFIX = 'portal/ma';
const EXCEL_EXTENSIONS = ['.xls', '.xlsx', '.xlsb', '.xlsm'];
// Files the upload API stored; the file worker opens this path, so nothing may lead out of the folder
const UPLOADED_FILE = /^\/uploads\/[\w.\-/]+$/;

const stamp = (date: Date) => dayjs(date).format('YYYYMMDDHHmmss');
const stripAccents = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
// One name = one level of the storage key
const segment = (name: string) => (name || '').replace(/[/\\]/g, '-');

export function assertUploadedFile(fileUrl: string): void {
  if (!UPLOADED_FILE.test(fileUrl) || fileUrl.split('/').includes('..')) {
    throw new BadRequestException('Invalid fileUrl');
  }
}

export function resolveValidateMode(fileUrl: string): ValidateMode {
  const ext = path.extname(fileUrl).toLowerCase();
  if (ext === '.csv') return ValidateMode.CSV;
  if (EXCEL_EXTENSIONS.includes(ext)) return ValidateMode.EXCEL;
  throw new BadRequestException('Only Excel and CSV files are accepted');
}

export interface DocumentPathInput {
  documentId: number;
  savedAt: Date;
  workspaceName: string;
  templateName: string;
  uploadMethod: string;
  fileUrl: string;
  fileNameOriginal: string;
  isConvert: boolean;
  backDateMode?: boolean;
  backDateType?: string;
  backDateTime?: string;
}

// Keys the file worker writes to: original and CSV copy in the portal bucket, final copy in the workspace storage
export function buildDocumentPaths(input: DocumentPathInput) {
  const { documentId, fileUrl } = input;
  const time = stamp(input.savedAt);
  const ext = path.extname(fileUrl).toLowerCase();

  // The id keeps two uploads of the same file in the same second apart
  const portalName = `${segment(input.fileNameOriginal).replace(/\s+/g, '-').replace(/_+/g, '-')}_${documentId}_${time}`;
  const portalFolder = [PORTAL_PREFIX, segment(input.workspaceName), segment(input.templateName)].join('/');
  const original = `${portalFolder}/${portalName}${ext}`;

  let converted: string | null = null;
  if (resolveValidateMode(fileUrl) === ValidateMode.CSV) converted = original;
  else if (input.isConvert) converted = `${portalFolder}/convert/${portalName}.csv`;

  const safeName = stripAccents(input.fileNameOriginal).replace(/[^a-zA-Z0-9-]/g, '-');
  const backDate = input.backDateMode ? `_${input.backDateType}_${dayjs(input.backDateTime).format('YYYYMMDD')}` : '';
  const templateFolder = segment(input.templateName).replace(/\s+/g, '_').replace(/-+/g, '_');
  const finalName = `${safeName}__${documentId}${backDate}_${time}${input.isConvert ? '.csv' : ext}`;

  return {
    original,
    converted,
    destination: [PORTAL_PREFIX, input.uploadMethod, templateFolder, finalName].join('/'),
  };
}

// Header-safe file name
export function toDownloadName(name: string | null | undefined): string {
  const safe = stripAccents((name || '').trim())
    .replace(/\s+/g, '-')
    .replace(/[^\w.-]/g, '-');
  return safe || 'downloaded-file';
}

export const toCsvName = (name: string | null | undefined) => (name || '').replace(/\.xls[xbm]?$/i, '.csv');
