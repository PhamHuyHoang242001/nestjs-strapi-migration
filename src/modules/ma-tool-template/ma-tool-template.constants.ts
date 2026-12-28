export const TEMPLATE_VERB = {
  VIEW: 'workspace_view',
  CREATE: 'du_template_create',
  EDIT: 'du_template_edit',
  DELETE: 'du_template_delete',
  APPROVE: 'du_template_approve',
} as const;

// Request sort names -> entity columns
export const TEMPLATE_SORT_MAP: Record<string, string> = {
  id: 'id',
  name: 'name',
  description: 'description',
  templateStatus: 'template_status',
  version: 'version',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
};

export const TEMPLATE_HISTORY_SORT_MAP: Record<string, string> = {
  id: 'id',
  version: 'version',
  createdAt: 'created_at',
  updatedAt: 'updated_at',
};
