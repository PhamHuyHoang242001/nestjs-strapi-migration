import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// Admin groups (roles) named on a data service center. Information only: access comes from permission codes
@Entity('ma_tool_data_service_center_group_admins')
export class MaToolDataServiceCenterGroupAdmin extends BaseSoftDeleteEntity {
  @Column({ type: 'int' })
  public center_id: number;

  @Column({ type: 'int' })
  public role_id: number;
}
