import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { DataHubStatus } from './data-hub-enums';
import { DataHubLogicalTerm } from './data-hub-logical-term.entity';

// Physical term of a source table, shared by every service whose active version links it; code is unique inside
// its source table. May be unmapped (logical_term_id null). Inactive terms cannot be put on a service.
@Entity('data_hub_physical_terms')
export class DataHubPhysicalTerm extends BaseSoftDeleteEntity {
  @Column({ type: 'varchar', length: 255 })
  public code: string;

  @Column({ type: 'text' })
  public technical_description: string;

  // Data Type of the column (free text); NULL only on terms created before the field existed.
  @Column({ type: 'varchar', length: 100, nullable: true })
  public data_type: string | null;

  @Column({ type: 'boolean', default: false })
  public is_required: boolean;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  public example_value: string | null;

  @Column({ type: 'int', nullable: true })
  public logical_term_id: number | null;

  @Column({ type: 'int' })
  public source_table_id: number;

  @Column({ type: 'varchar', length: 50, default: DataHubStatus.ACTIVE })
  public status: DataHubStatus;

  @Column({ type: 'int' })
  public created_by: number;

  @Column({ type: 'int', nullable: true })
  public updated_by: number | null;

  @ManyToOne(() => DataHubLogicalTerm, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'logical_term_id' })
  public logical_term?: DataHubLogicalTerm | null;
}
