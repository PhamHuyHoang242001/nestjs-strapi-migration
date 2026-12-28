import { DATA_ACCESS_TABLE } from '@common/enums';

export const WORKSPACE_TABLE = DATA_ACCESS_TABLE.MA_TOOL_WORKSPACES;
export const TEMPLATE_TABLE = DATA_ACCESS_TABLE.MA_TOOL_TEMPLATES;

export const WORKSPACE_VERB = {
  VIEW: 'workspace_view',
  CREATE: 'workspace_create',
  EDIT: 'workspace_edit',
} as const;

// Request sort names -> entity columns
export const WORKSPACE_SORT_MAP: Record<string, string> = {
  id: 'id',
  name: 'name',
  fullname: 'fullname',
  status: 'status',
  workspace_status: 'status',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
};

export const HISTORY_SORT_MAP: Record<string, string> = {
  id: 'id',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
};

export const USER_SORT_MAP: Record<string, string> = { id: 'id', email: 'email', createdAt: 'created_at' };
