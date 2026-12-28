import type { DataScope } from '@common/authorization/types/data-scope.types';
import { applyDataScope } from '@modules/data-access/helpers/data-scope-applier';
import { MaToolDocument } from '@modules/databases/ma-tool-document.entity';
import { parseDate, parseIds } from '@modules/bi-hub-descriptive-report/descriptive-query.helper';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import { DocumentFilterDto, SearchDocumentDto } from './dto';
import { DOCUMENT_TYPE, WORKSPACE_TABLE } from './ma-tool-document.constants';

type DocumentQuery = SelectQueryBuilder<MaToolDocument>;

// Every document read starts here: live documents of the workspaces in `scope` (null = all of them)
export function documentsInScope(dataSource: DataSource, scope: DataScope | null): DocumentQuery {
  const qb = dataSource
    .createQueryBuilder(MaToolDocument, 'doc')
    .innerJoin('doc.template', 'template', 'template.is_deleted IS NOT TRUE')
    .innerJoin('template.workspace', 'workspace', 'workspace.is_deleted IS NOT TRUE')
    .where('doc.is_deleted IS NOT TRUE')
    .andWhere('doc.document_type = :documentType', { documentType: DOCUMENT_TYPE });
  applyDataScope(qb, 'workspace', WORKSPACE_TABLE, scope);
  return qb;
}

const PERSON_FILTERS = {
  createdByIds: 'uploaded_by_id',
  updatedByIds: 'document_updated_by_id',
  approvedByIds: 'approved_by_id',
  rejectedByIds: 'rejected_by_id',
} as const;

export function applyDocumentFilters(qb: DocumentQuery, query: DocumentFilterDto): DocumentQuery {
  qb.andWhere(`workspace.status = 'active'`);
  const keyword = query.keyword?.trim();
  if (keyword) {
    qb.andWhere('(doc.document_name ILIKE :keyword OR doc.notes ILIKE :keyword)', { keyword: `%${keyword}%` });
  }
  if (query.workspaceId) qb.andWhere('workspace.id = :workspaceId', { workspaceId: +query.workspaceId });
  if (query.templateId) qb.andWhere('template.id = :templateId', { templateId: +query.templateId });
  if (query.uploadMethod) qb.andWhere('template.upload_method = :uploadMethod', { uploadMethod: query.uploadMethod });
  if (query.s3UploadStatus) qb.andWhere('doc.s3_upload_status = :s3Status', { s3Status: query.s3UploadStatus });
  if (query.backDateType) qb.andWhere('doc.back_date_type = :backDateType', { backDateType: query.backDateType });
  if (query.backDateMode) {
    qb.andWhere('doc.back_date_mode = :backDateMode', { backDateMode: isTrue(query.backDateMode) });
  }
  if (query.startDateApproval && query.endDateApproval) {
    qb.andWhere('doc.approved_at BETWEEN :approvedFrom AND :approvedTo', {
      approvedFrom: parseDate(query.startDateApproval),
      approvedTo: parseDate(query.endDateApproval),
    });
  }
  for (const [field, column] of Object.entries(PERSON_FILTERS)) {
    const ids = parseIds(query[field as keyof typeof PERSON_FILTERS]);
    if (ids.length) qb.andWhere(`doc.${column} IN (:...${field})`, { [field]: ids });
  }
  return qb;
}

export function applyListFilters(qb: DocumentQuery, query: SearchDocumentDto): DocumentQuery {
  applyDocumentFilters(qb, query);
  if (query.documentStatus) qb.andWhere('doc.document_status = :status', { status: query.documentStatus });
  if (query.isReuploaded) {
    qb.andWhere(`doc.is_reuploaded IS ${isTrue(query.isReuploaded) ? 'TRUE' : 'NOT TRUE'}`);
  }
  return qb;
}

const isTrue = (value: string) => value === 'true' || value === '1';
