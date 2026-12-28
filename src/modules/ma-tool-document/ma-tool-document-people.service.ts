import { MaToolTemplateApprover } from '@modules/databases/ma-tool-template-approver.entity';
import { MaToolTemplateOwner } from '@modules/databases/ma-tool-template-owner.entity';
import { MaToolTemplateUploader } from '@modules/databases/ma-tool-template-uploader.entity';
import { MaToolWorkspaceAdmin } from '@modules/databases/ma-tool-workspace-admin.entity';
import { Users } from '@modules/databases/user.entity';
import { Injectable } from '@nestjs/common';
import { DataSource, EntityTarget, In } from 'typeorm';
import { EventUser } from './ma-tool-document-event.helper';

export interface TemplatePeople {
  owners: EventUser[];
  uploaders: EventUser[];
  approvers: EventUser[];
}

type LinkRow = { user_id: number };

// Names behind the user ids on documents and templates. They are information only: they grant no access.
@Injectable()
export class MaToolDocumentPeopleService {
  constructor(private readonly dataSource: DataSource) {}

  async getUsers(ids: Array<number | null | undefined>): Promise<Map<number, EventUser>> {
    const unique = [...new Set(ids.filter((id): id is number => !!id))];
    if (!unique.length) return new Map();
    const users = await this.dataSource.manager.find(Users, {
      where: { id: In(unique) },
      select: { id: true, email: true, username: true },
    });
    return new Map(users.map((user) => [user.id, { id: user.id, email: user.email, username: user.username }]));
  }

  async getTemplatePeople(templateIds: number[]): Promise<Map<number, TemplatePeople>> {
    const [owners, uploaders, approvers] = await Promise.all(
      [MaToolTemplateOwner, MaToolTemplateUploader, MaToolTemplateApprover].map((entity) =>
        this.findLinks(entity, 'template_id', templateIds),
      ),
    );
    return new Map(
      [...new Set(templateIds)].map((id) => [
        id,
        { owners: owners.get(id) ?? [], uploaders: uploaders.get(id) ?? [], approvers: approvers.get(id) ?? [] },
      ]),
    );
  }

  getWorkspaceAdmins(workspaceIds: number[]): Promise<Map<number, EventUser[]>> {
    return this.findLinks(MaToolWorkspaceAdmin, 'workspace_id', workspaceIds);
  }

  private async findLinks(entity: EntityTarget<LinkRow>, parent: string, ids: number[]) {
    const result = new Map<number, EventUser[]>();
    if (!ids.length) return result;
    const links = await this.dataSource.manager.find(entity, {
      where: { [parent]: In([...new Set(ids)]) } as object,
      order: { id: 'ASC' } as object,
    });
    const users = await this.getUsers(links.map((link) => link.user_id));
    for (const link of links) {
      const user = users.get(link.user_id);
      if (user) result.set(link[parent], [...(result.get(link[parent]) ?? []), user]);
    }
    return result;
  }
}
