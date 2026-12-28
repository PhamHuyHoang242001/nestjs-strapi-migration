import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { MaToolMappingUserBranch } from './ma-tool-mapping-user-branch.entity';

// Audit history for changes to a user-branch mapping in MA Tool
@Entity('ma_tool_mapping_user_branch_histories')
export class MaToolMappingUserBranchHistory extends BaseSoftDeleteEntity {
  @Column({ nullable: true })
  public action: string;

  @Column({ nullable: true, type: 'timestamp without time zone' })
  public action_at: Date;

  // User whose branches changed. One row covers all branches of that user, so it has no single mapping
  @Column({ nullable: true, type: 'int' })
  public user_id: number;

  @Column({ nullable: true, type: 'jsonb' })
  public change_log: object;

  // Users who created / last changed the row: plain ids, no relation
  @Column({ nullable: true, type: 'int', select: false })
  public created_by_user_id: number;

  @Column({ nullable: true, type: 'int', select: false })
  public updated_by_user_id: number;

  // FK to ma_tool_mapping_user_branches
  @Column({ nullable: true, type: 'int' })
  public mapping_id: number;

  @ManyToOne(() => MaToolMappingUserBranch, (m) => m.histories)
  @JoinColumn({ name: 'mapping_id' })
  public mapping: MaToolMappingUserBranch;
}
