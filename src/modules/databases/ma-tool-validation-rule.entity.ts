import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity, JoinColumn, ManyToOne } from 'typeorm';
import { MaToolSheetColumn } from './ma-tool-sheet-column.entity';
import { MaToolValidationConfig } from './ma-tool-validation-config.entity';

// Validation rule applied to MA Tool sheet data
@Entity('ma_tool_validation_rules')
export class MaToolValidationRule extends BaseSoftDeleteEntity {
  @Column({ nullable: true, type: 'jsonb' })
  public rule_value: any;

  @Column({ nullable: true, type: 'int' })
  public sheet_column_id: number;

  @ManyToOne(() => MaToolSheetColumn, (c) => c.validation_rules)
  @JoinColumn({ name: 'sheet_column_id' })
  public sheet_column: MaToolSheetColumn;

  @Column({ nullable: true, type: 'int' })
  public validation_rule_config_id: number;

  @ManyToOne(() => MaToolValidationConfig)
  @JoinColumn({ name: 'validation_rule_config_id' })
  public validation_rule_config: MaToolValidationConfig;

  @Column({ nullable: true })
  public rule_name: string;

  @Column({ nullable: true })
  public rule_type: string;

  @Column({ nullable: true, type: 'jsonb' })
  public rule_condition: object;
}
