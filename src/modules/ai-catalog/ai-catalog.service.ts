import { AiModelType } from '@common/enums';
import { standardizePagination } from '@common/utils';
import { PortalListQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import {
  containsPattern,
  liveRow,
  orderBy,
  pageOf,
  publishedRow,
} from '@modules/common-service/helpers/portal-list.helper';
import { buildPortalContentFileUrl, PortalContentFileModel } from '@modules/upload/portal-content-file-link.helper';
import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { SearchAiModelDto } from './dto/search-ai-model.dto';

const DATES = 't.updated_at, t.created_at';
const GENERATIVE_COLUMNS = `t.id, t.id::text AS document_id, t.name, t.short_desc, t.ref_url, t.logo_url AS url, ${DATES}`;
const MODEL_COLUMNS = `t.id, t.id::text AS document_id, t.name, t.impact, t.purpose, t.type, t.cover_url AS url, ${DATES}`;
const USECASE_COLUMNS = `t.id, t.id::text AS document_id, t.name, t.scope, t.po, t.pdf_url, t.html_url, t.bu,
  t.usecase_status, t.impact, t.icon_url AS url, ${DATES}`;

const NAME_SORT = { created_at: 't.created_at', name: 't.name' };
// Publishing is no longer a separate date, so that sort uses the creation date
const GENERATIVE_SORT = {
  id: 't.id',
  created_at: 't.created_at',
  updated_at: 't.updated_at',
  published_at: 't.created_at',
};

// Read-only lists of generative tools, AI models and the use cases of a model
@Injectable()
export class AiCatalogService {
  constructor(private readonly dataSource: DataSource) {}

  findGeneratives(query: PortalListQueryDto) {
    const from = `FROM ai_generatives t WHERE ${liveRow('t')} AND (t.name ILIKE $1 OR t.short_desc ILIKE $1)`;
    return this.findPage(query, GENERATIVE_SORT, GENERATIVE_COLUMNS, from, [containsPattern(query.keyword)]);
  }

  async findGenerative(id: number) {
    return { data: await this.findRow(`${GENERATIVE_COLUMNS} FROM ai_generatives t WHERE ${liveRow('t')}`, id) };
  }

  findModels(query: SearchAiModelDto) {
    const from = `FROM ai_models t WHERE ${publishedRow('t')} AND t.type = $2 AND t.name ILIKE $1`;
    const params = [containsPattern(query.keyword), query.type || AiModelType.AI_HUB];
    return this.findPage(query, NAME_SORT, MODEL_COLUMNS, from, params);
  }

  async findModel(id: number) {
    return { data: await this.findRow(`${MODEL_COLUMNS} FROM ai_models t WHERE ${publishedRow('t')}`, id) };
  }

  async findUsecases(aiModelId: number, query: PortalListQueryDto) {
    await this.findModel(aiModelId);
    const from = `FROM ai_usecases t WHERE ${liveRow('t')} AND t.ai_model_id = $2 AND t.name ILIKE $1`;
    const params = [containsPattern(query.keyword), aiModelId];
    const { data, meta } = await this.findPage(query, NAME_SORT, USECASE_COLUMNS, from, params);
    return { data: data.map((row: any) => this.withFileLink(row)), meta };
  }

  async findUsecase(id: number) {
    const row = await this.findRow(
      `${USECASE_COLUMNS} FROM ai_usecases t WHERE ${liveRow('t')} AND t.ai_model_id IS NOT NULL`,
      id,
    );
    return { data: this.withFileLink(row) };
  }

  private async findPage(
    query: PortalListQueryDto,
    sort: Record<string, string>,
    columns: string,
    from: string,
    params: unknown[],
  ) {
    const { page, limit, offset } = pageOf(query);
    const order = orderBy(query, sort, 'created_at');
    const [data, [{ count }]] = await Promise.all([
      this.dataSource.query(
        `SELECT ${columns} ${from} ORDER BY ${order}, t.id DESC LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.dataSource.query(`SELECT COUNT(*)::int AS count ${from}`, params),
    ]);
    return { data, meta: standardizePagination(count, data.length, limit, page) };
  }

  private async findRow(select: string, id: number) {
    const [row] = await this.dataSource.query(`SELECT ${select} AND t.id = $1`, [id]);
    if (!row) throw new NotFoundException('Item not found');
    return row;
  }

  private withFileLink(row: any) {
    return { ...row, pdf_url: buildPortalContentFileUrl(row.id, PortalContentFileModel.AI_USECASE, row.pdf_url) };
  }
}
