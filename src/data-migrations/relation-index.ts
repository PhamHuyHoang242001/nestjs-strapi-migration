import { BiHubBiccDepartmentRelationDataMigration } from './relation/bi-hub-bicc-department.data-migration';
import { BiHubDiagnosticReportRelationDataMigration } from './relation/bi-hub-diagnostic-report.data-migration';
import { BiHubDiagnosticHistoryReportRelationDataMigration } from './relation/bi-hub-diagnostic-history-report.data-migration';
import { MaToolWorkspaceRelationDataMigration } from './relation/ma-tool-workspace.data-migration';
import { MaToolWorkspaceHistoryRelationDataMigration } from './relation/ma-tool-workspace-history.data-migration';
import { MaToolWorkspaceBookmarkRelationDataMigration } from './relation/ma-tool-workspace-bookmark.data-migration';
import { DataSelfServeRequestRelationDataMigration } from './relation/data-self-serve-request.data-migration';
import { BiHubDescriptiveReportRelationDataMigration } from './relation/bi-hub-descriptive-report.data-migration';

enum TableName {
  BI_HUB_DESCRIPTIVE_REPORT = 'bi_hub_descriptive_report',
  BI_HUB_BICC_DEPARTMENT = 'bi_hub_bicc_department',
  BI_HUB_DIAGNOSTIC_REPORT = 'bi_hub_diagnostic_report',
  BI_HUB_DIAGNOSTIC_HISTORY_REPORT = 'bi_hub_diagnostic_history_report',
  MA_TOOL_WORKSPACE = 'ma_tool_workspace',
  MA_TOOL_WORKSPACE_HISTORY = 'ma_tool_workspace_history',
  MA_TOOL_WORKSPACE_BOOKMARK = 'ma_tool_workspace_bookmark',
  DATA_SELF_SERVE_REQUEST = 'data_self_serve_request',
}

interface MigrationParams {
  db_host: string;
  db_port: string;
  db_username: string;
  db_name: string;
  db_password: string;
  table_name: string;
}

const main = async () => {
  const args = process.argv.slice(2);
  const params = Object.fromEntries(args.map((arg) => arg.replace(/^--/, '').split('='))) as unknown as MigrationParams;

  if (!params.db_host || !params.db_port || !params.db_username || !params.db_name || !params.db_password) {
    throw new Error('Missing db configuration!');
  }

  if (!params.table_name) {
    throw new Error('Missing table name!');
  }

  switch (params.table_name as TableName) {
    case TableName.BI_HUB_BICC_DEPARTMENT: {
      const script = new BiHubBiccDepartmentRelationDataMigration(params);
      await script.run();
      break;
    }
    case TableName.BI_HUB_DIAGNOSTIC_REPORT: {
      const script = new BiHubDiagnosticReportRelationDataMigration(params);
      await script.run();
      break;
    }
    case TableName.BI_HUB_DIAGNOSTIC_HISTORY_REPORT: {
      const script = new BiHubDiagnosticHistoryReportRelationDataMigration(params);
      await script.run();
      break;
    }
    case TableName.MA_TOOL_WORKSPACE: {
      const script = new MaToolWorkspaceRelationDataMigration(params);
      await script.run();
      break;
    }
    case TableName.MA_TOOL_WORKSPACE_HISTORY: {
      const script = new MaToolWorkspaceHistoryRelationDataMigration(params);
      await script.run();
      break;
    }
    case TableName.MA_TOOL_WORKSPACE_BOOKMARK: {
      const script = new MaToolWorkspaceBookmarkRelationDataMigration(params);
      await script.run();
      break;
    }
    case TableName.DATA_SELF_SERVE_REQUEST: {
      const script = new DataSelfServeRequestRelationDataMigration(params);
      await script.run();
      break;
    }
    case TableName.BI_HUB_DESCRIPTIVE_REPORT: {
      const script = new BiHubDescriptiveReportRelationDataMigration(params);
      await script.run();
      break;
    }
    default:
      throw new Error(`Unknown table name: ${params.table_name}`);
  }
};

void main();

// npm run start:relation-migration -- --table_name=bi_hub_bicc_department --db_host=localhost --db_port=5432 --db_username=postgres --db_name=eda --db_password=123456aA
// npm run start:relation-migration -- --table_name=bi_hub_diagnostic_report --db_host=localhost --db_port=5432 --db_username=postgres --db_name=eda --db_password=123456aA
// npm run start:relation-migration -- --table_name=bi_hub_diagnostic_history_report --db_host=localhost --db_port=5432 --db_username=postgres --db_name=eda --db_password=123456aA
// npm run start:relation-migration -- --table_name=ma_tool_workspace --db_host=localhost --db_port=5432 --db_username=postgres --db_name=eda --db_password=123456aA
// npm run start:relation-migration -- --table_name=ma_tool_workspace_history --db_host=localhost --db_port=5432 --db_username=postgres --db_name=eda --db_password=123456aA
// npm run start:relation-migration -- --table_name=ma_tool_workspace_bookmark --db_host=localhost --db_port=5432 --db_username=postgres --db_name=eda --db_password=123456aA
// npm run start:relation-migration -- --table_name=bi_hub_descriptive_report --db_host=<host> --db_port=<port> --db_username=<user> --db_name=<db> --db_password=<password>
