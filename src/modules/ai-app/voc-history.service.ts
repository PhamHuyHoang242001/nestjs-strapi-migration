import { VocHistoryProduct } from '@common/enums';
import { VocHistory } from '@modules/databases/voc-history.entity';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FindVocHistoryDto, VocWebhookDto } from './dto/voc.dto';

@Injectable()
export class VocHistoryService {
  constructor(private readonly dataSource: DataSource) {}

  /** One row per date and type: sending the same pair again replaces its content. */
  async save({ date, type, name, data }: VocWebhookDto) {
    const id = await this.dataSource.transaction(async (manager) => {
      // Two deliveries of the same pair at once must not insert it twice
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`voc:${date}:${type}`]);
      const existing = await manager.findOne(VocHistory, { where: { date, type }, select: { id: true } });
      const saved = await manager.save(VocHistory, { id: existing?.id, date, type, name, data });
      return saved.id;
    });
    return { data: { id } };
  }

  async findOne({ date, type = VocHistoryProduct.ALL }: FindVocHistoryDto) {
    const row = await this.dataSource.manager.findOne(VocHistory, { where: { date, type } });
    if (!row) return { data: null };
    return {
      data: {
        id: row.id,
        documentId: String(row.id),
        date: row.date,
        type: row.type,
        data: row.data,
        name: row.name,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      },
    };
  }
}
