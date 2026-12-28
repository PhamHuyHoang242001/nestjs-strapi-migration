import { Entity, Column } from 'typeorm';
import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import {
  BiDiagnosticLogActionEnum,
  BiDiagnosticLogClientTypeEnum,
  BiDiagnosticLogStatusEnum,
  BiDiagnosticLogTableEnum,
} from './bi-diagnostic-log.entity';

// Download log of descriptive report files; same shape and values as the diagnostic log
@Entity('bi_descriptive_logs')
export class BiDescriptiveLog extends BaseSoftDeleteEntity {
  @Column({ type: 'varchar', nullable: true })
  ip_address: string;

  @Column({ type: 'varchar', nullable: true })
  uri: string;

  @Column({ type: 'varchar', nullable: true })
  client_email: string;

  @Column({ nullable: true })
  action: BiDiagnosticLogActionEnum;

  @Column({ type: 'json', nullable: true })
  old_data: any;

  @Column({ type: 'json', nullable: true })
  new_data: any;

  @Column({ nullable: true })
  log_status: BiDiagnosticLogStatusEnum;

  @Column({ nullable: true })
  table: BiDiagnosticLogTableEnum;

  @Column({ nullable: true })
  client_type: BiDiagnosticLogClientTypeEnum;

  @Column({ type: 'text', nullable: true })
  error_message: string;
}
