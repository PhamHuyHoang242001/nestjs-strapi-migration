import { EventData, EventObjectType } from '@common/event-source';
import { TopicName } from '@common/consumer';
import { MaToolDocument } from '@modules/databases/ma-tool-document.entity';
import { MaToolS3 } from '@modules/databases/ma-tool-s3.entity';
import { MaToolSheetTemplate } from '@modules/databases/ma-tool-sheet-template.entity';
import { MaToolWorkspace, MaToolWorkspaceStorageTypeEnum } from '@modules/databases/ma-tool-workspace.entity';
import { randomUUID } from 'crypto';
import { UserRef } from './ma-tool-document-format.helper';

export interface EventUser extends UserRef {
  username?: string;
}

export interface DocumentNotice {
  documentId: number;
  documentName: string;
  approvers: EventUser[];
  listUser: EventUser[];
}

const DOCUMENT_OBJECT = 'ma_tool_document' as EventObjectType;

// The notification service prints the name of the person who acted
class NotificationEventData extends EventData {
  subject: { id: string; type: EventObjectType; name: string };

  transform() {
    return { ...super.transform(), subject: this.subject };
  }
}

export function buildDocumentEvent(event: string, user: EventUser, data: unknown, documentId?: number): EventData {
  return new EventData({
    id: documentId ? `${documentId}` : randomUUID(),
    topic: TopicName.DATA_VALIDATOR,
    event,
    key: `${documentId ?? user.id}`,
    pr_obj: { id: `${user.id}`, type: EventObjectType.USER, data: user },
    di_obj: { id: documentId ? `${documentId}` : randomUUID(), type: DOCUMENT_OBJECT, data },
  });
}

export function buildNotificationEvent(event: string, user: EventUser, notices: DocumentNotice[], reason: string) {
  // Vietnam time, whatever the server runs in
  const local = new Date(Date.now() + 7 * 3600 * 1000).toISOString();
  const date = `${local.slice(11, 16)} ${local.slice(8, 10)}/${local.slice(5, 7)}/${local.slice(0, 4)}`;
  const eventData = new NotificationEventData({
    id: randomUUID(),
    topic: TopicName.NOTIFICATION,
    event,
    key: `${user.id}`,
    pr_obj: {
      id: `${user.id}`,
      type: EventObjectType.USER,
      data: notices.map((notice) => ({ user, reason, ...notice })),
    },
    di_obj: {
      id: randomUUID(),
      type: DOCUMENT_OBJECT,
      data: notices.map((notice) => ({ id: notice.documentId, name: notice.documentName, date })),
    },
  });
  eventData.subject = { id: `${user.id}`, type: EventObjectType.USER, name: user.email?.split('@')[0] };
  return eventData;
}

export function toJobSheet(sheet: MaToolSheetTemplate) {
  return {
    id: sheet.id,
    name: sheet.name,
    order: sheet.order,
    columns: (sheet.sheet_columns || []).map((column) => ({
      id: column.id,
      name: column.name,
      order: column.order,
      type: column.type,
      is_require: column.is_require,
      is_unique: column.is_unique,
      is_composite_unique: column.is_composite_unique,
      // Each rule is one { key: value } pair; the worker expects them merged
      validation_rules: (column.validation_rules || []).reduce<Record<string, unknown>>(
        (merged, rule) => ({ ...merged, ...(rule.rule_value as object) }),
        {},
      ),
    })),
  };
}

// Where an approved document must be copied: the owner workspace plus every workspace the template is shared with
export function toStorageJob(document: MaToolDocument) {
  const { template } = document;
  const shared = (template.exploit_workspaces || []).filter((workspace) => workspace.storage_type);
  const targets: MaToolWorkspace[] = [template.workspace, ...shared];
  const usesS3 = (workspace: MaToolWorkspace) => workspace.storage_type === MaToolWorkspaceStorageTypeEnum.S3;
  return {
    id: document.id,
    storage_client_destination_path: document.s3_destination_path,
    portal_file_url: document.portal_file_url,
    s3_portal_destination_path: template.is_convert
      ? document.converted_s3_destination_path
      : document.s3_portal_destination_path || document.s3_destination_path,
    file_size: document.file_size,
    document_type: document.document_type,
    listS3: targets.filter((workspace) => usesS3(workspace) && workspace.s3).map((workspace) => toJobS3(workspace.s3)),
    templateId: template.id,
    templateName: template.name,
    storage_client: [
      ...new Set(
        targets.map((workspace) =>
          usesS3(workspace) ? MaToolWorkspaceStorageTypeEnum.S3 : MaToolWorkspaceStorageTypeEnum.SFTP,
        ),
      ),
    ],
  };
}

function toJobS3(s3: MaToolS3) {
  return {
    id: s3.id,
    bucket_name: s3.bucket_name,
    endpoint: s3.endpoint_url,
    role_arn: s3.role_arn,
    region: s3.aws_region,
    description: s3.description,
    prefix: s3.prefix,
  };
}
