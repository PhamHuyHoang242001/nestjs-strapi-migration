import type { DataScope } from '@common/authorization/types/data-scope.types';
import { MaToolTemplateStatus, MaToolTemplateType } from '@common/enums/ma-tool.enums';
import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolAccessService } from '@modules/ma-tool-workspace/ma-tool-access.service';
import { MaToolViewer } from '@modules/ma-tool-workspace/ma-tool-route.decorator';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { CreateMaToolTemplateDto, UpdateMaToolTemplateDto } from './dto';
import { resolveChangeGroups } from './ma-tool-template-change-groups.helper';
import { MaToolTemplateCheckService } from './ma-tool-template-check.service';
import { MaToolTemplateLinkService } from './ma-tool-template-link.service';
import { LoggedField, MaToolTemplateHistoryService } from './ma-tool-template-history.service';
import { MaToolTemplateLoaderService, TemplateView } from './ma-tool-template-loader.service';
import { MaToolTemplateEvent, MaToolTemplateNotifierService } from './ma-tool-template-notifier.service';
import {
  assertCreateRules,
  assertImagePath,
  assertPeopleRules,
  assertSheetRules,
  canMoveStatus,
} from './ma-tool-template-rules.helper';
import { MaToolTemplateSheetService } from './ma-tool-template-sheet.service';
import { TEMPLATE_VERB } from './ma-tool-template.constants';
import { MaToolTemplateService } from './ma-tool-template.service';

const { DRAFT, SUBMIT, APPROVAL, REJECTED, ACTIVE, INACTIVE } = MaToolTemplateStatus;

const STATUS_EVENTS: Partial<Record<MaToolTemplateStatus, MaToolTemplateEvent>> = {
  [SUBMIT]: MaToolTemplateEvent.SUBMIT,
  [ACTIVE]: MaToolTemplateEvent.ACTIVATE,
  [INACTIVE]: MaToolTemplateEvent.INACTIVATE,
};

const toDate = (value?: string | null) => (value ? new Date(value) : null);
const idsOf = (users: Array<{ id: number }>) => users.map((user) => user.id);

export interface TemplateActor extends MaToolViewer {
  email: string;
}

@Injectable()
export class MaToolTemplateWriteService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly templates: MaToolTemplateService,
    private readonly loader: MaToolTemplateLoaderService,
    private readonly checks: MaToolTemplateCheckService,
    private readonly sheets: MaToolTemplateSheetService,
    private readonly links: MaToolTemplateLinkService,
    private readonly history: MaToolTemplateHistoryService,
    private readonly notifier: MaToolTemplateNotifierService,
    private readonly access: MaToolAccessService,
  ) {}

  async create(dto: CreateMaToolTemplateDto, actor: TemplateActor) {
    await this.access.assertCanUse(TEMPLATE_VERB.CREATE, dto.workspaceId, actor);
    assertCreateRules(dto);
    const status = dto.status ?? DRAFT;

    const view = await this.dataSource.transaction(async (manager) => {
      const name = await this.checks.assertNameFree(manager, dto.name);
      await this.checks.assertActiveWorkspaces(manager, [dto.workspaceId, ...(dto.exploitWorkspaceIds ?? [])]);
      await this.checks.assertMembers(manager, dto.workspaceId, dto);
      const saved = await manager.save(
        manager.create(MaToolTemplate, {
          name,
          description: dto.description,
          image_url: dto.imageUrl,
          template_type: MaToolTemplateType.MA_TOOL,
          template_status: status,
          workspace_id: dto.workspaceId,
          upload_method: dto.uploadMethod,
          upload_date_frequency: dto.uploadDateFrequency,
          sending_date: toDate(dto.sendingDate),
          ending_date: toDate(dto.endingDate),
          request_active_at: toDate(dto.requestActiveAt),
          is_convert: dto.isConvert,
          is_deleted: false,
          version: status === SUBMIT ? 1 : null,
          template_created_by_id: actor.userId,
          template_updated_by_id: actor.userId,
        }),
      );
      await this.links.savePeople(manager, saved.id, dto);
      await this.links.saveExploits(manager, saved.id, dto.exploitWorkspaceIds ?? [], []);
      await this.sheets.replace(manager, saved.id, dto.sheets);
      const after = await this.loader.load(saved.id, manager);
      await this.history.save(manager, { userId: actor.userId, after });
      return after;
    });

    if (status === SUBMIT) this.notify(MaToolTemplateEvent.SUBMIT, actor, view);
    return { data: { id: view.id, name: view.name } };
  }

  async update(id: number, dto: UpdateMaToolTemplateDto, actor: TemplateActor, scope: DataScope | null) {
    await this.templates.assertAccessible(id, scope);
    if ([APPROVAL, REJECTED].includes(dto.status)) throw new BadRequestException('Invalid template_status');
    if (dto.workspaceId) await this.access.assertCanUse(TEMPLATE_VERB.EDIT, dto.workspaceId, actor);

    const { after, changedGroups } = await this.dataSource.transaction(async (manager) => {
      // Two submits at once would otherwise hand out the same version number
      const lock = { mode: 'pessimistic_write' } as const;
      if (!(await manager.findOne(MaToolTemplate, { where: { id }, select: { id: true }, lock }))) {
        throw new NotFoundException('Template not found');
      }
      const before = await this.loader.load(id, manager);
      if (before.version && (dto.name || dto.workspaceId || dto.uploadMethod)) {
        throw new BadRequestException('Name, workspace and upload method are fixed after the first submit');
      }
      if (dto.status && !canMoveStatus(before.template_status, dto.status)) {
        throw new BadRequestException('Invalid template_status');
      }
      const { columns, fields } = await this.resolveChanges(manager, before, dto);
      await manager.update(MaToolTemplate, id, { ...columns, template_updated_by_id: actor.userId });
      await this.links.savePeople(manager, id, {
        ownerIds: dto.ownerIds,
        uploaderIds: fields.includes('uploaders') ? dto.uploaderIds : undefined,
        approverIds: fields.includes('approvers') ? dto.approverIds : undefined,
      });
      if (dto.exploitWorkspaceIds) {
        await this.links.saveExploits(manager, id, dto.exploitWorkspaceIds, idsOf(before.exploit_workspaces));
      }
      if (dto.sheets?.length) await this.sheets.replace(manager, id, dto.sheets);

      const updated = await this.loader.load(id, manager);
      const groups =
        dto.status === SUBMIT ? resolveChangeGroups(await this.history.findChangeLogs(manager, id), fields) : undefined;
      if (fields.length) await this.history.save(manager, { userId: actor.userId, after: updated, before, fields });
      return { after: updated, changedGroups: groups };
    });

    const event = STATUS_EVENTS[dto.status];
    if (event) this.notify(event, actor, after, changedGroups);
    return { data: { id } };
  }

  // Request fields -> columns to write and the fields the history row names
  private async resolveChanges(manager: EntityManager, before: TemplateView, dto: UpdateMaToolTemplateDto) {
    const columns: Partial<MaToolTemplate> = {};
    const fields: LoggedField[] = [];
    const change = (field: LoggedField, values: Partial<MaToolTemplate> = {}) => {
      Object.assign(columns, values);
      fields.push(field);
    };

    // An empty uploader or approver list is ignored: a template always keeps at least one of each
    const uploaderIds = dto.uploaderIds?.length ? dto.uploaderIds : idsOf(before.uploaders);
    const approverIds = dto.approverIds?.length ? dto.approverIds : idsOf(before.approvers);
    if (dto.uploaderIds?.length || dto.approverIds?.length) assertPeopleRules(uploaderIds, approverIds);
    if (dto.workspaceId) {
      const ownerIds = dto.ownerIds ?? idsOf(before.owners);
      await this.checks.assertMembers(manager, dto.workspaceId, { ownerIds, uploaderIds, approverIds });
    } else {
      await this.checks.assertMembers(manager, before.workspace.id, dto);
    }
    await this.checks.assertActiveWorkspaces(manager, [
      ...(dto.workspaceId ? [dto.workspaceId] : []),
      ...(dto.exploitWorkspaceIds ?? []),
    ]);

    if (dto.approverIds?.length) change('approvers');
    if (dto.uploaderIds?.length) change('uploaders');
    if (dto.name) change('name', { name: await this.checks.assertNameFree(manager, dto.name, before.id) });
    if (dto.uploadMethod) change('upload_method', { upload_method: dto.uploadMethod });
    if (dto.workspaceId) change('workspace', { workspace_id: dto.workspaceId });
    if (typeof dto.description === 'string') change('description', { description: dto.description.trim() });
    if (dto.imageUrl) {
      assertImagePath(dto.imageUrl);
      change('image_url', { image_url: dto.imageUrl });
    }
    if (dto.ownerIds) change('owners');
    if (dto.exploitWorkspaceIds) change('exploit_workspaces');
    if (dto.uploadDateFrequency !== undefined) {
      change('upload_date_frequency', { upload_date_frequency: dto.uploadDateFrequency });
    }
    if (dto.requestActiveAt) change('request_active_at', { request_active_at: toDate(dto.requestActiveAt) });
    if (dto.endingDate !== undefined) change('ending_date', { ending_date: toDate(dto.endingDate) });
    if (dto.sendingDate !== undefined) change('sending_date', { sending_date: toDate(dto.sendingDate) });
    if (dto.sheets?.length) {
      assertSheetRules(dto.sheets);
      change('sheet_templates');
    }
    if (dto.status) change('template_status', { template_status: dto.status });
    if (dto.status === SUBMIT) change('version', { version: (before.version ?? 0) + 1 });
    return { columns, fields };
  }

  private notify(event: MaToolTemplateEvent, actor: TemplateActor, view: TemplateView, changedGroups?: string[]) {
    const sender = { id: actor.userId, email: actor.email };
    this.notifier.send(event, sender, [{ view, activatedAt: view.activated_at, changedGroups }]);
  }
}
