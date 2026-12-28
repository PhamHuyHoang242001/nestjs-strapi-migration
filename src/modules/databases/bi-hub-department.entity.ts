import { BaseAuthorUserSoftDeleteColumn } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// Org hierarchy: department level
@Entity('bi_hub_departments')
export class BiHubDepartment extends BaseAuthorUserSoftDeleteColumn {
  @Column({ nullable: false })
  public name: string;

  @Column({ nullable: true })
  public code: string;

  @Column({ nullable: true })
  public is_deleted: boolean;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  public description: string;

  @Column({ type: 'int', nullable: true })
  public division_id: number;

  @Column({ type: 'int', nullable: true })
  public center_id: number;

  @Column({ type: 'varchar', length: 50, nullable: true, default: 'active' })
  public status: string;
}
