import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { MaToolTemplate } from './ma-tool-template.entity';

// Audit history record for MA Tool template changes
@Entity('ma_tool_template_histories')
export class MaToolTemplateHistory extends BaseSoftDeleteEntity {
  @Column({ nullable: true })
  public action: string;

  @Column({ nullable: true })
  public action_by: string;

  @Column({ nullable: true, type: 'timestamp without time zone' })
  public action_at: Date;

  @Column({ nullable: true, type: 'jsonb' })
  public old_value: object;

  @Column({ nullable: true, type: 'jsonb' })
  public new_value: object;

  // The template as it was when the row was written; people, workspace and sheets are kept as plain copies
  @Column({ nullable: true, type: 'int' })
  public version: number;

  @Column({ nullable: true, type: 'jsonb' })
  public change_log: Record<string, any>;

  @Column({ nullable: true, type: 'varchar' })
  public name: string;

  @Column({ nullable: true, type: 'text' })
  public description: string;

  @Column({ nullable: true, type: 'varchar' })
  public image_url: string;

  @Column({ nullable: true, type: 'varchar' })
  public upload_method: string;

  @Column({ nullable: true, type: 'varchar' })
  public upload_date_frequency: string;

  @Column({ nullable: true, type: 'varchar' })
  public exploit_frequency: string;

  @Column({ nullable: true, type: 'date' })
  public exploit_date: Date;

  @Column({ nullable: true, type: 'varchar' })
  public template_status: string;

  @Column({ nullable: true, type: 'date' })
  public request_active_at: Date;

  @Column({ nullable: true, type: 'date' })
  public approved_at: Date;

  @Column({ nullable: true, type: 'date' })
  public activated_at: Date;

  @Column({ nullable: true, type: 'date' })
  public inactivated_at: Date;

  @Column({ nullable: true, type: 'date' })
  public rejected_at: Date;

  @Column({ nullable: true, type: 'date' })
  public sending_date: Date;

  @Column({ nullable: true, type: 'date' })
  public ending_date: Date;

  @Column({ nullable: true, type: 'text' })
  public reason: string;

  @Column({ nullable: true, type: 'jsonb' })
  public workspace: any;

  @Column({ nullable: true, type: 'jsonb' })
  public exploit_workspaces: any;

  @Column({ nullable: true, type: 'jsonb' })
  public owners: any;

  @Column({ nullable: true, type: 'jsonb' })
  public uploaders: any;

  @Column({ nullable: true, type: 'jsonb' })
  public approvers: any;

  @Column({ nullable: true, type: 'jsonb' })
  public sheet_templates: any;

  @Column({ nullable: true, type: 'jsonb' })
  public documents: any;

  @Column({ nullable: true, type: 'jsonb' })
  public approved_by: any;

  @Column({ nullable: true, type: 'jsonb' })
  public inactivated_by: any;

  @Column({ nullable: true, type: 'jsonb' })
  public activated_by: any;

  @Column({ nullable: true, type: 'jsonb' })
  public rejected_by: any;

  @Column({ nullable: true, type: 'int' })
  public ma_tool_template_history_created_by_id: number;

  @Column({ nullable: true, type: 'int' })
  public ma_tool_template_history_updated_by_id: number;

  // FK to ma_tool_templates
  @Column({ nullable: false, type: 'int' })
  public template_id: number;

  @ManyToOne(() => MaToolTemplate, (t) => t.histories)
  @JoinColumn({ name: 'template_id' })
  public template: MaToolTemplate;

  // user_id: plain nullable int, no decorator
  @Column({ nullable: true, type: 'int' })
  public user_id: number;
}
