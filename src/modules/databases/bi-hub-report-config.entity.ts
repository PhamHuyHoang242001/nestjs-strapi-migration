import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// List-column settings of one user, separate for ad-hoc and regular reports
@Entity('bi_hub_report_configs')
export class BiHubReportConfig extends BaseSoftDeleteEntity {
  @Column({ type: 'int', nullable: true })
  public user_id: number;

  @Column({ type: 'jsonb', nullable: true })
  public adhoc: unknown;

  @Column({ type: 'jsonb', nullable: true })
  public regular: unknown;

  @Column({ nullable: true })
  public config_key: string;

  @Column({ type: 'jsonb', nullable: true })
  public config_value: Record<string, any>;
}
