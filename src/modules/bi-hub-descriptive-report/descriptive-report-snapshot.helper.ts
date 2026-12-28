import { BiHubDescriptiveReport } from '@modules/databases/bi-hub-descriptive-report.entity';
import { ReportPeople } from './descriptive-report-format.helper';

export type ReportSnapshot = Record<string, unknown>;

export const FILE_CHANGE_KEY = 'report_files';

const pick = <T extends object, K extends keyof T>(item: T | null | undefined, keys: K[]) =>
  item ? Object.fromEntries(keys.map((key) => [key, item[key]])) : null;

// Every field a history entry can report as changed. Keys are the names the old change logs already use.
export function buildSnapshot(report: BiHubDescriptiveReport, people: ReportPeople): ReportSnapshot {
  const file = report.files?.find((item) => item.lastest_version);
  return {
    name: report.name,
    code: report.code,
    description: report.description,
    requester: report.requester,
    report_type: report.report_type,
    regular_type: report.regular_type,
    frequency_order_date: report.frequency_order_date,
    report_status: report.report_status,
    report_status_active: report.report_status_active,
    order_date: report.order_date,
    due_date: report.due_date,
    sending_date: report.sending_date,
    ending_date: report.ending_date,
    is_sensitive: report.is_sensitive,
    txt_dim: report.txt_dim,
    txt_fact: report.txt_fact,
    bu_name: report.bu_name,
    bicc_department: pick(report.bicc_department, ['id', 'name', 'code']),
    division: pick(report.division, ['id', 'name']),
    center: pick(report.center, ['id', 'name']),
    department: pick(report.department, ['id', 'name']),
    labels: [...(report.labels || [])].sort((a, b) => a.id - b.id).map((label) => pick(label, ['id', 'name'])),
    pic: people.pic,
    admins: people.admins,
    [FILE_CHANGE_KEY]: file ? [{ id: file.id, name: file.file_name, type: file.type, file_url: file.file_url }] : [],
  };
}

export function diffSnapshots(before: ReportSnapshot, after: ReportSnapshot): string[] {
  return Object.keys(after).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}

export function buildChangeLog(after: ReportSnapshot, before?: ReportSnapshot, changed: string[] = []) {
  if (!before) return { change_description: 'create_new', old_data: null, new_data: after };
  const only = (snapshot: ReportSnapshot) => Object.fromEntries(changed.map((key) => [key, snapshot[key]]));
  return { change_description: changed, old_data: only(before), new_data: only(after) };
}
