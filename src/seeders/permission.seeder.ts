import { Module } from '@modules/databases/module.entity';
import { Permission } from '@modules/databases/permission.entity';
import { Injectable } from '@nestjs/common';
import { Seeder } from 'nestjs-seeder';
import { DataSource } from 'typeorm';

interface PermissionSeedItem {
  code: string;
  name: string;
  method: string;
  action: string;
  module_code: string;
}

const AI_APP_ODE: PermissionSeedItem[] = [
  { code: 'ai_app_ode_upload', name: 'Upload', method: 'POST', action: 'upload', module_code: 'ai-app/ode' },
];

const VIEW_PORTAL: PermissionSeedItem[] = [
  { code: 'view_portal', name: 'View', method: 'GET', action: 'read', module_code: 'view-portal' },
];

const DATA_SELF_SERVE: PermissionSeedItem[] = [
  {
    code: 'repayment_schedule_create',
    name: 'Tạo',
    method: 'POST',
    action: 'create',
    module_code: 'data-self-serve/repayment-schedule',
  },
  {
    code: 'card_loan_cir15_create',
    name: 'Tạo',
    method: 'POST',
    action: 'create',
    module_code: 'data-self-serve/card-loan-cir15',
  },
];

const DATA_UPLOADER_WORKSPACE: PermissionSeedItem[] = [
  { code: 'workspace_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'data-uploader/workspace' },
  {
    code: 'workspace_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'data-uploader/workspace',
  },
  { code: 'workspace_edit', name: 'Sửa', method: 'PUT', action: 'update', module_code: 'data-uploader/workspace' },
  {
    code: 'du_template_approve',
    name: 'Duyệt Template',
    method: 'PATCH',
    action: 'approve_template',
    module_code: 'data-uploader/workspace',
  },
];

const DATA_UPLOADER_TEMPLATE: PermissionSeedItem[] = [
  {
    code: 'du_template_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'data-uploader/workspace/template',
  },
  {
    code: 'du_template_edit',
    name: 'Sửa',
    method: 'PATCH',
    action: 'update',
    module_code: 'data-uploader/workspace/template',
  },
  {
    code: 'du_template_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'data-uploader/workspace/template',
  },
  {
    code: 'du_document_approve',
    name: 'Duyệt Document',
    method: 'PATCH',
    action: 'approve_document',
    module_code: 'data-uploader/workspace/template',
  },
  {
    code: 'du_document_upload',
    name: 'Tải lên Document',
    method: 'POST',
    action: 'upload_document',
    module_code: 'data-uploader/workspace/template',
  },
  {
    code: 'du_document_view',
    name: 'Xem Document',
    method: 'GET',
    action: 'view_document',
    module_code: 'data-uploader/workspace/template',
  },
];

const BI_HUB_BICC_DEPT: PermissionSeedItem[] = [
  { code: 'bh_bicc_dept_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'bi-hub/bicc-department' },
  {
    code: 'bh_bicc_dept_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'bi-hub/bicc-department',
  },
  { code: 'bh_bicc_dept_edit', name: 'Sửa', method: 'PUT', action: 'update', module_code: 'bi-hub/bicc-department' },
  {
    code: 'bh_bicc_dept_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'bi-hub/bicc-department',
  },
  {
    code: 'bp_project_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create_project',
    module_code: 'bi-hub/bicc-department',
  },
];

const BI_HUB_REPORTS: PermissionSeedItem[] = [
  {
    code: 'bh_report_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'bi-hub/bicc-department/bi-hub-reports',
  },
  {
    code: 'bh_report_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'bi-hub/bicc-department/bi-hub-reports',
  },
  {
    code: 'bh_report_edit',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'bi-hub/bicc-department/bi-hub-reports',
  },
  {
    code: 'bh_report_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'bi-hub/bicc-department/bi-hub-reports',
  },
  {
    code: 'bh_report_download',
    name: 'Tải xuống',
    method: 'GET',
    action: 'download',
    module_code: 'bi-hub/bicc-department/bi-hub-reports',
  },
];

const BI_HUB_DIAG_REPORT: PermissionSeedItem[] = [
  {
    code: 'bh_diag_report_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'bi-hub/bicc-department/bi-diagnostic-report',
  },
  {
    code: 'bh_diag_report_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'bi-hub/bicc-department/bi-diagnostic-report',
  },
  {
    code: 'bh_diag_report_edit',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'bi-hub/bicc-department/bi-diagnostic-report',
  },
  {
    code: 'bh_diag_report_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'bi-hub/bicc-department/bi-diagnostic-report',
  },
  {
    code: 'bh_diag_report_download',
    name: 'Tải xuống',
    method: 'GET',
    action: 'download',
    module_code: 'bi-hub/bicc-department/bi-diagnostic-report',
  },
];

const DATA_SERVICE_CENTER: PermissionSeedItem[] = [
  {
    code: 'data_service_center_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'config/data-service-center',
  },
  {
    code: 'data_service_center_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'config/data-service-center',
  },
  {
    code: 'data_service_center_edit',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'config/data-service-center',
  },
  {
    code: 'data_service_center_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'config/data-service-center',
  },
];

const CONFIG_DATA_SELF_SERVE: PermissionSeedItem[] = [
  {
    code: 'config_data_self_serve_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'config/data-self-serve',
  },
  {
    code: 'config_data_self_serve_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'config/data-self-serve',
  },
  {
    code: 'config_data_self_serve_edit',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'config/data-self-serve',
  },
  {
    code: 'config_data_self_serve_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'config/data-self-serve',
  },
];

const CONFIG_COMMON_CONFIG: PermissionSeedItem[] = [
  {
    code: 'config_common_config_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'config/common-config',
  },
  {
    code: 'config_common_config_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'config/common-config',
  },
  {
    code: 'config_common_config_edit',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'config/common-config',
  },
  {
    code: 'config_common_config_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'config/common-config',
  },
];

const CONFIG_DH_DEPARTMENT_CONFIG: PermissionSeedItem[] = [
  {
    code: 'config_dh_department_config_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'config/dh-department',
  },
  {
    code: 'config_dh_department_config_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'config/dh-department',
  },
  {
    code: 'config_dh_department_config_edit',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'config/dh-department',
  },
  {
    code: 'config_dh_department_config_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'config/dh-department',
  },
];

const PERM_ROLE: PermissionSeedItem[] = [
  { code: 'perm_role_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'permission/role' },
  { code: 'perm_role_create', name: 'Tạo mới', method: 'POST', action: 'create', module_code: 'permission/role' },
  { code: 'perm_role_update', name: 'Chỉnh sửa', method: 'PUT', action: 'update', module_code: 'permission/role' },
  { code: 'perm_role_delete', name: 'Xóa', method: 'DELETE', action: 'delete', module_code: 'permission/role' },
];

const PERM_USER: PermissionSeedItem[] = [
  { code: 'perm_user_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'permission/user' },
];

const PERM_DATA_ACCESS: PermissionSeedItem[] = [
  { code: 'perm_data_access_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'permission/data-access' },
  {
    code: 'perm_data_access_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'permission/data-access',
  },
  {
    code: 'perm_data_access_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'permission/data-access',
  },
];

const PERM_HISTORY: PermissionSeedItem[] = [
  { code: 'perm_history_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'permission/history' },
];

const PERM_S3: PermissionSeedItem[] = [
  { code: 'perm_s3_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'config/s3' },
  { code: 'perm_s3_create', name: 'Tạo mới', method: 'POST', action: 'create', module_code: 'config/s3' },
  { code: 'perm_s3_update', name: 'Cập nhập', method: 'PATCH', action: 'update', module_code: 'config/s3' },
  { code: 'perm_s3_delete', name: 'Xóa', method: 'DELETE', action: 'delete', module_code: 'config/s3' },
];

const BI_HUB_BICC_DEPT_CONFIG: PermissionSeedItem[] = [
  {
    code: 'bh_bicc_dept_config_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'config/bicc-department-config',
  },
  {
    code: 'bh_bicc_dept_config_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'config/bicc-department-config',
  },
  {
    code: 'bh_bicc_dept_config_edit',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'config/bicc-department-config',
  },
  {
    code: 'bh_bicc_dept_config_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'config/bicc-department-config',
  },
];

const PERM_SERVICE_CONFIG: PermissionSeedItem[] = [
  { code: 'perm_service_config_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'config/service' },
  {
    code: 'perm_service_config_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'config/service',
  },
  {
    code: 'perm_service_config_update',
    name: 'Cập nhập',
    method: 'PATCH',
    action: 'update',
    module_code: 'config/service',
  },
  {
    code: 'perm_service_config_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'config/service',
  },
];

const PERM_SERVICE_TOKEN_CONFIG: PermissionSeedItem[] = [
  {
    code: 'perm_service_token_config_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'config/service-token',
  },
  {
    code: 'perm_service_token_config_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'config/service-token',
  },
  {
    code: 'perm_service_token_config_update',
    name: 'Cập nhập',
    method: 'PATCH',
    action: 'update',
    module_code: 'config/service-token',
  },
  {
    code: 'perm_service_token_config_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'config/service-token',
  },
];

const PERM_REPORT_CONFIG: PermissionSeedItem[] = [
  { code: 'perm_report_config_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'config/report' },
];

const PERM_BRANCH_CONFIG: PermissionSeedItem[] = [
  { code: 'perm_branch_config_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'config/branch' },
  {
    code: 'perm_branch_config_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'config/branch',
  },
  {
    code: 'perm_branch_config_update',
    name: 'Cập nhập',
    method: 'PATCH',
    action: 'update',
    module_code: 'config/branch',
  },
  { code: 'perm_branch_config_delete', name: 'Xóa', method: 'DELETE', action: 'delete', module_code: 'config/branch' },
];

const PERM_REPORT: PermissionSeedItem[] = [
  { code: 'perm_report_view', name: 'Xem', method: 'GET', action: 'read', module_code: 'ma-tool/report' },
];

const BI_PAYMENT_PROJECT: PermissionSeedItem[] = [
  {
    code: 'bp_project_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'bi-hub/bicc-department/project',
  },
  {
    code: 'bp_project_update',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'bi-hub/bicc-department/project',
  },
  {
    code: 'bp_project_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'bi-hub/bicc-department/project',
  },
  {
    code: 'bp_program_create',
    name: 'Tạo mới program',
    method: 'POST',
    action: 'create_program',
    module_code: 'bi-hub/bicc-department/project',
  },
  {
    code: 'bp_program_content_view',
    name: 'View All Program',
    method: 'GET',
    action: 'content_view',
    module_code: 'bi-hub/bicc-department/project',
  },
];

const BI_PAYMENT_PROGRAM: PermissionSeedItem[] = [
  {
    code: 'bp_program_view',
    name: 'Xem',
    method: 'GET',
    action: 'read',
    module_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bp_program_update',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bp_program_delete',
    name: 'Xóa',
    method: 'DELETE',
    action: 'delete',
    module_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bp_program_upload_all',
    name: 'Upload all',
    method: 'POST',
    action: 'upload_all',
    module_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bp_program_upload_recon',
    name: 'Upload tra soát',
    method: 'POST',
    action: 'upload_recon',
    module_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bp_program_approve',
    name: 'Approve',
    method: 'PATCH',
    action: 'approve_checklist',
    module_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bp_program_confirm',
    name: 'Confirm',
    method: 'PATCH',
    action: 'confirm',
    module_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bp_template_create',
    name: 'Tạo mới template',
    method: 'POST',
    action: 'create_template',
    module_code: 'bi-hub/bicc-department/project/program',
  },
  {
    code: 'bp_template_delete',
    name: 'Xóa template',
    method: 'DELETE',
    action: 'delete_template',
    module_code: 'bi-hub/bicc-department/project/program',
  },
];

const AI_HUB_SKILL_PACKAGE: PermissionSeedItem[] = [
  {
    code: 'ai_hub_skill_package_download',
    name: 'Download',
    method: 'GET',
    action: 'download',
    module_code: 'ai-asset-hub/skill-package',
  },
  {
    code: 'ai_hub_skill_package_upload',
    name: 'Upload',
    method: 'POST',
    action: 'upload',
    module_code: 'ai-asset-hub/skill-package',
  },
  {
    code: 'ai_hub_skill_package_approve',
    name: 'Approve',
    method: 'POST',
    action: 'approve',
    module_code: 'ai-asset-hub/skill-package',
  },
  // {
  //   code: 'ai_hub_skill_package_delete',
  //   name: 'Delete',
  //   method: 'DELETE',
  //   action: 'delete',
  //   module_code: 'ai-asset-hub/skill-package',
  // },
];

const AI_HUB_PROMPT_LIBRARY: PermissionSeedItem[] = [
  {
    code: 'ai_hub_prompt_library_upload',
    name: 'Upload',
    method: 'POST',
    action: 'upload',
    module_code: 'ai-asset-hub/prompt-library',
  },
  {
    code: 'ai_hub_prompt_library_approve',
    name: 'Approve',
    method: 'POST',
    action: 'approve',
    module_code: 'ai-asset-hub/prompt-library',
  },
  // {
  //   code: 'ai_hub_prompt_library_delete',
  //   name: 'Delete',
  //   method: 'DELETE',
  //   action: 'delete',
  //   module_code: 'ai-asset-hub/prompt-library',
  // },
];

const AI_HUB_API_CATALOG: PermissionSeedItem[] = [
  {
    code: 'ai_hub_api_catalog_upload',
    name: 'Upload',
    method: 'POST',
    action: 'upload',
    module_code: 'ai-asset-hub/api-catalog',
  },
  {
    code: 'ai_hub_api_catalog_approve',
    name: 'Approve',
    method: 'POST',
    action: 'approve',
    module_code: 'ai-asset-hub/api-catalog',
  },
  // {
  //   code: 'ai_hub_api_catalog_delete',
  //   name: 'Delete',
  //   method: 'DELETE',
  //   action: 'delete',
  //   module_code: 'ai-asset-hub/api-catalog',
  // },
];

const AI_HUB_AI_COWORKER: PermissionSeedItem[] = [
  {
    code: 'ai_hub_coworker_upload',
    name: 'Upload',
    method: 'POST',
    action: 'upload',
    module_code: 'ai-asset-hub/ai-coworker',
  },
  {
    code: 'ai_hub_coworker_approve',
    name: 'Approve',
    method: 'POST',
    action: 'approve',
    module_code: 'ai-asset-hub/ai-coworker',
  },
  // {
  //   code: 'ai_hub_coworker_delete',
  //   name: 'Delete',
  //   method: 'DELETE',
  //   action: 'delete',
  //   module_code: 'ai-asset-hub/ai-coworker',
  // },
];

const DATA_HUB_DATA_SERVICE: PermissionSeedItem[] = [
  {
    code: 'dh_data_service_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'data-hub/data-service',
  },
  {
    code: 'dh_data_service_update',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'data-hub/data-service',
  },
];

const DATA_HUB_DATA_TERM: PermissionSeedItem[] = [
  {
    code: 'dh_logical_term_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'data-hub/logical-term',
  },
  {
    code: 'dh_logical_term_update',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'data-hub/logical-term',
  },
];

const DATA_HUB_APP_CONSUMER: PermissionSeedItem[] = [
  {
    code: 'dh_app_consumer_create',
    name: 'Tạo mới',
    method: 'POST',
    action: 'create',
    module_code: 'data-hub/app-consumer',
  },
  {
    code: 'dh_app_consumer_update',
    name: 'Sửa',
    method: 'PUT',
    action: 'update',
    module_code: 'data-hub/app-consumer',
  },
];

export const dataPermissions: PermissionSeedItem[] = [
  ...VIEW_PORTAL,
  ...AI_APP_ODE,
  ...DATA_SELF_SERVE,
  ...DATA_UPLOADER_WORKSPACE,
  ...DATA_UPLOADER_TEMPLATE,
  ...BI_HUB_BICC_DEPT,
  ...BI_HUB_REPORTS,
  ...BI_HUB_DIAG_REPORT,
  ...BI_PAYMENT_PROJECT,
  ...BI_PAYMENT_PROGRAM,
  ...PERM_ROLE,
  ...PERM_USER,
  ...DATA_SERVICE_CENTER,
  ...PERM_DATA_ACCESS,
  ...PERM_HISTORY,
  ...PERM_S3,
  ...BI_HUB_BICC_DEPT_CONFIG,
  ...CONFIG_DATA_SELF_SERVE,
  ...PERM_SERVICE_CONFIG,
  ...PERM_REPORT_CONFIG,
  ...PERM_BRANCH_CONFIG,
  ...PERM_SERVICE_TOKEN_CONFIG,
  ...CONFIG_COMMON_CONFIG,
  ...CONFIG_DH_DEPARTMENT_CONFIG,
  ...PERM_REPORT,
  ...AI_HUB_SKILL_PACKAGE,
  ...AI_HUB_PROMPT_LIBRARY,
  ...AI_HUB_API_CATALOG,
  ...AI_HUB_AI_COWORKER,
  ...DATA_HUB_DATA_SERVICE,
  ...DATA_HUB_DATA_TERM,
  ...DATA_HUB_APP_CONSUMER,
];

@Injectable()
export class PermissionSeeder implements Seeder {
  constructor(private connection: DataSource) {}

  private dataRef: number[] = [];

  async seed(): Promise<void> {
    const permissionRepo = this.connection.getRepository(Permission);
    const moduleRepo = this.connection.getRepository(Module);

    const existingPermissions = await permissionRepo.find({ select: ['code'] });
    const existingCodes = new Set(existingPermissions.map((p) => p.code));

    const allModules = await moduleRepo.find({ select: ['id', 'code'] });
    const moduleMap = allModules.reduce(
      (map, mod) => {
        map[mod.code] = mod.id;
        return map;
      },
      {} as Record<string, number>,
    );

    const newPermissionsData = dataPermissions.filter((item) => !existingCodes.has(item.code));

    if (newPermissionsData.length === 0) {
      console.log(`✅ Đã thêm mới ${this.dataRef.length} permissions.`);
      return;
    }

    const permissionsToSave = newPermissionsData.map((item) => {
      const moduleId = moduleMap[item.module_code];
      return permissionRepo.create({
        code: item.code,
        name: item.name,
        method: item.method,
        action: item.action,
        module_id: moduleId,
      });
    });

    const savedPermissions = await permissionRepo.save(permissionsToSave);
    this.dataRef = savedPermissions.map((p) => p.id);

    console.log(`✅ Đã thêm mới ${this.dataRef.length} permissions.`);
  }

  async drop(): Promise<void> {
    if (!this.dataRef.length) return;

    await this.connection
      .createQueryBuilder()
      .delete()
      .from(Permission)
      .where('id IN (:...ids)', { ids: this.dataRef })
      .execute();

    this.dataRef = [];
    console.log('🗑️ Dropped permissions successfully.');
  }
}
