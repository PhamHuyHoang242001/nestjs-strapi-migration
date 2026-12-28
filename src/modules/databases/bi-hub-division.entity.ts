import { BaseAuthorUserSoftDeleteColumn } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// Org hierarchy: division level
@Entity('bi_hub_divisions')
export class BiHubDivision extends BaseAuthorUserSoftDeleteColumn {
  @Column({ nullable: false })
  public name: string;

  @Column({ nullable: true })
  public code: string;

  @Column({ nullable: true })
  public is_deleted: boolean;

  @Column({ type: 'varchar', length: 1000, nullable: true })
  public description: string;

  @Column({ type: 'varchar', length: 50, nullable: true, default: 'active' })
  public status: string;
}
