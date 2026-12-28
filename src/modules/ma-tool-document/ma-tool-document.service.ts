import type { DataScope } from '@common/authorization/types/data-scope.types';
import { standardizePagination } from '@common/utils';
import { parseIds, resolvePage, resolveSort } from '@modules/bi-hub-descriptive-report/descriptive-query.helper';
import { PageQueryDto } from '@modules/bi-hub-descriptive-report/dto';
import { MaToolDocument } from '@modules/databases/ma-tool-document.entity';
import { MaToolValidationLog } from '@modules/databases/ma-tool-validation-log.entity';
import { Users } from '@modules/databases/user.entity';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { DocumentFilterDto, SearchDocumentDto, UpdateDocumentDto } from './dto';
import { DocumentViewer, MaToolDocumentAccessService } from './ma-tool-document-access.service';
import { formatDocument, UserRef } from './ma-tool-document-format.helper';
import { MaToolDocumentPeopleService } from './ma-tool-document-people.service';
import { applyDocumentFilters, applyListFilters, documentsInScope } from './ma-tool-document-query.helper';
import { DOCUMENT_SORT_MAP, DOCUMENT_TYPE, DOCUMENT_VERB, DocumentStatus } from './ma-tool-document.constants';

export type DocumentUserColumn = 'uploaded_by_id' | 'document_updated_by_id' | 'approved_by_id' | 'rejected_by_id';

const WORKSPACE_COLUMNS = ['workspace.id', 'workspace.name', 'workspace.fullname'];

@Injectable()
export class MaToolDocumentService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly people: MaToolDocumentPeopleService,
    private readonly access: MaToolDocumentAccessService,
  ) {}

  async findAll(query: SearchDocumentDto, scope: DataScope | null) {
    const { page, limit, offset } = resolvePage(query);
    const { column, dir } = resolveSort(query, DOCUMENT_SORT_MAP);
    const [documents, total] = await applyListFilters(documentsInScope(this.dataSource, scope), query)
      .addSelect(['template.id', 'template.name', 'template.upload_method', ...WORKSPACE_COLUMNS])
      .orderBy(`doc.${column}`, dir)
      .addOrderBy('doc.id', dir)
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    const [users, logs] = await Promise.all([this.getDocumentUsers(documents), this.getSheetLogs(documents)]);
    const data = documents.map((document) =>
      formatDocument(document, {
        users,
        sheetLogs: logs.get(document.id) ?? [],
        template: {
          id: document.template.id,
          name: document.template.name,
          upload_method: document.template.upload_method,
        },
      }),
    );
    return { data, meta: standardizePagination(total, data.length, limit, page) };
  }

  async findOne(id: number, scope: DataScope | null, viewer: DocumentViewer) {
    const document = await this.getAccessible(id, scope);
    const { template } = document;
    const [users, logs, people, backDateFile, isApprover] = await Promise.all([
      this.getDocumentUsers([document]),
      this.getSheetLogs([document]),
      this.people.getTemplatePeople([template.id]),
      this.getBackDateFile(document),
      this.access.canActInWorkspace(viewer, template.workspace_id, DOCUMENT_VERB.APPROVE),
    ]);
    const creators = await this.people.getUsers([template.template_created_by_id]);
    return {
      data: {
        ...formatDocument(document, {
          users,
          sheetLogs: logs.get(id) ?? [],
          backDateFile,
          template: {
            id: template.id,
            name: template.name,
            is_convert: template.is_convert,
            ...people.get(template.id),
            template_created_by: creators.get(template.template_created_by_id) ?? null,
          },
        }),
        is_approver: isApprover,
      },
    };
  }

  // Drafts are not counted: they are still private to the upload flow
  async getStats(query: DocumentFilterDto, scope: DataScope | null) {
    const rows = await applyDocumentFilters(documentsInScope(this.dataSource, scope), query)
      .andWhere('doc.document_status IN (:...counted)', {
        counted: [DocumentStatus.SUBMIT, DocumentStatus.APPROVAL, DocumentStatus.REJECTED],
      })
      .select('doc.document_status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .groupBy('doc.document_status')
      .getRawMany<{ status: DocumentStatus; count: number }>();
    const count = (status: DocumentStatus) => rows.find((row) => row.status === status)?.count ?? 0;
    return {
      data: {
        total: rows.reduce((sum, row) => sum + row.count, 0),
        submit: count(DocumentStatus.SUBMIT),
        approval: count(DocumentStatus.APPROVAL),
        rejected: count(DocumentStatus.REJECTED),
      },
    };
  }

  // Ids the caller cannot see are left out
  async getUploadStatus(ids: string | undefined, scope: DataScope | null) {
    const requested = parseIds(ids);
    if (!requested.length) return { data: [] };
    const documents = await documentsInScope(this.dataSource, scope)
      .select(['doc.id', 'doc.s3_upload_status'])
      .andWhere('doc.id IN (:...requested)', { requested })
      .getMany();
    return { data: documents.map(({ id, s3_upload_status }) => ({ id, s3_upload_status })) };
  }

  // Distinct people in one user column of the documents the caller can see
  async findUsers(column: DocumentUserColumn, query: PageQueryDto, scope: DataScope | null) {
    const { page, limit, offset } = resolvePage(query);
    const ids = documentsInScope(this.dataSource, scope).select(`doc.${column}`);
    const qb = this.dataSource
      .createQueryBuilder(Users, 'u')
      .select(['u.id', 'u.email'])
      .where(`u.id IN (${ids.getQuery()})`)
      .setParameters(ids.getParameters());
    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('u.email ILIKE :keyword', { keyword: `%${keyword}%` });
    const [users, total] = await qb.orderBy('u.email', 'ASC').skip(offset).take(limit).getManyAndCount();
    return {
      data: users.map((user) => ({ id: user.id, email: user.email })),
      meta: standardizePagination(total, users.length, limit, page),
    };
  }

  async update(id: number, dto: UpdateDocumentDto, scope: DataScope | null, userId: number) {
    await this.getAccessible(id, scope);
    await this.dataSource.manager.update(MaToolDocument, id, {
      document_updated_by_id: userId,
      ...(dto.description === undefined ? {} : { notes: dto.description }),
    });
    return { data: { id } };
  }

  // 404 when the document does not exist, 403 when it is in a workspace outside the scope
  async getAccessible(id: number, scope: DataScope | null): Promise<MaToolDocument> {
    const document = await documentsInScope(this.dataSource, scope)
      .addSelect([
        'template.id',
        'template.name',
        'template.is_convert',
        'template.workspace_id',
        'template.template_created_by_id',
        ...WORKSPACE_COLUMNS,
      ])
      .andWhere('doc.id = :id', { id })
      .getOne();
    if (document) return document;
    if (await documentsInScope(this.dataSource, null).andWhere('doc.id = :id', { id }).getExists()) {
      throw new ForbiddenException('No permission');
    }
    throw new NotFoundException('Document not found');
  }

  async getSheetLogs(documents: Pick<MaToolDocument, 'id'>[]): Promise<Map<number, MaToolValidationLog[]>> {
    const result = new Map<number, MaToolValidationLog[]>();
    if (!documents.length) return result;
    const logs = await this.dataSource.manager.find(MaToolValidationLog, {
      where: { document_id: In(documents.map((document) => document.id)) },
      select: { id: true, document_id: true, sheet_name: true, logs: true, total_row: true, total_column: true },
      order: { order: 'ASC', id: 'ASC' },
    });
    for (const log of logs) result.set(log.document_id, [...(result.get(log.document_id) ?? []), log]);
    return result;
  }

  private async getDocumentUsers(documents: MaToolDocument[]): Promise<Map<number, UserRef>> {
    const users = await this.people.getUsers(
      documents.flatMap((document) => [
        document.uploaded_by_id,
        document.document_updated_by_id,
        document.approved_by_id,
        document.rejected_by_id,
      ]),
    );
    return new Map([...users].map(([id, user]) => [id, { id, email: user.email }]));
  }

  private async getBackDateFile(document: MaToolDocument) {
    if (!document.back_date_file_id) return undefined;
    const file = await this.dataSource.manager.findOne(MaToolDocument, {
      where: { id: document.back_date_file_id, template_id: document.template_id, document_type: DOCUMENT_TYPE },
      select: { id: true, document_name: true },
    });
    return file ? { id: file.id, name: file.document_name } : undefined;
  }
}
