import { DATA_ACCESS_TABLE } from '@common/enums';

export const REPORT_TABLE = DATA_ACCESS_TABLE.BI_HUB_REPORTS;

export const DESCRIPTIVE_VERB = {
  VIEW: 'bh_report_view',
  CREATE: 'bh_report_create',
  EDIT: 'bh_report_edit',
  DELETE: 'bh_report_delete',
  DOWNLOAD: 'bh_report_download',
} as const;

export const MAX_SUPPORTERS = 10;
export const MAX_LABELS = 5;
export const MAX_TAGS_PER_TYPE = 20;
export const MAX_RATE = 5;

export const EXTERNAL_LINK_TYPES = ['power_bi', 'superset'];
export const ALLOWED_FILE_TYPES = [
  '.xls',
  '.xlsx',
  '.xlsm',
  '.xlsb',
  '.csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pdf',
  'application/pdf',
  '.pptx',
  ...EXTERNAL_LINK_TYPES,
];

// FE sort names -> entity columns; anything else is rejected
export const REPORT_SORT_MAP: Record<string, string> = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  name: 'name',
  order_date: 'order_date',
  due_date: 'due_date',
  sending_date: 'sending_date',
  ending_date: 'ending_date',
  total_view: 'total_view',
  average_ratings: 'average_ratings',
};

// History rows carry no view count of their own
export const HISTORY_SORT_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(REPORT_SORT_MAP).filter(([key]) => key !== 'total_view'),
);
