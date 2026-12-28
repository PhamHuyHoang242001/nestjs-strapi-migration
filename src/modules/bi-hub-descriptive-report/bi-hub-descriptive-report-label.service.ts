import { exportExcelSheetsToResponse, standardizePagination } from '@common/utils';
import { BiHubLabel, BiHubLabelStatusEnum } from '@modules/databases/bi-hub-label.entity';
import { Users } from '@modules/databases/user.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Response } from 'express';
import { DataSource, In } from 'typeorm';
import { parseIds, resolvePage, resolveSort } from './descriptive-query.helper';
import { PageQueryDto } from './dto';

const LABEL_SORT_MAP = { createdAt: 'created_at', updatedAt: 'updated_at', name: 'name' };
const LABEL_FIELDS = { id: true, name: true, created_at: true, updated_at: true } as const;

// Labels are shared with diagnostic reports
@Injectable()
export class BiHubDescriptiveReportLabelService {
  constructor(private readonly dataSource: DataSource) {}

  private get repo() {
    return this.dataSource.getRepository(BiHubLabel);
  }

  async findAll(query: PageQueryDto) {
    const { page, limit, offset } = resolvePage(query);
    const { column, dir } = resolveSort(query, LABEL_SORT_MAP);
    const qb = this.repo
      .createQueryBuilder('label')
      .select(['label.id', 'label.name', 'label.created_at', 'label.updated_at'])
      .where('label.is_deleted IS NOT TRUE');
    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('label.name ILIKE :keyword', { keyword: `%${keyword}%` });
    const [data, total] = await qb
      .orderBy(`label.${column}`, dir)
      .addOrderBy('label.id', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();
    return { data, meta: standardizePagination(total, data.length, limit, page) };
  }

  async findOne(id: number) {
    const label = await this.repo.findOne({ where: { id }, select: LABEL_FIELDS });
    if (!label) throw new NotFoundException('Label not found');
    return label;
  }

  findUpdaters() {
    return this.dataSource
      .createQueryBuilder(Users, 'u')
      .select(['u.id', 'u.email'])
      .where('u.id IN (SELECT l.updated_by_user_id FROM bi_hub_labels l WHERE l.deleted_at IS NULL)')
      .orderBy('u.email', 'ASC')
      .getMany();
  }

  async create(name: string, userId: number) {
    const value = await this.assertNameFree(name);
    const label = await this.repo.save({ name: value, created_by_user_id: userId, updated_by_user_id: userId });
    return this.findOne(label.id);
  }

  async update(id: number, name: string, userId: number) {
    await this.findOne(id);
    await this.repo.update(id, { name: await this.assertNameFree(name, id), updated_by_user_id: userId });
    return this.findOne(id);
  }

  // The old backend had this route without any code behind it, so an empty body means "approve"
  async setStatus(id: number, status: BiHubLabelStatusEnum = BiHubLabelStatusEnum.ACTIVE, userId: number) {
    const label = await this.findOne(id);
    await this.repo.update(id, { status, updated_by_user_id: userId });
    return { data: { id, name: label.name, label_status: status } };
  }

  // The different "number of users per label" values, ascending. The label screen offers them as a filter.
  async countUsers() {
    const rows = await this.dataSource.query(
      `SELECT DISTINCT counts.total FROM (
         SELECT COUNT(DISTINCT lu.user_id)::int AS total FROM bi_hub_labels l
         LEFT JOIN bi_hub_label_users lu
           ON lu.label_id = l.id AND lu.deleted_at IS NULL AND lu.is_deleted IS NOT TRUE
         WHERE l.deleted_at IS NULL AND l.is_deleted IS NOT TRUE
         GROUP BY l.id
       ) counts ORDER BY counts.total`,
    );
    return { data: rows.map((row: { total: number }) => row.total) };
  }

  async downloadUsers(id: number, res: Response) {
    const label = await this.findOne(id);
    const users = await this.dataSource.query(
      `SELECT DISTINCT u.email FROM bi_hub_label_users lu
       INNER JOIN users u ON u.id = lu.user_id AND u.deleted_at IS NULL
       WHERE lu.label_id = $1 AND lu.deleted_at IS NULL AND lu.is_deleted IS NOT TRUE
       ORDER BY u.email`,
      [id],
    );
    const columns = [{ header: 'Email', key: 'email', width: 40 }];
    await exportExcelSheetsToResponse(res, label.name, [{ sheetName: 'Users', columns, rows: users }]);
  }

  // All or nothing: one missing or used label stops the whole request
  async deleteMany(value: string) {
    const ids = parseIds(value);
    if (!ids.length) throw new BadRequestException('Invalid IDs');
    if ((await this.repo.count({ where: { id: In(ids) } })) !== ids.length) {
      throw new NotFoundException('Label not found');
    }
    const [used] = await this.dataSource.query(
      `SELECT 1 FROM bi_hub_reports_labels WHERE "biHubLabelsId" = ANY($1)
       UNION ALL
       SELECT 1 FROM diagnostic_reports_labels WHERE label_id = ANY($1)
       LIMIT 1`,
      [ids],
    );
    if (used) throw new BadRequestException('Label is used by a report');
    await this.repo.update({ id: In(ids) }, { is_deleted: true, deleted_at: new Date() });
    return null;
  }

  private async assertNameFree(name: string, exceptId = 0): Promise<string> {
    const value = name.trim();
    if (!value) throw new BadRequestException('Invalid name');
    const taken = await this.repo
      .createQueryBuilder('label')
      .where('LOWER(label.name) = LOWER(:value) AND label.id <> :exceptId', { value, exceptId })
      .getExists();
    if (taken) throw new BadRequestException('Label name already exists');
    return value;
  }
}
