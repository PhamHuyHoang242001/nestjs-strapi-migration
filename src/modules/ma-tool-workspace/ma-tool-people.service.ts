import { MaToolTemplateApprover } from '@modules/databases/ma-tool-template-approver.entity';
import { MaToolTemplateOwner } from '@modules/databases/ma-tool-template-owner.entity';
import { MaToolTemplateUploader } from '@modules/databases/ma-tool-template-uploader.entity';
import { MaToolWorkspaceAdmin } from '@modules/databases/ma-tool-workspace-admin.entity';
import { MaToolWorkspaceAllowedUser } from '@modules/databases/ma-tool-workspace-allowed-user.entity';
import { MaToolWorkspaceApprover } from '@modules/databases/ma-tool-workspace-approver.entity';
import { Users } from '@modules/databases/user.entity';
import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, EntityTarget, In, SelectQueryBuilder } from 'typeorm';
import { PageQuery, pageOf, resolvePage, resolveSort } from './ma-tool-query.helper';
import { USER_SORT_MAP } from './ma-tool-workspace.constants';

export interface PersonRef {
  id: number;
  email: string;
  username: string;
}

const PEOPLE_LINKS = {
  workspace: {
    column: 'workspace_id',
    entities: { admins: MaToolWorkspaceAdmin, allowed_users: MaToolWorkspaceAllowedUser, approvers: MaToolWorkspaceApprover },
  },
  template: {
    column: 'template_id',
    entities: { owners: MaToolTemplateOwner, uploaders: MaToolTemplateUploader, approvers: MaToolTemplateApprover },
  },
} as const;

type Owner = keyof typeof PEOPLE_LINKS;
type Kind<O extends Owner> = Extract<keyof (typeof PEOPLE_LINKS)[O]['entities'], string>;
export type People<O extends Owner> = Record<Kind<O>, PersonRef[]>;
type LinkRow = { user_id: number } & Record<string, unknown>;

// People named on workspaces and templates. The links are information only: they grant no access.
@Injectable()
export class MaToolPeopleService {
  constructor(private readonly dataSource: DataSource) {}

  async getUsers(
    ids: Array<number | null | undefined>,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Map<number, PersonRef>> {
    const unique = [...new Set(ids.filter((id): id is number => !!id))];
    if (!unique.length) return new Map();
    const users = await manager.find(Users, {
      where: { id: In(unique) },
      select: { id: true, email: true, username: true },
    });
    return new Map(users.map(({ id, email, username }) => [id, { id, email, username }]));
  }

  // Every people list of many records; a record without links gets empty lists
  async getPeople<O extends Owner>(
    owner: O,
    recordIds: number[],
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Map<number, People<O>>> {
    if (!recordIds.length) return new Map();
    const { column, entities } = PEOPLE_LINKS[owner];
    const lists = await Promise.all(
      Object.entries(entities).map(async ([kind, entity]) => ({
        kind,
        rows: (await manager.find(entity as EntityTarget<any>, {
          where: { [column]: In(recordIds) },
          order: { id: 'ASC' },
        })) as LinkRow[],
      })),
    );
    const users = await this.getUsers(
      lists.flatMap(({ rows }) => rows.map((row) => row.user_id)),
      manager,
    );
    return new Map(
      recordIds.map((recordId) => [
        recordId,
        Object.fromEntries(
          lists.map(({ kind, rows }) => [
            kind,
            rows
              .filter((row) => row[column] === recordId)
              .map((row) => users.get(row.user_id))
              .filter((user): user is PersonRef => !!user),
          ]),
        ) as People<O>,
      ]),
    );
  }

  async replaceLinks<O extends Owner>(
    manager: EntityManager,
    owner: O,
    kind: Kind<O>,
    recordId: number,
    userIds: number[],
  ): Promise<void> {
    const { column, entities } = PEOPLE_LINKS[owner];
    const entity = (entities as Record<string, EntityTarget<any>>)[kind];
    const unique = [...new Set(userIds)];
    if ((await this.getUsers(unique, manager)).size !== unique.length) throw new BadRequestException('User not found');
    await manager.delete(entity, { [column]: recordId });
    if (unique.length) await manager.insert(entity, unique.map((user_id) => ({ user_id, [column]: recordId })));
  }

  // Paged { id, email } of the users a subquery selects
  async listUsers(userIds: SelectQueryBuilder<any>, query: PageQuery & { keyword?: string }) {
    const paging = resolvePage(query);
    const { column, dir } = resolveSort(query, USER_SORT_MAP);
    const qb = this.dataSource
      .createQueryBuilder(Users, 'u')
      .select(['u.id', 'u.email'])
      .where(`u.id IN (${userIds.getQuery()})`)
      .setParameters(userIds.getParameters());
    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('u.email ILIKE :userKeyword', { userKeyword: `%${keyword}%` });
    const [users, total] = await qb
      .orderBy(`u.${column}`, dir)
      .addOrderBy('u.id', column === 'id' ? dir : 'DESC')
      .skip(paging.offset)
      .take(paging.limit)
      .getManyAndCount();
    return pageOf(users.map(({ id, email }) => ({ id, email })), total, paging);
  }
}
