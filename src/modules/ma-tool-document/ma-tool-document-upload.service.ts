import { MaToolTemplateStatus } from '@common/enums/ma-tool.enums';
import { MaToolDocument } from '@modules/databases/ma-tool-document.entity';
import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolValidationLog } from '@modules/databases/ma-tool-validation-log.entity';
import { MaToolWorkspaceStorageTypeEnum } from '@modules/databases/ma-tool-workspace.entity';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CreateDocumentDto } from './dto';
import { DocumentViewer, MaToolDocumentAccessService } from './ma-tool-document-access.service';
import { buildDocumentEvent, toJobSheet } from './ma-tool-document-event.helper';
import { MaToolDocumentEventService } from './ma-tool-document-event.service';
import { assertUploadedFile, buildDocumentPaths, resolveValidateMode } from './ma-tool-document-path.helper';
import { assertBackDateRules } from './ma-tool-document-rules.helper';
import {
  DOCUMENT_EVENT,
  DOCUMENT_TYPE,
  DOCUMENT_VERB,
  DocumentStatus,
  PROCESSING,
  ProcessorMode,
} from './ma-tool-document.constants';

@Injectable()
export class MaToolDocumentUploadService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: MaToolDocumentAccessService,
    private readonly events: MaToolDocumentEventService,
  ) {}

  async create(dto: CreateDocumentDto, viewer: DocumentViewer) {
    if (!(await this.access.canActInWorkspace(viewer, dto.workspaceId, DOCUMENT_VERB.UPLOAD))) {
      throw new ForbiddenException('No permission to upload in this workspace');
    }
    assertUploadedFile(dto.fileUrl);
    assertBackDateRules(dto);
    const validateMode = resolveValidateMode(dto.fileUrl);
    // The template must belong to the workspace that was just checked
    const template = await this.getActiveTemplate(dto.templateId, dto.workspaceId);
    const processorMode = template.is_convert ? ProcessorMode.CONVERT_EXCEL_TO_CSV : ProcessorMode.VALIDATE;
    const storage = template.workspace.storage_type;

    const saved = await this.dataSource.transaction(async (manager) => {
      const document = await manager.save(
        manager.create(MaToolDocument, {
          document_name: dto.name,
          notes: dto.description,
          portal_file_url: dto.fileUrl,
          file_size: dto.fileSize,
          validate_mode: validateMode,
          processor_mode: processorMode,
          template_id: template.id,
          document_type: DOCUMENT_TYPE,
          document_status: DocumentStatus.DRAFT,
          uploaded_by_id: viewer.userId,
          document_updated_by_id: viewer.userId,
          validation_status: PROCESSING,
          convert_status: template.is_convert ? PROCESSING : null,
          s3_upload_status: storage === MaToolWorkspaceStorageTypeEnum.S3 ? PROCESSING : null,
          sftp_upload_status: storage === MaToolWorkspaceStorageTypeEnum.SFTP ? PROCESSING : null,
          back_date_mode: dto.backDateMode ?? false,
          back_date_type: dto.backDateType ?? null,
          back_date_time: dto.backDateTime ?? null,
          is_deleted: false,
        }),
      );
      const paths = buildDocumentPaths({
        ...dto,
        documentId: document.id,
        savedAt: document.updated_at,
        workspaceName: template.workspace.name,
        templateName: template.name,
        uploadMethod: template.upload_method,
        isConvert: template.is_convert,
      });
      await manager.update(MaToolDocument, document.id, {
        s3_destination_path: paths.destination,
        s3_portal_destination_path: paths.original,
        converted_s3_destination_path: paths.converted,
      });
      if (dto.backDateFileId) {
        // Only a document of the same template can be marked as replaced
        await manager.update(
          MaToolDocument,
          { id: dto.backDateFileId, template_id: template.id, document_type: DOCUMENT_TYPE },
          { is_reuploaded: true },
        );
      }
      const logs = await manager.save(
        template.sheet_templates.map((sheet) =>
          manager.create(MaToolValidationLog, {
            document_id: document.id,
            template_id: template.id,
            user_id: viewer.userId,
            sheet_name: sheet.name,
            order: sheet.order,
            logs: [],
            total_row: 0,
            total_column: sheet.sheet_columns.length,
          }),
        ),
      );
      return { id: document.id, paths, logs };
    });

    const user = { id: viewer.userId, email: viewer.email, username: viewer.username };
    const job = {
      documentName: dto.name,
      user,
      templateId: template.id,
      workspaceId: dto.workspaceId,
      documentId: saved.id,
      fileUrl: dto.fileUrl,
      validateMode,
      templateVersion: template.version,
      sheets: template.sheet_templates.map((sheet, index) => ({ logId: saved.logs[index].id, ...toJobSheet(sheet) })),
      processorMode,
      destinationPath: template.is_convert ? saved.paths.converted : null,
      originDestinationPath: saved.paths.original,
      columnNumber: template.sheet_templates[0]?.sheet_columns.length,
    };
    this.events.publish(buildDocumentEvent(DOCUMENT_EVENT.VALIDATE, user, job, saved.id));
    return { data: { id: saved.id } };
  }

  private async getActiveTemplate(id: number, workspaceId: number): Promise<MaToolTemplate> {
    const template = await this.dataSource
      .createQueryBuilder(MaToolTemplate, 'template')
      .innerJoinAndSelect('template.workspace', 'workspace', 'workspace.is_deleted IS NOT TRUE')
      .leftJoinAndSelect('template.sheet_templates', 'sheet', 'sheet.is_deleted IS NOT TRUE')
      .leftJoinAndSelect('sheet.sheet_columns', 'column', 'column.is_deleted IS NOT TRUE')
      .leftJoinAndSelect('column.validation_rules', 'rule', 'rule.is_deleted IS NOT TRUE')
      .where('template.id = :id', { id })
      .andWhere('template.workspace_id = :workspaceId', { workspaceId })
      .andWhere('template.template_status = :active', { active: MaToolTemplateStatus.ACTIVE })
      .andWhere('template.is_deleted IS NOT TRUE')
      .orderBy({ 'sheet.order': 'ASC', 'column.order': 'ASC', 'rule.id': 'ASC' })
      .getOne();
    if (!template) throw new NotFoundException('Template not found');
    return template;
  }
}
