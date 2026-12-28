import { MaToolTemplateStatus } from '@common/enums/ma-tool.enums';

// Order in which the "template submitted" notification lists what changed
const GROUP_ORDER = ['sheet', 'document_approver_uploader', 'other'] as const;
type ChangeGroup = (typeof GROUP_ORDER)[number];

const IGNORED_FIELDS = ['template_status', 'version'];

function groupOf(field: string): ChangeGroup {
  if (field === 'sheet_templates') return 'sheet';
  if (field === 'approvers' || field === 'uploaders') return 'document_approver_uploader';
  return 'other';
}

type ChangeLog = Record<string, any> | null | undefined;

// What changed since an active template was taken back to draft, plus the fields of the current request.
// `changeLogs` are all history rows of the template, oldest first.
export function resolveChangeGroups(changeLogs: ChangeLog[], currentFields: string[]): ChangeGroup[] {
  const statusOf = (log: ChangeLog, side: 'old_data' | 'new_data') => log?.[side]?.template_status;
  const { ACTIVE, DRAFT } = MaToolTemplateStatus;
  const lastActivation = changeLogs.map((log) => statusOf(log, 'new_data')).lastIndexOf(ACTIVE);
  const draftStart = changeLogs
    .map((log) => statusOf(log, 'old_data') === ACTIVE && statusOf(log, 'new_data') === DRAFT)
    .lastIndexOf(true);
  const cycle = draftStart > lastActivation ? changeLogs.slice(draftStart) : [];
  const fields = [...cycle.flatMap((log) => (log?.change_description as string[]) ?? []), ...currentFields];
  const groups = new Set(fields.filter((field) => !IGNORED_FIELDS.includes(field)).map(groupOf));
  return GROUP_ORDER.filter((group) => groups.has(group));
}
