import { MaToolDocument } from '@modules/databases/ma-tool-document.entity';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UpdateDocumentStatusDto } from './dto';
import { DocumentViewer, MaToolDocumentAccessService } from './ma-tool-document-access.service';
import { buildDocumentEvent, buildNotificationEvent, EventUser, toStorageJob } from './ma-tool-document-event.helper';
import { MaToolDocumentEventService } from './ma-tool-document-event.service';
import { MaToolDocumentPeopleService } from './ma-tool-document-people.service';
import { documentsInScope } from './ma-tool-document-query.helper';
import { canChangeStatus, requiredStatus, verbForStatus } from './ma-tool-document-rules.helper';
import { DOCUMENT_EVENT, DocumentStatus } from './ma-tool-document.constants';
import { MaToolDocumentService } from './ma-tool-document.service';

const { SUBMIT, APPROVAL, REJECTED } = DocumentStatus;

@Injectable()
export class MaToolDocumentStatusService {
  private readonly logger = new Logger(MaToolDocumentStatusService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly access: MaToolDocumentAccessService,
    private readonly documents: MaToolDocumentService,
    private readonly people: MaToolDocumentPeopleService,
    private readonly events: MaToolDocumentEventService,
  ) {}

  // Documents that are out of scope or not in the right state are reported as errors, the rest change
  async updateStatus(dto: UpdateDocumentStatusDto, viewer: DocumentViewer) {
    const { status } = dto;
    const scope = await this.access.resolveWorkspaceScope(viewer, verbForStatus(status));
    const ids = [...new Set(dto.ids)];
    const documents = await documentsInScope(this.dataSource, scope).andWhere('doc.id IN (:...ids)', { ids }).getMany();
    if (!documents.length) {
      const exists = await documentsInScope(this.dataSource, null).andWhere('doc.id IN (:...ids)', { ids }).getExists();
      if (!exists) throw new NotFoundException('Document not found');
    }
    const logs = await this.documents.getSheetLogs(documents);
    const allowed = documents.filter((document) => canChangeStatus(document, logs.get(document.id) ?? [], status));
    const changed = await this.changeStatus(
      allowed.map((document) => document.id),
      dto,
      viewer.userId,
    );

    if (changed.length) {
      // The new status is saved already, so a failure here must not be answered as a failed update
      await this.publishEvents(changed, dto, viewer).catch((error: Error) => {
        this.logger.error(`No ${status} event for documents ${changed.join(', ')}: ${error.message}`);
      });
    }
    const idsError = ids.filter((id) => !changed.includes(id));
    return { data: { success: changed.length, error: idsError.length, idsSuccess: changed, idsError } };
  }

  // The current status is checked again in the UPDATE, so of two people deciding at once only one wins
  private async changeStatus(ids: number[], dto: UpdateDocumentStatusDto, userId: number): Promise<number[]> {
    if (!ids.length) return [];
    const now = new Date();
    const result = await this.dataSource
      .createQueryBuilder()
      .update(MaToolDocument)
      .set({
        document_status: dto.status,
        document_updated_by_id: userId,
        ...(dto.status === APPROVAL ? { approved_by_id: userId, approved_at: now } : {}),
        ...(dto.status === REJECTED
          ? { rejected_by_id: userId, rejected_at: now, rejection_reason: dto.rejectionReason ?? '' }
          : {}),
      })
      .where('id IN (:...ids)', { ids })
      .andWhere('document_status = :from', { from: requiredStatus(dto.status) })
      .returning('id')
      .execute();
    const changed = new Set((result.raw as { id: number }[]).map((row) => row.id));
    return ids.filter((id) => changed.has(id));
  }

  private async publishEvents(ids: number[], dto: UpdateDocumentStatusDto, viewer: DocumentViewer) {
    const user = { id: viewer.userId, email: viewer.email, username: viewer.username };
    const documents = await documentsInScope(this.dataSource, null)
      .addSelect(['template', 'workspace'])
      .leftJoinAndSelect('workspace.s3', 's3')
      .leftJoinAndSelect('template.exploit_workspaces', 'shared', 'shared.is_deleted IS NOT TRUE')
      .leftJoinAndSelect('shared.s3', 'shared_s3')
      .addSelect(['s3.role_arn', 'shared_s3.role_arn'])
      .andWhere('doc.id IN (:...ids)', { ids })
      .getMany();

    if (dto.status === APPROVAL) {
      const job = { user, documentIds: documents.map((document) => document.id), docs: documents.map(toStorageJob) };
      this.events.publish(buildDocumentEvent(DOCUMENT_EVENT.PUSH_TO_STORAGE, user, job));
      return;
    }
    const event = dto.status === SUBMIT ? DOCUMENT_EVENT.SUBMITTED : DOCUMENT_EVENT.REJECTED;
    const notices = await this.buildNotices(documents);
    this.events.publish(buildNotificationEvent(event, user, notices, dto.rejectionReason ?? ''));
  }

  private async buildNotices(documents: MaToolDocument[]) {
    const [templatePeople, admins, users] = await Promise.all([
      this.people.getTemplatePeople(documents.map((document) => document.template_id)),
      this.people.getWorkspaceAdmins(documents.map((document) => document.template.workspace_id)),
      this.people.getUsers(documents.flatMap((doc) => [doc.uploaded_by_id, doc.template.template_created_by_id])),
    ]);
    return documents.map((document) => {
      const { template } = document;
      const people = templatePeople.get(template.id);
      const recipients: (EventUser | undefined)[] = [
        users.get(document.uploaded_by_id),
        users.get(template.template_created_by_id),
        ...(admins.get(template.workspace_id) ?? []),
        ...people.owners,
      ];
      const unique = new Map(recipients.filter((user) => !!user).map((user) => [user.id, user]));
      return {
        documentId: document.id,
        documentName: document.document_name,
        approvers: people.approvers,
        listUser: [...unique.values()],
      };
    });
  }
}
