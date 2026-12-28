import { MaToolS3 } from '@modules/databases/ma-tool-s3.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import { idAndEmail, loadUserRefs } from '../common/ma-tool-people.helper';
import { listResponse, pageOf, parseIds, parseRequiredIds, sortOf } from '../common/ma-tool-query.helper';
import { CreateMaToolS3Dto, SearchMaToolS3Dto, UpdateMaToolS3Dto } from './ma-tool-s3.dto';

const SORT_MAP = {
  createdAt: 'created_at',
  updatedAt: 'updated_at',
  bucket_name: 'bucket_name',
  description: 'description',
  endpoint: 'endpoint_url',
  region: 'aws_region',
};

const COLUMNS = [
  'id',
  'bucket_name',
  'description',
  'endpoint_url',
  'prefix',
  'aws_region',
  'role_arn',
  'created_by_user_id',
  'updated_by_user_id',
  'created_at',
  'updated_at',
].map((column) => `s.${column}`);

const LIVE_WORKSPACE = 'w.deleted_at IS NULL AND w.is_deleted IS NOT TRUE';

@Injectable()
export class MaToolS3Service {
  constructor(private readonly dataSource: DataSource) {}

  private get repo() {
    return this.dataSource.getRepository(MaToolS3);
  }

  private liveQuery() {
    return this.repo.createQueryBuilder('s').select(COLUMNS).where('s.is_deleted IS NOT TRUE');
  }

  async findAll(query: SearchMaToolS3Dto) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, SORT_MAP, 'createdAt');
    const qb = this.liveQuery();

    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('(s.bucket_name ILIKE :kw OR s.description ILIKE :kw)', { kw: `%${keyword}%` });
    if (query.region) qb.andWhere('s.aws_region = :region', { region: query.region });
    const updaterIds = parseIds(query.updatedByIds);
    if (updaterIds.length) qb.andWhere('s.updated_by_user_id = ANY(:updaterIds)', { updaterIds });
    const workspaceIds = parseIds(query.workspaceIds);
    if (workspaceIds.length) {
      qb.andWhere(
        `EXISTS (SELECT 1 FROM ma_tool_workspaces w WHERE w.s3_id = s.id AND ${LIVE_WORKSPACE} AND w.id = ANY(:workspaceIds))`,
        { workspaceIds },
      );
    }
    if (query.biccDepartmentId) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM bicc_departments_s3s b WHERE b.s3_id = s.id AND b.bicc_department_id = :departmentId)',
        { departmentId: +query.biccDepartmentId },
      );
    }

    const [rows, total] = await qb
      .orderBy(`s.${column}`, dir)
      .addOrderBy('s.id', 'DESC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();
    return listResponse(await this.format(rows), total, page);
  }

  async findOne(id: number) {
    const row = await this.liveQuery().andWhere('s.id = :id', { id }).getOne();
    if (!row) throw new NotFoundException('S3 not found');
    return (await this.format([row]))[0];
  }

  async create(body: CreateMaToolS3Dto, userId: number) {
    await this.assertNameFree(body.bucketName);
    const { id } = await this.repo.save({
      ...this.toColumns(body),
      created_by_user_id: userId,
      updated_by_user_id: userId,
    });
    return this.findOne(id);
  }

  async update(id: number, body: UpdateMaToolS3Dto, userId: number) {
    await this.findOne(id);
    if (body.bucketName) await this.assertNameFree(body.bucketName, id);
    await this.repo.update(id, { ...this.toColumns(body), updated_by_user_id: userId });
    return this.findOne(id);
  }

  async deleteOne(id: number, userId: number) {
    await this.findOne(id);
    if (!(await this.softDeleteUnused([id], userId))) throw new BadRequestException('S3 is used by a workspace');
  }

  async deleteMany(value: string, userId: number) {
    const ids = parseRequiredIds(value);
    const success = await this.softDeleteUnused(ids, userId);
    return { success, error: ids.length - success };
  }

  private async softDeleteUnused(ids: number[], userId: number): Promise<number> {
    const rows = await this.liveQuery()
      .andWhere('s.id = ANY(:ids)', { ids })
      .andWhere(`NOT EXISTS (SELECT 1 FROM ma_tool_workspaces w WHERE w.s3_id = s.id AND ${LIVE_WORKSPACE})`)
      .getMany();
    if (!rows.length) return 0;
    await this.repo.update(
      { id: In(rows.map((row) => row.id)) },
      { is_deleted: true, deleted_at: new Date(), updated_by_user_id: userId },
    );
    return rows.length;
  }

  // Only the fields the caller sent: `undefined` is left out of the UPDATE
  private toColumns(body: UpdateMaToolS3Dto) {
    return {
      bucket_name: body.bucketName || undefined,
      endpoint_url: body.endPoint || undefined,
      aws_region: body.region || undefined,
      description: body.description ?? undefined,
      prefix: body.prefix ?? undefined,
    };
  }

  private async assertNameFree(name: string, exceptId = 0) {
    const taken = await this.liveQuery()
      .andWhere('LOWER(s.bucket_name) = LOWER(:name) AND s.id <> :exceptId', { name, exceptId })
      .getExists();
    if (taken) throw new BadRequestException('Bucket name already exists');
  }

  private workspacesUsing(ids: number[]): Promise<Array<{ id: number; name: string; s3_id: number }>> {
    return this.dataSource.query(
      `SELECT w.id, w.name, w.s3_id FROM ma_tool_workspaces w WHERE w.s3_id = ANY($1) AND ${LIVE_WORKSPACE} ORDER BY w.id`,
      [ids],
    );
  }

  private async format(rows: MaToolS3[]) {
    const [users, workspaces] = await Promise.all([
      loadUserRefs(
        this.dataSource,
        rows.flatMap((row) => [row.created_by_user_id, row.updated_by_user_id]),
      ),
      this.workspacesUsing(rows.map((row) => row.id)),
    ]);
    return rows.map((row) => ({
      id: row.id,
      bucket_name: row.bucket_name,
      description: row.description,
      endpoint: row.endpoint_url,
      prefix: row.prefix,
      region: row.aws_region,
      role_arn: row.role_arn,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      workspaces: workspaces.filter((item) => item.s3_id === row.id).map(({ id, name }) => ({ id, name })),
      createdBy: idAndEmail(users.get(row.created_by_user_id)),
      updatedBy: idAndEmail(users.get(row.updated_by_user_id)),
    }));
  }
}
