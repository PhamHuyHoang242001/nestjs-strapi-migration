import { ADMIN_JWT_SECRET } from '@configuration/env.config';
import { JWT_TOKEN_TYPE, JwtToken } from '@modules/databases/jwt-token.entity';
import { MaToolS3 } from '@modules/databases/ma-tool-s3.entity';
import { MaToolServiceConfig } from '@modules/databases/ma-tool-service-config.entity';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { DataSource, In } from 'typeorm';
import { loadUserRefs } from '../common/ma-tool-people.helper';
import { listResponse, pageOf, parseIds, parseRequiredIds, sortOf } from '../common/ma-tool-query.helper';
import { CreateMaToolServiceDto, SearchMaToolServiceDto, UpdateMaToolServiceDto } from './ma-tool-service-config.dto';

const SORT_MAP = { name: 'service_name', code: 'service_code', updatedAt: 'updated_at' };
const TOKEN_LIFETIME_MS = 365 * 24 * 60 * 60 * 1000;

const COLUMNS = [
  'id',
  'service_name',
  'service_code',
  'service_description',
  'service_token',
  'input_type',
  'input_s3_id',
  'output_type',
  'output_s3_id',
  'created_by_user_id',
  'updated_by_user_id',
  'created_at',
  'updated_at',
].map((column) => `svc.${column}`);

@Injectable()
export class MaToolServiceConfigService {
  constructor(private readonly dataSource: DataSource) {}

  private get repo() {
    return this.dataSource.getRepository(MaToolServiceConfig);
  }

  private liveQuery() {
    return this.repo.createQueryBuilder('svc').select(COLUMNS).where('svc.is_deleted IS NOT TRUE');
  }

  async findAll(query: SearchMaToolServiceDto) {
    const page = pageOf(query);
    const { column, dir } = sortOf(query, SORT_MAP, 'updatedAt');
    const qb = this.liveQuery();
    const keyword = query.keyword?.trim();
    if (keyword) qb.andWhere('(svc.service_name ILIKE :kw OR svc.service_code ILIKE :kw)', { kw: `%${keyword}%` });
    const updaterIds = parseIds(query.updatedIds);
    if (updaterIds.length) qb.andWhere('svc.updated_by_user_id = ANY(:updaterIds)', { updaterIds });

    const [rows, total] = await qb
      .orderBy(`svc.${column}`, dir)
      .addOrderBy('svc.id', 'DESC')
      .skip(page.offset)
      .take(page.limit)
      .getManyAndCount();
    return listResponse(await this.format(rows), total, page);
  }

  async findOne(id: number) {
    const row = await this.liveQuery().andWhere('svc.id = :id', { id }).getOne();
    if (!row) throw new NotFoundException('Service not found');
    return (await this.format([row]))[0];
  }

  async create(body: CreateMaToolServiceDto, userId: number) {
    await this.assertCodeFree(body.serviceCode);
    await this.assertS3Exists(body);
    const id = await this.dataSource.transaction(async (manager) => {
      const service = await manager.save(MaToolServiceConfig, {
        ...this.toColumns(body),
        created_by_user_id: userId,
        updated_by_user_id: userId,
      });
      // Payload read by ServiceTokenGuard when the service calls back
      const token = jwt.sign({ service_id: service.id, service_code: service.service_code }, ADMIN_JWT_SECRET);
      await manager.update(MaToolServiceConfig, service.id, { service_token: token });
      await manager.insert(JwtToken, {
        token,
        type: JWT_TOKEN_TYPE.SERVICE_TOKEN,
        expired_at: new Date(Date.now() + TOKEN_LIFETIME_MS),
        is_delete: false,
        name: service.service_name,
        created_by: userId,
        updated_by: userId,
      });
      return service.id;
    });
    return this.findOne(id);
  }

  async update(id: number, body: UpdateMaToolServiceDto, userId: number) {
    await this.findOne(id);
    if (body.serviceCode) await this.assertCodeFree(body.serviceCode, id);
    await this.assertS3Exists(body);
    await this.repo.update(id, { ...this.toColumns(body), updated_by_user_id: userId });
    return this.findOne(id);
  }

  async deleteMany(value: string, userId: number) {
    const ids = parseRequiredIds(value);
    const services = await this.liveQuery().andWhere('svc.id = ANY(:ids)', { ids }).getMany();
    if (services.length) {
      await this.dataSource.transaction(async (manager) => {
        await manager.update(
          MaToolServiceConfig,
          { id: In(services.map((service) => service.id)) },
          { is_deleted: true, deleted_at: new Date(), updated_by_user_id: userId },
        );
        // A deleted service must not keep a token that still signs in
        const tokens = services.map((service) => service.service_token).filter(Boolean);
        if (tokens.length) {
          await manager.update(
            JwtToken,
            { token: In(tokens), type: JWT_TOKEN_TYPE.SERVICE_TOKEN },
            { is_delete: true, updated_by: userId },
          );
        }
      });
    }
    return { success: services.length, error: ids.length - services.length };
  }

  // Only the fields the caller sent: `undefined` is left out of the UPDATE
  private toColumns(body: UpdateMaToolServiceDto) {
    return {
      service_name: body.serviceName ?? undefined,
      service_code: body.serviceCode ?? undefined,
      service_description: body.serviceDescription ?? undefined,
      input_type: body.inputType ?? undefined,
      input_s3_id: body.inputS3 ?? undefined,
      output_type: body.outputType ?? undefined,
      output_s3_id: body.outputS3 ?? undefined,
    };
  }

  private async assertCodeFree(code: string, exceptId = 0) {
    const taken = await this.liveQuery()
      .andWhere('svc.service_code = :code AND svc.id <> :exceptId', { code, exceptId })
      .getExists();
    if (taken) throw new BadRequestException('Service code already exists');
  }

  private async assertS3Exists(body: UpdateMaToolServiceDto) {
    const ids = [...new Set([body.inputS3, body.outputS3].filter((id) => id !== undefined && id !== null))];
    if (ids.length && (await this.findS3(ids)).size !== ids.length) throw new BadRequestException('S3 not found');
  }

  private async findS3(ids: number[]) {
    const wanted = ids.filter(Boolean);
    const rows = wanted.length
      ? await this.dataSource.getRepository(MaToolS3).find({
          where: { id: In(wanted) },
          select: { id: true, bucket_name: true, endpoint_url: true, aws_region: true },
        })
      : [];
    return new Map(
      rows.map((s3) => [
        s3.id,
        { id: s3.id, bucket_name: s3.bucket_name, endpoint: s3.endpoint_url, region: s3.aws_region },
      ]),
    );
  }

  private async format(rows: MaToolServiceConfig[]) {
    const [users, s3] = await Promise.all([
      loadUserRefs(
        this.dataSource,
        rows.flatMap((row) => [row.created_by_user_id, row.updated_by_user_id]),
      ),
      this.findS3(rows.flatMap((row) => [row.input_s3_id, row.output_s3_id])),
    ]);
    return rows.map((row) => ({
      id: row.id,
      serviceName: row.service_name,
      serviceCode: row.service_code,
      serviceDescription: row.service_description,
      createdAt: row.created_at,
      createdBy: users.get(row.created_by_user_id) ?? null,
      updatedAt: row.updated_at,
      updatedBy: users.get(row.updated_by_user_id) ?? null,
      token: row.service_token,
      inputType: row.input_type,
      inputS3: s3.get(row.input_s3_id) ?? null,
      outputType: row.output_type,
      outputS3: s3.get(row.output_s3_id) ?? null,
    }));
  }
}
