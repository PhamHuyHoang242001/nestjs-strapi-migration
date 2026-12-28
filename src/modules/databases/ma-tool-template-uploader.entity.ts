import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// User named as document uploader of an MA Tool template. Information only: it grants no access.
@Entity('ma_tool_template_uploaders')
export class MaToolTemplateUploader extends BaseSoftDeleteEntity {
  @Column({ type: 'int' })
  public user_id: number;

  @Column({ type: 'int' })
  public template_id: number;
}
