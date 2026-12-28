import { BaseAuthorUserSoftDeleteColumn } from '@configuration/base-entity';
import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BiHubDescriptiveReport } from './bi-hub-descriptive-report.entity';

// Audit history snapshot of a BI Hub report — tracks CRUD actions
@Entity('bi_hub_history_reports')
export class BiHubHistoryReport extends BaseAuthorUserSoftDeleteColumn {
  @Column({ nullable: true })
  public action: string;

  @Column({ nullable: true })
  public action_by: string;

  @Column({ type: 'timestamp', nullable: true })
  public action_at: Date;

  // FK to bi_hub_reports
  @Column({ type: 'int', nullable: false })
  public report_id: number;

  @ManyToOne(() => BiHubDescriptiveReport, (r) => r.history_reports)
  @JoinColumn({ name: 'report_id' })
  public report: BiHubDescriptiveReport;

  // ── Values of the report at the time of this change ──
  @Column({ type: 'varchar', length: 1000, nullable: true })
  public name: string;

  @Column({ type: 'varchar', nullable: true })
  public code: string;

  @Column({ type: 'varchar', nullable: true })
  public requester: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  public report_type: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  public regular_type: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  public frequency_order_date: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  public progress_status: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  public report_status: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  public report_status_active: string;

  @Column({ type: 'timestamp', nullable: true })
  public order_date: Date;

  @Column({ type: 'timestamp', nullable: true })
  public sending_date: Date;

  @Column({ type: 'timestamp', nullable: true })
  public due_date: Date;

  @Column({ type: 'timestamp', nullable: true })
  public ending_date: Date;

  @Column({ type: 'text', nullable: true })
  public description: string;

  @Column({ type: 'text', nullable: true })
  public txt_dim: string;

  @Column({ type: 'text', nullable: true })
  public txt_fact: string;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  public bu_name: string;

  @Column({ type: 'boolean', nullable: true })
  public is_sensitive: boolean;

  @Column({ type: 'int', nullable: true })
  public bicc_department_id: number;

  @Column({ type: 'varchar', nullable: true })
  public bicc_department_name: string;

  @Column({ type: 'varchar', nullable: true })
  public bicc_department_code: string;

  @Column({ type: 'int', nullable: true })
  public division_id: number;

  @Column({ type: 'varchar', nullable: true })
  public division_name: string;

  @Column({ type: 'int', nullable: true })
  public center_id: number;

  @Column({ type: 'varchar', nullable: true })
  public center_name: string;

  @Column({ type: 'int', nullable: true })
  public department_id: number;

  @Column({ type: 'varchar', nullable: true })
  public department_name: string;

  @Column({ type: 'int', nullable: true })
  public version: number;

  @Column({ type: 'int', nullable: true })
  public original_report_id: number;

  @Column({ type: 'decimal', nullable: true })
  public average_ratings: number;

  @Column({ type: 'boolean', nullable: true })
  public is_change_link: boolean;

  @Column({ type: 'int', nullable: true })
  public report_files_id: number;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  public report_files_name: string;

  @Column({ type: 'text', nullable: true })
  public report_files_url: string;

  @Column({ type: 'varchar', nullable: true })
  public report_files_type: string;

  @Column({ type: 'jsonb', nullable: true })
  public change_log: Record<string, any>;

  @Column({ type: 'jsonb', nullable: true })
  public labels: { id: number; name: string }[];

  @Column({ type: 'jsonb', nullable: true })
  public pic: { id: number; email: string }[];

  @Column({ type: 'jsonb', nullable: true })
  public admins: { id: number; email: string }[];
}
