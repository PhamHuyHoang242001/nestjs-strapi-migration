import type { DataScope } from '@common/authorization/types/data-scope.types';
import { MaToolTemplateStatus } from '@common/enums/ma-tool.enums';
import { MaToolTemplate } from '@modules/databases/ma-tool-template.entity';
import { MaToolAccessService } from '@modules/ma-tool-workspace/ma-tool-access.service';
import { parseIds } from '@modules/ma-tool-workspace/ma-tool-query.helper';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { BulkUpdateMaToolTemplateStatusDto, UpdateMaToolTemplateStatusDto } from './dto';
import { MaToolTemplateHistoryService } from './ma-tool-template-history.service';
import { MaToolTemplateLoaderService, TemplateView } from './ma-tool-template-loader.service';
import { MaToolTemplateEvent, MaToolTemplateNotifierService } from './ma-tool-template-notifier.service';
import { reachableTemplates } from './ma-tool-template-query.helper';
import { canMoveStatus, DELETABLE_STATUSES, isDue } from './ma-tool-template-rules.helper';
import { TemplateActor } from './ma-tool-template-write.service';
import { TEMPLATE_VERB } from './ma-tool-template.constants';
import { MaToolTemplateService } from './ma-tool-template.service';

const { SUBMIT, APPROVAL, REJECTED, ACTIVE } = MaToolTemplateStatus;

interface StatusChange {
  view: TemplateView;
  event: MaToolTemplateEvent;
}

// Approve, reject, activate, inactivate and delete
@Injectable()
export class MaToolTemplateStatusService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly templates: MaToolTemplateService,
    private readonly loader: MaToolTemplateLoaderService,
    private readonly history: MaToolTemplateHistoryService,
    private readonly notifier: MaToolTemplateNotifierService,
    private readonly access: MaToolAccessService,
  ) {}

  // The route lets in approvers and editors; the requested status decides which of the two verbs is needed
  async updateStatus(id: number, dto: UpdateMaToolTemplateStatusDto, actor: TemplateActor) {
    await this.templates.assertAccessible(id, null);
    const { workspace } = await this.loader.load(id);
    const verb = [APPROVAL, REJECTED].includes(dto.status) ? TEMPLATE_VERB.APPROVE : TEMPLATE_VERB.EDIT;
    await this.access.assertCanUse(verb, workspace.id, actor);

    const change = await this.dataSource.transaction(async (manager) => {
      const [locked] = await this.lock(manager, [id]);
      if (!locked || !canMoveStatus(locked.template_status, dto.status)) throw new BadRequestException('Invalid status');
      return this.move(manager, id, dto, actor.userId);
    });
    this.notify(actor, [change], dto);
    return { data: null };
  }

  // Templates that are missing, out of scope or not waiting for approval are counted as errors
  async bulkUpdateStatus(dto: BulkUpdateMaToolTemplateStatusDto, actor: TemplateActor, scope: DataScope | null) {
    const ids = [...new Set(dto.ids)];
    const changes = await this.dataSource.transaction(async (manager) => {
      const reachable = await this.findReachableIds(manager, ids, scope);
      const waiting = (await this.lock(manager, reachable)).filter((item) => item.template_status === SUBMIT);
      const done: StatusChange[] = [];
      for (const { id } of waiting) done.push(await this.move(manager, id, dto, actor.userId));
      return done;
    });
    this.notify(actor, changes, dto);
    return { data: { success: changes.length, error: ids.length - changes.length } };
  }

  async deleteOne(id: number, actor: TemplateActor, scope: DataScope | null) {
    await this.templates.assertAccessible(id, scope);
    const view = await this.dataSource.transaction(async (manager) => {
      const [locked] = await this.lock(manager, [id]);
      if (!locked || !DELETABLE_STATUSES.includes(locked.template_status)) {
        throw new ForbiddenException('Only draft, rejected or inactive templates can be deleted');
      }
      const loaded = await this.loader.load(id, manager);
      if (loaded.document_count) throw new ForbiddenException('Template is in use');
      await this.softDelete(manager, [id], actor.userId);
      return loaded;
    });
    this.notifyDeleted(actor, [view]);
    return { data: null };
  }

  // One template in a status that cannot be deleted refuses the whole request;
  // templates that are missing, out of scope or have documents are only counted as errors.
  async deleteMany(rawIds: string, actor: TemplateActor, scope: DataScope | null) {
    const ids = parseIds(rawIds);
    if (!ids.length) throw new BadRequestException('Invalid IDs');
    const views = await this.dataSource.transaction(async (manager) => {
      const templates = await this.lock(manager, await this.findReachableIds(manager, ids, scope));
      if (templates.some((template) => !DELETABLE_STATUSES.includes(template.template_status))) {
        throw new BadRequestException('Only draft, rejected or inactive templates can be deleted');
      }
      const reachable = templates.map((template) => template.id);
      const documents = await this.loader.countDocuments(reachable, manager, { withDrafts: true });
      const deletable = reachable.filter((id) => !documents.get(id));
      const loaded: TemplateView[] = [];
      for (const id of deletable) loaded.push(await this.loader.load(id, manager));
      if (deletable.length) await this.softDelete(manager, deletable, actor.userId);
      return loaded;
    });
    this.notifyDeleted(actor, views);
    return { data: { success: views.length, error: ids.length - views.length } };
  }

  // Writes the new status and its history row. An approval whose start day has come goes on to active at once.
  private async move(
    manager: EntityManager,
    id: number,
    dto: UpdateMaToolTemplateStatusDto,
    userId: number,
  ): Promise<StatusChange> {
    const { status } = dto;
    const now = new Date();
    const activatedAt = dto.activatedAt ? new Date(dto.activatedAt) : now;
    const columns: Partial<MaToolTemplate> = { template_status: status, template_updated_by_id: userId };
    let event = MaToolTemplateEvent.INACTIVATE;
    if (status === APPROVAL) {
      event = MaToolTemplateEvent.APPROVE;
      Object.assign(columns, { approved_by_id: userId, approved_at: now });
      Object.assign(columns, { activated_by_id: userId, activated_at: activatedAt });
    } else if (status === REJECTED) {
      event = MaToolTemplateEvent.REJECT;
      Object.assign(columns, { rejected_by_id: userId, rejected_at: now, reason: dto.reason });
    } else if (status === ACTIVE) {
      event = MaToolTemplateEvent.ACTIVATE;
      Object.assign(columns, { activated_by_id: userId, activated_at: activatedAt });
    } else {
      const inactivatedAt = dto.inactivatedAt ? new Date(dto.inactivatedAt) : now;
      Object.assign(columns, { inactivated_by_id: userId, inactivated_at: inactivatedAt });
    }

    let view = await this.write(manager, id, columns, userId);
    if (status === APPROVAL && isDue(activatedAt)) {
      event = MaToolTemplateEvent.ACTIVATE;
      view = await this.write(manager, id, { template_status: ACTIVE }, userId);
    }
    return { view, event };
  }

  private async write(manager: EntityManager, id: number, columns: Partial<MaToolTemplate>, userId: number) {
    const before = await this.loader.load(id, manager);
    await manager.update(MaToolTemplate, id, columns);
    const after = await this.loader.load(id, manager);
    await this.history.save(manager, { userId, before, after, fields: ['template_status'] });
    return after;
  }

  // Locks in id order, so two bulk requests cannot wait for each other
  private async lock(manager: EntityManager, ids: number[]) {
    if (!ids.length) return [];
    return manager.find(MaToolTemplate, {
      where: { id: In(ids) },
      select: { id: true, template_status: true },
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
  }

  private async findReachableIds(manager: EntityManager, ids: number[], scope: DataScope | null) {
    const templates = await reachableTemplates(manager, scope)
      .select('template.id')
      .andWhere('template.id IN (:...ids)', { ids })
      .getMany();
    return templates.map((template) => template.id);
  }

  // Both columns: some readers check is_deleted, others deleted_at
  private softDelete(manager: EntityManager, ids: number[], userId: number) {
    const columns = { is_deleted: true, deleted_at: new Date(), template_updated_by_id: userId };
    return manager.update(MaToolTemplate, { id: In(ids) }, columns);
  }

  private notify(actor: TemplateActor, changes: StatusChange[], { reason }: { reason?: string }) {
    for (const { view, event } of changes) {
      this.notifier.send(event, { id: actor.userId, email: actor.email }, [
        { view, activatedAt: view.activated_at, reason },
      ]);
    }
  }

  private notifyDeleted(actor: TemplateActor, views: TemplateView[]) {
    const notices = views.map((view) => ({ view, activatedAt: view.activated_at }));
    this.notifier.send(MaToolTemplateEvent.DELETE, { id: actor.userId, email: actor.email }, notices);
  }
}
