import { TransformFileAudience, TransformFileModel } from '@common/transform-file';
import { BiHubDescriptiveReport } from '@modules/databases/bi-hub-descriptive-report.entity';
import { BiHubHistoryReport } from '@modules/databases/bi-hub-history-report.entity';
import { buildDescriptiveFileUrl, DescriptiveFileOwner } from './descriptive-transform-file-link.helper';

export interface UserRef {
  id: number;
  email: string;
}

export interface ReportPeople {
  pic: UserRef[];
  admins: UserRef[];
  createdBy: UserRef | null;
  updatedBy: UserRef | null;
}

const pickName = (item?: { id: number; name: string } | null) => (item ? { id: item.id, name: item.name } : null);

function formatFile(
  owner: { id: number; code: string; model: DescriptiveFileOwner },
  file: { url?: string | null; type?: string | null; name?: string | null },
  audience: TransformFileAudience,
) {
  if (!file.url || !file.type) return null;
  const link = (target: TransformFileAudience) =>
    buildDescriptiveFileUrl({ ...owner, fileUrl: file.url, type: file.type, audience: target });
  if (audience === 'user') return { file_url: link('user'), type: file.type };
  return { file_url: link('admin'), type: file.type, name: file.name, user_file_url: link('user') };
}

// Expects `tags`, `ratings` and `favourites` already limited to the viewer by the query
export function formatReport(report: BiHubDescriptiveReport, people: ReportPeople, audience: TransformFileAudience) {
  const file = report.files?.find((item) => item.lastest_version);
  return {
    id: report.id,
    code: report.code,
    name: report.name,
    description: report.description,
    requester: report.requester,
    report_type: report.report_type,
    regular_type: report.regular_type,
    frequency_order_date: report.frequency_order_date,
    progress_status: report.progress_status,
    report_status: report.report_status,
    report_status_active: report.report_status_active,
    order_date: report.order_date,
    due_date: report.due_date,
    sending_date: report.sending_date,
    ending_date: report.ending_date,
    is_sensitive: report.is_sensitive,
    is_change_link: report.is_change_link,
    is_origin: report.is_origin,
    original_report_id: report.original_report_id,
    version: report.version,
    total_view: report.total_view ?? 0,
    average_ratings: Number(report.average_ratings ?? 0),
    bu_name: report.bu_name,
    bicc_department: report.bicc_department
      ? { id: report.bicc_department.id, name: report.bicc_department.name, code: report.bicc_department.code }
      : null,
    division: pickName(report.division),
    center: pickName(report.center),
    department: pickName(report.department),
    dim: report.txt_dim,
    fact: report.txt_fact,
    labels: (report.labels || []).map(pickName),
    tags: (report.tags || []).map(pickName),
    is_favourite: !!report.favourites?.length,
    rate: report.ratings?.[0]?.rate ?? 0,
    file: formatFile(
      { id: report.id, code: report.code, model: TransformFileModel.BI_DESCRIPTIVE_REPORT },
      { url: file?.file_url, type: file?.type, name: file?.file_name },
      audience,
    ),
    ...people,
    created_at: report.created_at,
    updated_at: report.updated_at,
  };
}

export function formatHistory(history: BiHubHistoryReport, updatedBy: UserRef | null, audience: TransformFileAudience) {
  return {
    id: history.id,
    code: history.code,
    name: history.name,
    version: history.version,
    change_log: history.change_log,
    is_change_link: history.is_change_link,
    order_date: history.order_date,
    due_date: history.due_date,
    sending_date: history.sending_date,
    labels: history.labels || [],
    pic: history.pic || [],
    admins: history.admins || [],
    report: { id: history.report_id },
    file: formatFile(
      { id: history.id, code: history.code, model: TransformFileModel.BI_DESCRIPTIVE_HISTORY_REPORT },
      { url: history.report_files_url, type: history.report_files_type, name: history.report_files_name },
      audience,
    ),
    updatedBy,
    created_at: history.created_at,
    updated_at: history.updated_at,
  };
}
