import { DATA_ACCESS_TABLE } from '@common/enums';

export const WORKSPACE_TABLE = DATA_ACCESS_TABLE.MA_TOOL_WORKSPACES;

export const DOCUMENT_VERB = {
  VIEW: 'du_document_view',
  UPLOAD: 'du_document_upload',
  APPROVE: 'du_document_approve',
} as const;

// BI Payment files are not Data Uploader documents
export const DOCUMENT_TYPE = 'ma-tool';

export enum DocumentStatus {
  DRAFT = 'draft',
  SUBMIT = 'submit',
  APPROVAL = 'approval',
  REJECTED = 'rejected',
}

export const PROCESSING = 'processing';
// The file worker writes the first spelling; the old schema declares the second
export const VALIDATION_PASSED = ['sucessfully', 'successfully'];

export enum ValidateMode {
  CSV = 'csv',
  EXCEL = 'excel',
}

export enum ProcessorMode {
  VALIDATE = 'validate_document',
  CONVERT_EXCEL_TO_CSV = 'convert_excel_to_csv',
}

export const BACK_DATE_REUPDATE = 'REUPDATE';

export const MAX_STATUS_BATCH = 500;

// Client sort names -> entity columns; anything else is rejected
export const DOCUMENT_SORT_MAP: Record<string, string> = {
  id: 'id',
  createdAt: 'created_at',
  created_at: 'created_at',
  updatedAt: 'updated_at',
  updated_at: 'updated_at',
  name: 'document_name',
  description: 'notes',
  document_status: 'document_status',
  validation_status: 'validation_status',
  s3_upload_status: 's3_upload_status',
  sftp_upload_status: 'sftp_upload_status',
  file_size: 'file_size',
  back_date_mode: 'back_date_mode',
  back_date_type: 'back_date_type',
  back_date_time: 'back_date_time',
  is_reuploaded: 'is_reuploaded',
  approved_at: 'approved_at',
  rejected_at: 'rejected_at',
};

export const DOCUMENT_EVENT = {
  VALIDATE: 'execute_validate_document_ma_tool',
  PUSH_TO_STORAGE: 'push_file_storage_client_ma_tool',
  SUBMITTED: 'submit_document_ma_tool_successfully',
  REJECTED: 'reject_document_ma_tool_successfully',
} as const;
