import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { MaToolValidationColumnType } from '@common/enums/ma-tool.enums';
import { Column, Entity } from 'typeorm';

// Global validation configuration defining rules for MA Tool data validation
@Entity('ma_tool_validation_configs')
export class MaToolValidationConfig extends BaseSoftDeleteEntity {
  @Column({ nullable: true })
  public name: string;

  @Column({ nullable: true })
  public key: string;

  @Column({ nullable: true })
  public short_desc: string;

  @Column({ nullable: true })
  public default_value: string;

  @Column({ nullable: true })
  public description: string;

  @Column({ nullable: true, type: 'varchar' })
  public input_type: MaToolValidationColumnType;

  // Column types the rule may be used on, e.g. ["text", "number"]
  @Column({ nullable: true, type: 'jsonb' })
  public column_types: string[];

  @Column({ nullable: true })
  public rule_name: string;

  @Column({ nullable: true })
  public rule_type: string;

  @Column({ nullable: true, type: 'jsonb' })
  public rule_condition: object;

  @Column({ nullable: true })
  public error_message: string;
}
