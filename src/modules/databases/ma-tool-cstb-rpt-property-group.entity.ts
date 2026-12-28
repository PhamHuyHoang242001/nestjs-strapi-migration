import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// Groups (roles) named on a report config. Information only: access comes from data_access rules
@Entity('ma_tool_cstb_rpt_property_groups')
export class MaToolCstbRptPropertyGroup extends BaseSoftDeleteEntity {
  @Column({ type: 'int' })
  public report_id: number;

  @Column({ type: 'int' })
  public role_id: number;
}
