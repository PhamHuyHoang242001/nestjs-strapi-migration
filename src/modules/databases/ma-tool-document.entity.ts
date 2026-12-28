import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { MaToolTemplate } from './ma-tool-template.entity';

// Document attachment associated with an MA Tool template
@Entity('ma_tool_documents')
export class MaToolDocument extends BaseSoftDeleteEntity {
  @Column({ nullable: true })
  public document_code: string;

  @Column({ nullable: true })
  public document_name: string;

  @Column({ nullable: true, type: 'date' })
  public document_date: Date;

  @Column({ nullable: true })
  public document_status: string;

  @Column({ nullable: true })
  public document_type: string;

  @Column({ nullable: true, type: 'text' })
  public notes: string;

  @Column({ nullable: true })
  public file_url: string;

  // FK to ma_tool_templates
  @Column({ nullable: false, type: 'int' })
  public template_id: number;

  @ManyToOne(() => MaToolTemplate, (t) => t.documents)
  @JoinColumn({ name: 'template_id' })
  public template: MaToolTemplate;

  // uploaded_by_id: plain nullable int, no decorator
  @Column({ nullable: true, type: 'int' })
  public uploaded_by_id: number;

  @Column({ nullable: true, type: 'int' })
  public document_updated_by_id: number;

  // Path under the public folder, as returned by the upload API
  @Column({ nullable: true, length: 1000 })
  public portal_file_url: string;

  @Column({ nullable: true, length: 50 })
  public file_size: string;

  @Column({ nullable: true, type: 'jsonb' })
  public exploit_file_urls: unknown;

  // csv | excel
  @Column({ nullable: true, length: 50 })
  public validate_mode: string;

  @Column({ nullable: true, length: 50 })
  public processor_mode: string;

  // Status, logs, rows and upload results below are written by the file worker
  @Column({ nullable: true, length: 50 })
  public validation_status: string;

  @Column({ nullable: true, length: 50 })
  public convert_status: string;

  @Column({ nullable: true, type: 'int' })
  public convert_time: number;

  @Column({ nullable: true, type: 'jsonb' })
  public logs: unknown[];

  @Column({ nullable: true, type: 'jsonb' })
  public rows: unknown;

  @Column({ nullable: true })
  public back_date_mode: boolean;

  @Column({ nullable: true, length: 50 })
  public back_date_type: string;

  @Column({ nullable: true, type: 'int' })
  public back_date_file_id: number;

  @Column({ nullable: true, type: 'date' })
  public back_date_time: string;

  @Column({ nullable: true, default: false })
  public is_reuploaded: boolean;

  // Key in the storage of the workspace, used after approval
  @Column({ nullable: true, length: 2000 })
  public s3_destination_path: string;

  // Key of the original file in the portal bucket
  @Column({ nullable: true, length: 2000 })
  public s3_portal_destination_path: string;

  // Key of the CSV version in the portal bucket
  @Column({ nullable: true, length: 2000 })
  public converted_s3_destination_path: string;

  @Column({ nullable: true, length: 50 })
  public s3_upload_status: string;

  @Column({ nullable: true, type: 'jsonb' })
  public s3_upload_success: { description?: string }[];

  @Column({ nullable: true, type: 'jsonb' })
  public s3_upload_failed: { description?: string }[];

  @Column({ nullable: true, length: 50 })
  public sftp_upload_status: string;

  @Column({ nullable: true, type: 'int' })
  public approved_by_id: number;

  @Column({ nullable: true, type: 'timestamp' })
  public approved_at: Date;

  @Column({ nullable: true, type: 'int' })
  public rejected_by_id: number;

  @Column({ nullable: true, type: 'timestamp' })
  public rejected_at: Date;

  @Column({ nullable: true, length: 2000 })
  public rejection_reason: string;
}
