import { MaToolDocument } from '@modules/databases/ma-tool-document.entity';
import { hasValidationErrors, SheetLog } from './ma-tool-document-rules.helper';
import { ValidateMode } from './ma-tool-document.constants';

export interface UserRef {
  id: number;
  email: string;
}

export interface DocumentExtras {
  users: Map<number, UserRef>;
  sheetLogs: SheetLog[];
  template: Record<string, unknown>;
  backDateFile?: { id: number; name: string };
}

const baseName = (value: string | null | undefined) => value?.split(/[\\/]/).pop();
const descriptions = (items: { description?: string }[] | null | undefined) =>
  (items || []).map((item) => item?.description);

export function formatDocument(document: MaToolDocument, extras: DocumentExtras) {
  const { users, sheetLogs } = extras;
  const user = (id: number | null) => users.get(id) ?? null;
  const hasErrors = hasValidationErrors(document.logs, sheetLogs);
  const workspace = document.template?.workspace;

  return {
    id: document.id,
    name: document.document_name,
    back_date_mode: document.back_date_mode,
    back_date_type: document.back_date_type,
    back_date_time: document.back_date_time,
    back_date_file: extras.backDateFile,
    template: {
      ...extras.template,
      workspace: { id: workspace?.id, name: workspace?.name, fullname: workspace?.fullname },
    },
    convert_time: document.convert_time,
    s3_destination_path: document.s3_destination_path,
    s3_upload_status: document.s3_upload_status,
    s3_upload_success: descriptions(document.s3_upload_success),
    s3_upload_failed: descriptions(document.s3_upload_failed),
    sftp_upload_status: document.sftp_upload_status,
    description: document.notes,
    exploit_file_urls: document.exploit_file_urls,
    file_size: document.file_size,
    approved_by: user(document.approved_by_id),
    approved_at: document.approved_at,
    rejection_reason: document.rejection_reason,
    rejected_by: user(document.rejected_by_id),
    rejected_at: document.rejected_at,
    portal_file_name: baseName(document.portal_file_url),
    portal_file_rename: (baseName(document.s3_destination_path) ?? '').replace(/\.[^.]+$/, ''),
    is_reuploaded: document.is_reuploaded,
    validate_mode: document.validate_mode,
    validation_logs: sheetLogs.map(({ sheet_name, logs, total_row, total_column }) => ({
      sheet_name,
      logs,
      total_row,
      total_column,
    })),
    document_status: document.document_status,
    document_created_by: user(document.uploaded_by_id),
    document_updated_by: user(document.document_updated_by_id),
    updated_at: document.updated_at,
    created_at: document.created_at,
    rows: document.rows,
    // An Excel file without errors is still being worked on until its CSV copy is ready
    validation_status:
      !hasErrors && document.convert_status && document.validate_mode === (ValidateMode.EXCEL as string)
        ? document.convert_status
        : document.validation_status,
    logs: document.logs,
    is_exist_validation_log: hasErrors,
  };
}
