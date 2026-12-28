import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// Service-level configuration for MA Tool (conversion services, storage endpoints)
@Entity('ma_tool_service_configs')
export class MaToolServiceConfig extends BaseSoftDeleteEntity {
  @Column({ nullable: true })
  public service_code: string;

  @Column({ nullable: true })
  public service_name: string;

  @Column({ nullable: true })
  public config_key: string;

  @Column({ nullable: true, type: 'jsonb' })
  public config_value: object;

  @Column({ nullable: true, type: 'text', select: false })
  public service_description: string;

  // Secret. Never loaded unless a query names it: other modules join this table and return the whole row
  @Column({ nullable: true, type: 'text', select: false })
  public service_token: string;

  @Column({ nullable: true, type: 'varchar', length: 20, select: false })
  public input_type: string;

  @Column({ nullable: true, type: 'int', select: false })
  public input_s3_id: number;

  @Column({ nullable: true, type: 'varchar', length: 20, select: false })
  public output_type: string;

  @Column({ nullable: true, type: 'int', select: false })
  public output_s3_id: number;

  // Users who created / last changed the row: plain ids, no relation
  @Column({ nullable: true, type: 'int', select: false })
  public created_by_user_id: number;

  @Column({ nullable: true, type: 'int', select: false })
  public updated_by_user_id: number;
}
