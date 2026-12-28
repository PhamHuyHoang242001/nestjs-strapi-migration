/**
 * Module tree the permission seed attaches to. Parents are listed before their children.
 *
 * `path` is always `/` + code. A Subject Owner receives every verb of the modules whose path starts with the
 * path of the root they own, so a module placed under an owned root hands its verbs to that root's owners.
 */
export interface ModuleSeedItem {
  code: string;
  name: string;
  table_name: string | null;
  parent_code: string | null;
}

export const dataModules: ModuleSeedItem[] = [
  { code: 'view-portal', name: 'Portal', table_name: null, parent_code: null },
  { code: 'ai-app', name: 'AI App', table_name: null, parent_code: null },
  { code: 'ai-app/ode', name: 'ODE', table_name: null, parent_code: 'ai-app' },
  { code: 'data-self-serve', name: 'Data Self Serve', table_name: null, parent_code: null },
  { code: 'data-self-serve/repayment-schedule', name: 'Lịch trả nợ', table_name: null, parent_code: 'data-self-serve' },
  {
    code: 'data-self-serve/card-loan-cir15',
    name: 'Dư nợ thẻ theo thông tư 15',
    table_name: null,
    parent_code: 'data-self-serve',
  },
  { code: 'data-uploader', name: 'Data Uploader', table_name: null, parent_code: null },
  {
    code: 'data-uploader/workspace',
    name: 'Workspace',
    table_name: 'ma_tool_workspaces',
    parent_code: 'data-uploader',
  },
  {
    code: 'data-uploader/workspace/template',
    name: 'Template',
    table_name: 'ma_tool_templates',
    parent_code: 'data-uploader/workspace',
  },
  {
    code: 'data-uploader/workspace/template/document',
    name: 'Document',
    table_name: 'ma_tool_documents',
    parent_code: 'data-uploader/workspace/template',
  },
  { code: 'bi-hub', name: 'BI Hub', table_name: null, parent_code: null },
  {
    code: 'bi-hub/bicc-department',
    name: 'BICC Department',
    table_name: 'bi_hub_bicc_departments',
    parent_code: 'bi-hub',
  },
  {
    code: 'bi-hub/bicc-department/bi-hub-reports',
    name: 'BI Hub Reports',
    table_name: 'bi_hub_reports',
    parent_code: 'bi-hub/bicc-department',
  },
  {
    code: 'bi-hub/bicc-department/bi-diagnostic-report',
    name: 'BI Hub Diagnostic Report',
    table_name: 'bi_hub_diagnostic_reports',
    parent_code: 'bi-hub/bicc-department',
  },
  {
    code: 'bi-hub/bicc-department/project',
    name: 'Project',
    table_name: 'bi_payment_projects',
    parent_code: 'bi-hub/bicc-department',
  },
  {
    code: 'bi-hub/bicc-department/project/project-history',
    name: 'Project History',
    table_name: 'bi_payment_project_histories',
    parent_code: 'bi-hub/bicc-department/project',
  },
  {
    code: 'bi-hub/bicc-department/project/program',
    name: 'Program',
    table_name: 'bi_payment_programs',
    parent_code: 'bi-hub/bicc-department/project',
  },
  {
    code: 'bi-hub/bicc-department/project/program/template',
    name: 'Template',
    table_name: 'bi_payment_templates',
    parent_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bi-hub/bicc-department/project/program/document',
    name: 'Document',
    table_name: 'bi_payment_documents',
    parent_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bi-hub/bicc-department/project/program/other-file',
    name: 'Other File',
    table_name: 'bi_payment_other_files',
    parent_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bi-hub/bicc-department/project/program/program-history',
    name: 'Program History',
    table_name: 'bi_payment_program_histories',
    parent_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bi-hub/bicc-department/project/program/program-log-change',
    name: 'Program Log Change',
    table_name: 'bi_payment_program_log_changes',
    parent_code: 'bi-hub/bicc-department/project/program',
  },
  { code: 'bi-payment', name: 'BI Payment', table_name: null, parent_code: null },
  { code: 'bi-payment/category', name: 'Category', table_name: 'bi_payment_categories', parent_code: 'bi-payment' },
  { code: 'ma-tool', name: 'MA Tool', table_name: null, parent_code: null },
  { code: 'ma-tool/report', name: 'Report', table_name: 'ma_tool_cstb_rpt_properties', parent_code: 'ma-tool' },
  { code: 'ai-asset-hub', name: 'AI Asset Hub', table_name: null, parent_code: null },
  {
    code: 'ai-asset-hub/skill-package',
    name: 'Skill Package',
    table_name: 'skill_packages',
    parent_code: 'ai-asset-hub',
  },
  {
    code: 'ai-asset-hub/prompt-library',
    name: 'Prompt Library',
    table_name: 'prompt_packages',
    parent_code: 'ai-asset-hub',
  },
  {
    code: 'ai-asset-hub/api-catalog',
    name: 'API Catalog',
    table_name: 'api_catalog_packages',
    parent_code: 'ai-asset-hub',
  },
  {
    code: 'ai-asset-hub/ai-coworker',
    name: 'AI Coworker',
    table_name: 'coworker_packages',
    parent_code: 'ai-asset-hub',
  },
  { code: 'data-hub', name: 'Data Hub', table_name: null, parent_code: null },
  { code: 'data-hub/data-service', name: 'Data Service', table_name: null, parent_code: 'data-hub' },
  { code: 'data-hub/logical-term', name: 'Logical Term', table_name: null, parent_code: 'data-hub' },
  { code: 'data-hub/app-consumer', name: 'App Consumer', table_name: null, parent_code: 'data-hub' },
  { code: 'permission', name: 'Quản trị phân quyền', table_name: null, parent_code: null },
  { code: 'permission/role', name: 'Vai trò', table_name: 'role', parent_code: 'permission' },
  { code: 'permission/user', name: 'Người dùng', table_name: 'users', parent_code: 'permission' },
  { code: 'permission/data-access', name: 'Phân quyền dữ liệu', table_name: 'data_access', parent_code: 'permission' },
  { code: 'permission/history', name: 'Lịch sử thay đổi', table_name: 'change_historys', parent_code: 'permission' },
  { code: 'config', name: 'Cấu hình', table_name: null, parent_code: null },
  { code: 'config/data-service-center', name: 'Data Service Center', table_name: null, parent_code: 'config' },
  { code: 'config/data-self-serve', name: 'Data Self Serve', table_name: null, parent_code: 'config' },
  { code: 'config/common-config', name: 'Cấu hình chung', table_name: null, parent_code: 'config' },
  { code: 'config/dh-department', name: 'Phòng ban Data Hub', table_name: null, parent_code: 'config' },
  { code: 'config/s3', name: 'S3', table_name: null, parent_code: 'config' },
  { code: 'config/bicc-department-config', name: 'BICC Department', table_name: null, parent_code: 'config' },
  { code: 'config/service', name: 'Service', table_name: null, parent_code: 'config' },
  { code: 'config/service-token', name: 'Service Token', table_name: 'jwt_tokens', parent_code: 'config' },
  { code: 'config/report', name: 'Báo cáo', table_name: null, parent_code: 'config' },
  { code: 'config/branch', name: 'Chi nhánh', table_name: null, parent_code: 'config' },
];
