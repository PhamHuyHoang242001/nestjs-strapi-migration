import { DataContractStatus, DataContractSubscriptionStatus } from '@common/enums';
import { standardizePagination } from '@common/utils';
import { containsPattern, publishedRow } from '@modules/common-service/helpers/portal-list.helper';
import { DownloadResultLog } from '@modules/databases/download-result-log.entity';
import { DownloadSampleLog } from '@modules/databases/download-sample-log.entity';
import { SearchLog } from '@modules/databases/search-log.entity';
import { Subscription } from '@modules/databases/subscription.entity';
import { ViewLog } from '@modules/databases/view-log.entity';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { buildPreview, PREVIEW_ROWS } from './data-contract-preview.helper';
import { DataContractS3Service } from './data-contract-s3.service';
import { SearchDataContractDto } from './dto/data-contract.dto';

const COLUMNS = `c.id, c.id::text AS document_id, c.title, c.display_title, c.version, c.description, c.metadata,
  c.custom_status`;
const MAX_LIMIT = 100;

@Injectable()
export class DataContractService {
  private readonly logger = new Logger(DataContractService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly s3: DataContractS3Service,
  ) {}

  async findAll(dto: SearchDataContractDto, userId: number) {
    const limit = Math.min(dto.limit ?? 10, MAX_LIMIT);
    const offset = dto.offset ?? 0;
    const from = `FROM data_contracts c WHERE ${publishedRow('c')} AND c.custom_status = $1
      AND (c.title ILIKE $2 OR c.display_title ILIKE $2 OR COALESCE(c.description, '') ILIKE $2)`;
    const params = [DataContractStatus.ACTIVE, containsPattern(dto.query)];
    const [contracts, [{ count }]] = await Promise.all([
      this.dataSource.query(
        `SELECT ${COLUMNS} ${from} ORDER BY c.created_at DESC, c.id DESC LIMIT ${limit} OFFSET ${offset}`,
        params,
      ),
      this.dataSource.query(`SELECT COUNT(*)::int AS count ${from}`, params),
    ]);
    if (dto.query) await this.writeLog(SearchLog, { user_id: userId, query: dto.query });
    return {
      data: { data_contracts: contracts },
      meta: standardizePagination(count, contracts.length, limit, Math.floor(offset / limit) + 1),
    };
  }

  async findOne(id: number, userId: number) {
    const contract = await this.getActive(id);
    const { manager } = this.dataSource;
    const own = { data_contract_id: id };
    const [subscription, views, downloads, subscribers, previewData] = await Promise.all([
      this.findSubscription(id, userId),
      manager.count(ViewLog, { where: own }),
      manager.count(DownloadResultLog, { where: own }),
      manager.count(Subscription, { where: { ...own, custom_status: DataContractSubscriptionStatus.APPROVED } }),
      this.readPreview(contract),
    ]);
    await this.writeLog(ViewLog, { user_id: userId, data_contract_id: id });
    return {
      data: {
        ...contract,
        subscribed_status: subscription?.custom_status ?? 'not subscribed',
        views,
        downloads,
        subscribers,
        preview_data: previewData,
      },
    };
  }

  async subscribe(id: number, userId: number) {
    const contract = await this.getActive(id);
    await this.dataSource.transaction(async (manager) => {
      // Two requests at once must not create two subscriptions
      await manager.query('SELECT id FROM data_contracts WHERE id = $1 FOR UPDATE', [id]);
      const mine = { user_id: userId, data_contract_id: id };
      if (await manager.exists(Subscription, { where: mine })) {
        throw new BadRequestException('Data contract has been subscribed by user');
      }
      await manager.insert(Subscription, { ...mine, custom_status: DataContractSubscriptionStatus.PENDING });
    });
    return { data: contract };
  }

  async openSample(id: number, userId: number) {
    const { metadata } = await this.getActive(id);
    return this.openFile(DownloadSampleLog, id, userId, metadata?.data_sample_bucket, metadata?.data_sample_path);
  }

  /** The full result is only for users whose subscription was approved. */
  async openResult(id: number, userId: number) {
    const { metadata } = await this.getActive(id);
    const subscription = await this.findSubscription(id, userId);
    if (subscription?.custom_status !== DataContractSubscriptionStatus.APPROVED) {
      throw new ForbiddenException('Subscription is not approved');
    }
    return this.openFile(DownloadResultLog, id, userId, metadata?.data_result_bucket, metadata?.data_result_path);
  }

  private async openFile(
    log: typeof DownloadSampleLog | typeof DownloadResultLog,
    id: number,
    userId: number,
    bucket?: string,
    key?: string,
  ) {
    if (!bucket || !key) throw new NotFoundException('Data contract file is not available');
    const body = await this.s3.openFile(bucket, key);
    const fileName = key.split('/').pop();
    await this.writeLog(log, { user_id: userId, data_contract_id: id, file_name: fileName });
    return { fileName, body };
  }

  private async getActive(id: number): Promise<Record<string, any>> {
    const [contract] = await this.dataSource.query(
      `SELECT ${COLUMNS} FROM data_contracts c WHERE c.id = $1 AND ${publishedRow('c')}`,
      [id],
    );
    if (!contract) throw new NotFoundException('Data contract not found');
    if (contract.custom_status === DataContractStatus.INACTIVE) {
      throw new BadRequestException('Data contract is inactive');
    }
    return contract;
  }

  private findSubscription(id: number, userId: number) {
    return this.dataSource.manager.findOne(Subscription, {
      where: { data_contract_id: id, user_id: userId },
      select: { id: true, custom_status: true },
    });
  }

  // The contract is still useful without its sample rows
  private async readPreview({ id, metadata }: Record<string, any>) {
    if (!metadata?.data_sample_bucket || !metadata?.data_sample_path) return [];
    try {
      // One line more than the rows, for the header
      const { data_sample_bucket: bucket, data_sample_path: key } = metadata;
      return buildPreview(await this.s3.readLines(bucket, key, PREVIEW_ROWS + 1), metadata);
    } catch (err) {
      this.logger.warn(`Data contract ${id}: preview is not available (${(err as Error)?.name})`);
      return [];
    }
  }

  // A failed log write must not block the request, as before
  private async writeLog(entity: new () => object, row: object): Promise<void> {
    try {
      await this.dataSource.manager.insert(entity, row);
    } catch (err) {
      this.logger.warn(`${entity.name} was not saved (${(err as { code?: string })?.code ?? 'unknown'})`);
    }
  }
}
