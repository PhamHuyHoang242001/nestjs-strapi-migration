import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolPeopleService } from '@modules/ma-tool-workspace/ma-tool-people.service';
import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { UpdateMaToolTemplateDto } from './dto';

type PeopleIds = Pick<UpdateMaToolTemplateDto, 'ownerIds' | 'uploaderIds' | 'approverIds'>;

// Writes the many-to-many links of a template; a list that is not given stays as it is
@Injectable()
export class MaToolTemplateLinkService {
  constructor(private readonly people: MaToolPeopleService) {}

  async savePeople(manager: EntityManager, id: number, { ownerIds, uploaderIds, approverIds }: PeopleIds) {
    if (ownerIds) await this.people.replaceLinks(manager, 'template', 'owners', id, ownerIds);
    if (uploaderIds) await this.people.replaceLinks(manager, 'template', 'uploaders', id, uploaderIds);
    if (approverIds) await this.people.replaceLinks(manager, 'template', 'approvers', id, approverIds);
  }

  saveExploits(manager: EntityManager, id: number, wanted: number[], current: number[]) {
    const relation = manager.createQueryBuilder().relation(MaToolTemplate, 'exploit_workspaces').of(id);
    return relation.addAndRemove([...new Set(wanted)], current);
  }
}
