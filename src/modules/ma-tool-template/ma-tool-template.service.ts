import type { DataScope } from '@common/authorization/types/data-scope.types';
import { MaToolTemplateStatus } from '@common/enums/ma-tool.enums';
import { MaToolTemplateBookmark } from '@modules/databases/ma-tool-template-bookmark.entity';
import { MaToolValidationConfig } from '@modules/databases/ma-tool-validation-config.entity';
import { MaToolAccessService } from '@modules/ma-tool-workspace/ma-tool-access.service';
import { MaToolPeopleService } from '@modules/ma-tool-workspace/ma-tool-people.service';
import { pageOf, resolvePage, resolveSort } from '@modules/ma-tool-workspace/ma-tool-query.helper';
import { MaToolViewer } from '@modules/ma-tool-workspace/ma-tool-route.decorator';
import { MaToolPageQueryDto } from '@modules/ma-tool-workspace/dto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MaToolTemplateFilterDto, SearchMaToolTemplateDto } from './dto';
import { buildTemplateWorkbook } from './ma-tool-template-export.helper';
import { formatTemplateDetail, formatTemplateRow } from './ma-tool-template-format.helper';
import { MaToolTemplateLoaderService } from './ma-tool-template-loader.service';
import { applyTemplateFilters, reachableTemplates } from './ma-tool-template-query.helper';
import { DELETABLE_STATUSES } from './ma-tool-template-rules.helper';
import { TEMPLATE_SORT_MAP, TEMPLATE_VERB } from './ma-tool-template.constants';

const STATUSES = Object.values(MaToolTemplateStatus);

// Read side of Data Uploader templates, plus the caller's own bookmarks
@Injectable()
export class MaToolTemplateService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly loader: MaToolTemplateLoaderService,
    private readonly people: MaToolPeopleService,
    private readonly access: MaToolAccessService,
  ) {}

  async findAll(query: SearchMaToolTemplateDto, scope: DataScope | null, viewerId: number) {
    const paging = resolvePage(query);
    const { column, dir } = resolveSort(query, TEMPLATE_SORT_MAP);
    const qb = reachableTemplates(this.dataSource.manager, scope)
      .addSelect(['workspace.id', 'workspace.name', 'workspace.fullname'])
      .leftJoin('template.sheet_templates', 'sheet', 'sheet.is_deleted IS NOT TRUE')
      .addSelect(['sheet.id', 'sheet.name', 'sheet.order'])
      .leftJoin('template.bookmarks', 'bookmark', 'bookmark.user_id = :viewerId', { viewerId })
      .addSelect(['bookmark.id']);
    applyTemplateFilters(qb, query, viewerId);
    const statuses = (query.status ?? '').split(',').map((item) => item.trim()).filter(Boolean);
    if (statuses.some((status) => !STATUSES.includes(status as MaToolTemplateStatus))) {
      throw new BadRequestException('Invalid status');
    }
    if (statuses.length) qb.andWhere('template.template_status IN (:...statuses)', { statuses });
    if (query.isUploaderDocument === 'true') {
      qb.andWhere(
        `EXISTS (SELECT 1 FROM ma_tool_template_uploaders link
          WHERE link.template_id = template.id AND link.user_id = :viewerId)`,
      );
    }
    const [templates, total] = await qb
      .orderBy(`template.${column}`, dir)
      .addOrderBy('template.id', column === 'id' ? dir : 'DESC')
      .addOrderBy('sheet.order', 'ASC')
      .skip(paging.offset)
      .take(paging.limit)
      .getManyAndCount();

    const [workspacePeople, users, documentCounts] = await Promise.all([
      this.people.getPeople('workspace', [...new Set(templates.map((template) => template.workspace.id))]),
      this.people.getUsers(templates.flatMap((item) => [item.template_created_by_id, item.template_updated_by_id])),
      this.loader.countDocuments(templates.map((template) => template.id)),
    ]);
    const data = templates.map((template) =>
      formatTemplateRow(template, {
        workspacePeople: workspacePeople.get(template.workspace.id),
        users,
        documentCount: documentCounts.get(template.id) ?? 0,
      }),
    );
    return pageOf(data, total, paging);
  }

  // Counts come back as text, as the web app has always received them
  async findStats(query: MaToolTemplateFilterDto, scope: DataScope | null, viewerId: number) {
    const qb = reachableTemplates(this.dataSource.manager, scope).select('COUNT(*)', 'total');
    applyTemplateFilters(qb, query, viewerId);
    for (const status of STATUSES) {
      qb.addSelect(`COUNT(*) FILTER (WHERE template.template_status = '${status}')`, status);
    }
    return { data: await qb.getRawOne<Record<string, string>>() };
  }

  async findOne(id: number, scope: DataScope | null, viewer: MaToolViewer) {
    await this.assertAccessible(id, scope);
    const view = await this.loader.load(id);
    const status = view.template_status;
    const can = (verb: string) => this.access.canUse(verb, view.workspace.id, viewer);
    const [approve, edit, remove, isBookmark] = await Promise.all([
      can(TEMPLATE_VERB.APPROVE),
      can(TEMPLATE_VERB.EDIT),
      can(TEMPLATE_VERB.DELETE),
      this.bookmarks.exists({ where: { template_id: id, user_id: viewer.userId } }),
    ]);
    const { SUBMIT, APPROVAL } = MaToolTemplateStatus;
    return {
      data: {
        ...formatTemplateDetail(view),
        isBookmark,
        canApproval: approve && status === SUBMIT,
        canUpdate: edit && ![SUBMIT, APPROVAL].includes(status),
        canDelete: remove && DELETABLE_STATUSES.includes(status) && !view.document_count,
        is_uploader: view.uploaders.some((user) => user.id === viewer.userId),
      },
    };
  }

  async buildWorkbook(id: number, scope: DataScope | null) {
    await this.assertAccessible(id, scope);
    const view = await this.loader.load(id);
    if (!view.sheet_templates.length) throw new BadRequestException('Template has no sheets');
    return { fileName: `${view.name}.xlsx`, content: await buildTemplateWorkbook(view.sheet_templates) };
  }

  findCreators(query: MaToolPageQueryDto, scope: DataScope | null) {
    const templates = reachableTemplates(this.dataSource.manager, scope).select('template.template_created_by_id');
    return this.people.listUsers(templates, query);
  }

  findUpdaters(query: MaToolPageQueryDto, scope: DataScope | null) {
    const templates = reachableTemplates(this.dataSource.manager, scope).select('template.template_updated_by_id');
    return this.people.listUsers(templates, query);
  }

  // Rules a sheet column may use, grouped by the column type they fit
  async findValidationConfig() {
    const configs = await this.dataSource.getRepository(MaToolValidationConfig).find({ order: { id: 'ASC' } });
    const groups = new Map<string, object[]>();
    for (const { column_types, id, name, key, description, short_desc, default_value, input_type } of configs) {
      for (const type of column_types ?? []) {
        const rule = { id, name, key, description, short_desc, default_value, input_type };
        groups.set(type, [...(groups.get(type) ?? []), rule]);
      }
    }
    return { data: [...groups].map(([column_type, rules]) => ({ column_type, rules })) };
  }

  // 404 = no such live template, 403 = it exists but its workspace is outside the caller's data scope
  async assertAccessible(id: number, scope: DataScope | null): Promise<void> {
    const find = (within: DataScope | null) =>
      reachableTemplates(this.dataSource.manager, within).andWhere('template.id = :id', { id }).getExists();
    if (!(await find(null))) throw new NotFoundException('Template not found');
    if (scope !== null && !(await find(scope))) throw new ForbiddenException('No permission');
  }

  async addBookmark(templateId: number, scope: DataScope | null, userId: number) {
    await this.assertAccessible(templateId, scope);
    const bookmark =
      (await this.bookmarks.findOne({ where: { template_id: templateId, user_id: userId } })) ??
      (await this.bookmarks.save(
        this.bookmarks.create({ template_id: templateId, user_id: userId, is_bookmarked: true }),
      ));
    return { data: { id: bookmark.id, createdAt: bookmark.created_at, updatedAt: bookmark.updated_at } };
  }

  async removeBookmark(templateId: number, userId: number) {
    const { affected } = await this.bookmarks.delete({ template_id: templateId, user_id: userId });
    if (!affected) throw new NotFoundException('Bookmark not found');
    return { data: null };
  }

  private get bookmarks() {
    return this.dataSource.getRepository(MaToolTemplateBookmark);
  }
}
