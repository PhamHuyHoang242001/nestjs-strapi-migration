import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// User named as administrator of an MA Tool workspace. Information only: it grants no access.
@Entity('ma_tool_workspace_admins')
export class MaToolWorkspaceAdmin extends BaseSoftDeleteEntity {
  @Column({ type: 'int' })
  public user_id: number;

  @Column({ type: 'int' })
  public workspace_id: number;
}
