import { BadRequestException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

export interface UserRef {
  id: number;
  username: string;
  email: string;
}

export interface GroupRef {
  id: number;
  code: string;
  name: string;
  description: string;
}

type Db = DataSource | EntityManager;

const unique = (ids: Array<number | null | undefined>) => [...new Set(ids.filter(Boolean))];

export async function loadUserRefs(db: Db, ids: Array<number | null | undefined>): Promise<Map<number, UserRef>> {
  const wanted = unique(ids);
  if (!wanted.length) return new Map();
  const rows: UserRef[] = await db.query('SELECT id, username, email FROM users WHERE id = ANY($1)', [wanted]);
  return new Map(rows.map((row) => [row.id, row]));
}

export const idAndEmail = (user?: UserRef) => (user ? { id: user.id, email: user.email } : null);

// Link tables that hold the groups named on a record. Groups are roles; they are shown, never used to give access.
export const GROUP_LINK = {
  REPORT: { table: 'ma_tool_cstb_rpt_property_groups', owner: 'report_id' },
  DATA_SERVICE_CENTER: { table: 'ma_tool_data_service_center_group_admins', owner: 'center_id' },
} as const;
export type GroupLink = (typeof GROUP_LINK)[keyof typeof GROUP_LINK];

export async function loadGroups(db: Db, link: GroupLink, ownerIds: number[]): Promise<Map<number, GroupRef[]>> {
  const groups = new Map<number, GroupRef[]>(ownerIds.map((id) => [id, []]));
  if (!ownerIds.length) return groups;
  const rows: Array<GroupRef & { owner_id: number }> = await db.query(
    `SELECT l.${link.owner} AS owner_id, r.id, r.code, r.name, r.description
     FROM ${link.table} l JOIN role r ON r.id = l.role_id AND r.deleted_at IS NULL
     WHERE l.${link.owner} = ANY($1) AND l.deleted_at IS NULL
     ORDER BY r.id`,
    [ownerIds],
  );
  for (const { owner_id, ...group } of rows) groups.get(owner_id).push(group);
  return groups;
}

export async function replaceGroups(manager: EntityManager, link: GroupLink, ownerId: number, roleIds: number[]) {
  const ids = unique(roleIds);
  const found: unknown[] = await manager.query('SELECT id FROM role WHERE id = ANY($1) AND deleted_at IS NULL', [ids]);
  if (found.length !== ids.length) throw new BadRequestException('Unknown group id');
  await manager.query(`DELETE FROM ${link.table} WHERE ${link.owner} = $1`, [ownerId]);
  await manager.query(`INSERT INTO ${link.table} (${link.owner}, role_id) SELECT $1::int, unnest($2::int[])`, [
    ownerId,
    ids,
  ]);
}

// SQL condition: the record behind `alias` names at least one of the groups in `:param`
export const namesGroup = (link: GroupLink, alias: string, param: string) =>
  `EXISTS (SELECT 1 FROM ${link.table} gl WHERE gl.${link.owner} = ${alias}.id
    AND gl.deleted_at IS NULL AND gl.role_id = ANY(:${param}))`;
