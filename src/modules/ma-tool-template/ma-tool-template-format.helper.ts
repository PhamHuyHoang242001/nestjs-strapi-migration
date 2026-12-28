import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { PersonRef, People } from '@modules/ma-tool-workspace/ma-tool-people.service';
import { toUserRef } from '@modules/ma-tool-workspace/ma-tool-workspace-format.helper';
import { TemplateView } from './ma-tool-template-loader.service';

type SheetView = TemplateView['sheet_templates'][number];

const formatSheet = (sheet: SheetView) => ({
  id: sheet.id,
  name: sheet.name,
  order: sheet.order,
  columns: sheet.sheet_columns.map(({ validation_rules, ...column }) => ({
    ...column,
    validation_rules: validation_rules.map((rule) => ({
      id: rule.id,
      value: rule.rule_value,
      config_id: rule.validation_rule_config?.id,
      description: rule.validation_rule_config?.description,
      input_type: rule.validation_rule_config?.input_type,
      key: rule.validation_rule_config?.key,
    })),
  })),
});

export function formatTemplateDetail(view: TemplateView) {
  const {
    template_created_by: createdBy,
    template_updated_by: updatedBy,
    created_at: createdAt,
    updated_at: updatedAt,
    sheet_templates: sheets,
    ...fields
  } = view;
  // The dates are only for the history
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { approved_at, inactivated_at, rejected_at, ...shown } = fields;
  return {
    ...shown,
    sheet_templates: sheets.map(formatSheet),
    createdBy,
    updatedBy: toUserRef(updatedBy),
    createdAt,
    updatedAt,
  };
}

export interface TemplateListExtras {
  workspacePeople?: People<'workspace'>;
  users: Map<number, PersonRef>;
  documentCount: number;
}

// List rows carry sheet names but no columns, and no owners, uploaders or approvers
export function formatTemplateRow(template: MaToolTemplate, extras: TemplateListExtras) {
  const { workspace } = template;
  return {
    id: template.id,
    name: template.name,
    is_convert: template.is_convert,
    description: template.description,
    image_url: template.image_url,
    upload_method: template.upload_method,
    template_status: template.template_status,
    version: template.version,
    workspace: {
      id: workspace.id,
      name: workspace.name,
      fullname: workspace.fullname,
      admins: (extras.workspacePeople?.admins ?? []).map(({ id }) => ({ id, admin: { id } })),
      approvers: extras.workspacePeople?.approvers ?? [],
    },
    sheet_templates: (template.sheet_templates ?? []).map(({ id, name, order }) => ({ id, name, order, columns: [] })),
    document_count: extras.documentCount,
    isBookmark: (template.bookmarks?.length ?? 0) > 0,
    createdBy: toUserRef(extras.users.get(template.template_created_by_id)),
    updatedBy: toUserRef(extras.users.get(template.template_updated_by_id)),
    createdAt: template.created_at,
    updatedAt: template.updated_at,
    // Everyone who sees the row may open it: both come from access to the workspace
    canViewDetail: true,
  };
}
