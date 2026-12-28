import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// PIC (person in charge) link between a user and a descriptive report.
// No relations on purpose: rows are read and written by id, like the diagnostic link tables.
@Entity('bi_hub_report_pics')
export class BiHubDescriptiveReportPic extends BaseSoftDeleteEntity {
  @Column({ type: 'int' })
  user_id: number;

  @Column({ type: 'int' })
  bi_hub_report_id: number;
}
