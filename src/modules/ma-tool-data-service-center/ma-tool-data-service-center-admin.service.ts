import { MaToolDataServiceCenter } from '@modules/databases/ma-tool-data-service-center.entity';
import {
  GROUP_LINK,
  idAndEmail,
  loadGroups,
  loadUserRefs,
  replaceGroups,
} from '@modules/ma-tool-config/common/ma-tool-people.helper';
import { listResponse, pageOf, parseRequiredIds, sortOf } from '@modules/ma-tool-config/common/ma-tool-query.helper';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { applyCenterFilters, CENTER_SORT_MAP, centerQuery, formatCenter } from './data-service-center-query.helper';
import {
  CreateDataServiceCenterDto,
  SearchDataServiceCenterAdminDto,
  UpdateDataServiceCenterDto,
} from './ma-tool-data-service-center.dto';

@Injectable()
export class MaToolDataServiceCenterAdminService {
  constructor(private readonly dataSource: DataSource) {}

  private adminQuery() {
    return centerQuery(this.dataSource).addSelect(['c.created_by_user_id', 'c.updated_by_user_id']);
  }

  async findAll(query: SearchDataServiceCenterAdminDto) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, CENTER_SORT_MAP, 'createdAt');
    const qb = applyCenterFilters(this.adminQuery(), query);
    if (query.status) qb.andWhere('c.center_status = :status', { status: query.status });
    const [rows, total] = await qb
      .orderBy(`c.${column}`, dir)
      .addOrderBy('c.id', 'DESC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();
    return listResponse(await this.format(rows), total, page);
  }

  async findOne(id: number) {
    const center = await this.adminQuery().andWhere('c.id = :id', { id }).getOne();
    if (!center) throw new NotFoundException('Data service center not found');
    return (await this.format([center]))[0];
  }

  async create(body: CreateDataServiceCenterDto, userId: number) {
    const taken = await centerQuery(this.dataSource)
      .andWhere('LOWER(c.module_code) = LOWER(:code)', { code: body.moduleCode })
      .getExists();
    if (taken) throw new BadRequestException('Module code already exists');
    return this.dataSource.transaction(async (manager) => {
      const { id } = await manager.save(MaToolDataServiceCenter, {
        module_code: body.moduleCode,
        ...this.toColumns(body),
        created_by_user_id: userId,
        updated_by_user_id: userId,
      });
      await replaceGroups(manager, GROUP_LINK.DATA_SERVICE_CENTER, id, body.groupAdmins);
      return { id };
    });
  }

  async update(id: number, body: UpdateDataServiceCenterDto, userId: number) {
    await this.findOne(id);
    return this.dataSource.transaction(async (manager) => {
      await manager.update(MaToolDataServiceCenter, id, { ...this.toColumns(body), updated_by_user_id: userId });
      if (body.groupAdmins) await replaceGroups(manager, GROUP_LINK.DATA_SERVICE_CENTER, id, body.groupAdmins);
      return { id };
    });
  }

  async deleteOne(id: number, userId: number) {
    await this.findOne(id);
    if (!(await this.softDeleteUnused([id], userId))) {
      throw new BadRequestException('Data service center still has branches or reports');
    }
    return { id };
  }

  async deleteMany(value: string, userId: number) {
    const ids = parseRequiredIds(value);
    const success = await this.softDeleteUnused(ids, userId);
    return { success, error: ids.length - success };
  }

  private async softDeleteUnused(ids: number[], userId: number): Promise<number> {
    const rows = await centerQuery(this.dataSource)
      .andWhere('c.id = ANY(:ids)', { ids })
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM ma_tool_branch_configs b
          WHERE b.data_service_center_id = c.id AND b.deleted_at IS NULL AND b.is_deleted IS NOT TRUE)`,
      )
      .andWhere(
        `NOT EXISTS (SELECT 1 FROM ma_tool_cstb_rpt_properties r
          WHERE r.data_service_center_id = c.id AND r.deleted_at IS NULL AND r.is_deleted IS NOT TRUE)`,
      )
      .getMany();
    if (!rows.length) return 0;
    await this.dataSource
      .getRepository(MaToolDataServiceCenter)
      .update(
        { id: In(rows.map((row) => row.id)) },
        { is_deleted: true, deleted_at: new Date(), updated_by_user_id: userId },
      );
    return rows.length;
  }

  // Only the fields the caller sent: `undefined` is left out of the UPDATE
  private toColumns(body: UpdateDataServiceCenterDto) {
    return {
      module_name: body.moduleName,
      data_type: body.dataType,
      description: body.description,
      call_to_action_text: body.callToActionText,
      image_url: body.imageUrl,
      center_status: body.moduleStatus,
      link_portal: body.linkPortal,
      link_cms: body.linkCms,
    };
  }

  private async format(rows: MaToolDataServiceCenter[]) {
    const [users, groups] = await Promise.all([
      loadUserRefs(
        this.dataSource,
        rows.flatMap((row) => [row.created_by_user_id, row.updated_by_user_id]),
      ),
      loadGroups(
        this.dataSource,
        GROUP_LINK.DATA_SERVICE_CENTER,
        rows.map((row) => row.id),
      ),
    ]);
    return rows.map((row) => ({
      ...formatCenter(row),
      link_cms: row.link_cms,
      group_admins: groups.get(row.id),
      createdBy: idAndEmail(users.get(row.created_by_user_id)),
      updatedBy: idAndEmail(users.get(row.updated_by_user_id)),
    }));
  }
}
