import { MaToolWorkspace, MaToolWorkspaceStatusEnum } from '@modules/databases/ma-tool-workspace.entity';
import { MaToolWorkspaceMemberService } from '@modules/ma-tool-workspace/ma-tool-workspace-member.service';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolTemplateType } from '@common/enums/ma-tool.enums';
import { toSafeName } from './ma-tool-template-rules.helper';

interface NamedPeople {
  ownerIds?: number[];
  uploaderIds?: number[];
  approverIds?: number[];
}

// Checks on template input that need the database
@Injectable()
export class MaToolTemplateCheckService {
  constructor(private readonly members: MaToolWorkspaceMemberService) {}

  async assertNameFree(manager: EntityManager, rawName: string, exceptId = 0): Promise<string> {
    const name = toSafeName(rawName);
    const taken = await manager
      .createQueryBuilder(MaToolTemplate, 'template')
      .where('LOWER(template.name) = LOWER(:name)', { name })
      .andWhere('template.id <> :exceptId', { exceptId })
      .andWhere('template.is_deleted IS NOT TRUE')
      .andWhere('template.template_type = :type', { type: MaToolTemplateType.MA_TOOL })
      .getExists();
    if (taken) throw new BadRequestException('Template name already exists');
    return name;
  }

  async assertActiveWorkspaces(manager: EntityManager, workspaceIds: number[]): Promise<void> {
    const ids = [...new Set(workspaceIds)];
    if (!ids.length) return;
    const found = await manager
      .createQueryBuilder(MaToolWorkspace, 'workspace')
      .where('workspace.id IN (:...ids)', { ids })
      .andWhere('workspace.is_deleted IS NOT TRUE')
      .andWhere('workspace.status = :status', { status: MaToolWorkspaceStatusEnum.ACTIVE })
      .getCount();
    if (found !== ids.length) throw new NotFoundException('Workspace not found');
  }

  async assertMembers(manager: EntityManager, workspaceId: number, people: NamedPeople): Promise<void> {
    for (const field of ['ownerIds', 'approverIds', 'uploaderIds'] as const) {
      if (!(await this.members.areMembers(workspaceId, people[field] ?? [], manager))) {
        throw new BadRequestException(`Invalid ${field}`);
      }
    }
  }
}
