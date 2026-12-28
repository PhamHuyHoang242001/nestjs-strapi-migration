import { BI_REPORT_URL_PREFIXES } from '@configuration/env.config';
import { BadRequestException } from '@nestjs/common';
import { ALLOWED_FILE_TYPES, EXTERNAL_LINK_TYPES } from './descriptive-report.constants';
import { CreateDescriptiveReportDto, DescriptiveFileDto } from './dto';

// Fields that are required only for one kind of report
export function assertCreateRules(dto: CreateDescriptiveReportDto): void {
  if (dto.reportType === 'adhoc') {
    if (!dto.orderDate || !dto.dueDate) throw new BadRequestException('Ad-hoc report needs orderDate and dueDate');
    return;
  }
  if (!dto.frequency || !dto.regularType || !dto.sendingDate) {
    throw new BadRequestException('Regular report needs frequency, regularType and sendingDate');
  }
  if (dto.regularType === 'manual' && !dto.endingDate) {
    throw new BadRequestException('Manual regular report needs endingDate');
  }
}

// Returns the values to store, or null when the request removes the file
export function resolveFile(
  file: DescriptiveFileDto,
  prefixes: string[] = BI_REPORT_URL_PREFIXES,
): { file_url: string; file_name: string; type: string } | null {
  if (!file.fileUrl) return null;
  const type = (file.type || '').toLowerCase();
  if (!ALLOWED_FILE_TYPES.includes(type)) throw new BadRequestException('Invalid file type');
  if (EXTERNAL_LINK_TYPES.includes(type)) {
    if (!/^https?:\/\//i.test(file.fileUrl)) throw new BadRequestException('Invalid report link');
    if (prefixes.length && !prefixes.some((prefix) => file.fileUrl.startsWith(prefix))) {
      throw new BadRequestException('Report link is not on an allowed host');
    }
  }
  return { file_url: file.fileUrl, file_name: file.name || file.fileUrl.split('/').pop() || 'file', type };
}

// Progress of an ad-hoc report: a file completes it, otherwise the due date decides
export function adhocProgress(hasFile: boolean, dueDate: Date | string | null, now = new Date()): string {
  if (hasFile) return 'completed';
  return dueDate && new Date(dueDate) < now ? 'overdue' : 'inprogress';
}
