import { BadRequestException } from '@nestjs/common';
import { MaToolDocument } from '@modules/databases/ma-tool-document.entity';
import * as dayjs from 'dayjs';
import { DOCUMENT_VERB, DocumentStatus, VALIDATION_PASSED } from './ma-tool-document.constants';
import { CreateDocumentDto } from './dto';

export interface SheetLog {
  sheet_name: string;
  logs: unknown[];
  total_row: number;
  total_column?: number;
}

// Any message, on the file or on one of its sheets, means the file has errors
export function hasValidationErrors(logs: unknown[] | null | undefined, sheetLogs: Pick<SheetLog, 'logs'>[]): boolean {
  return !!logs?.length || sheetLogs.some((sheet) => !!sheet.logs?.length);
}

export function assertBackDateRules(dto: CreateDocumentDto, now = new Date()): void {
  if (dto.backDateMode && (!dto.backDateType || !dto.backDateTime)) {
    throw new BadRequestException('Back date mode needs backDateType and backDateTime');
  }
  if (dto.backDateTime && !dayjs(dto.backDateTime).isBefore(dayjs(now), 'day')) {
    throw new BadRequestException('backDateTime must be before today');
  }
}

// Submitting belongs to uploaders, deciding to approvers
export const verbForStatus = (status: DocumentStatus) =>
  status === DocumentStatus.SUBMIT ? DOCUMENT_VERB.UPLOAD : DOCUMENT_VERB.APPROVE;

// The status a document must have before it can move to `status`
export const requiredStatus = (status: DocumentStatus) =>
  status === DocumentStatus.SUBMIT ? DocumentStatus.DRAFT : DocumentStatus.SUBMIT;

export function canChangeStatus(
  document: Pick<MaToolDocument, 'document_status' | 'validation_status' | 'logs'>,
  sheetLogs: Pick<SheetLog, 'logs'>[],
  status: DocumentStatus,
): boolean {
  if ((document.document_status as DocumentStatus) !== requiredStatus(status)) return false;
  if (status !== DocumentStatus.SUBMIT) return true;
  return VALIDATION_PASSED.includes(document.validation_status) && !hasValidationErrors(document.logs, sheetLogs);
}
