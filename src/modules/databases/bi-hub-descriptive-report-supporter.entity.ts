import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// Supporter link between a user and a descriptive report.
// No relations on purpose: rows are read and written by id, like the diagnostic link tables.
@Entity('bi_hub_report_supporters')
export class BiHubDescriptiveReportSupporter extends BaseSoftDeleteEntity {
  @Column({ type: 'int' })
  user_id: number;

  @Column({ type: 'int' })
  bi_hub_report_id: number;
}
