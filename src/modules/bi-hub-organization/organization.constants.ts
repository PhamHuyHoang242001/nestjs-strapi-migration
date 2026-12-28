import { DATA_ACCESS_TABLE } from '@common/enums';

export const BICC_TABLE = DATA_ACCESS_TABLE.BI_HUB_BICC_DEPARTMENTS;

export const CONFIG_VERB = {
  VIEW: 'bh_bicc_dept_config_view',
  CREATE: 'bh_bicc_dept_config_create',
  EDIT: 'bh_bicc_dept_config_edit',
  DELETE: 'bh_bicc_dept_config_delete',
} as const;

// Verb of the portal: which departments a person can open
export const PORTAL_VIEW = 'bh_bicc_dept_view';

export type UnitLevel = 'division' | 'center' | 'department';

export const UNIT_TABLES: Record<UnitLevel, string> = {
  division: 'bi_hub_divisions',
  center: 'bi_hub_centers',
  department: 'bi_hub_departments',
};

export const UNIT_SORT_MAP = {
  createdAt: 'created_at',
  created_at: 'created_at',
  updatedAt: 'updated_at',
  updated_at: 'updated_at',
  name: 'name',
};

export const BICC_SORT_MAP = { ...UNIT_SORT_MAP, code: 'code' };
