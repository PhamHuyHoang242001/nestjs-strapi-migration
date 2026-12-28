import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// User named as template approver of an MA Tool workspace. Information only: it grants no access.
@Entity('ma_tool_workspace_approvers')
export class MaToolWorkspaceApprover extends BaseSoftDeleteEntity {
  @Column({ type: 'int' })
  public user_id: number;

  @Column({ type: 'int' })
  public workspace_id: number;
}
