import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity } from 'typeorm';

// Link: a topic belongs to one or more groups
@Entity('winnovate_topics_groups')
export class WinnovateTopicGroup extends BaseSoftDeleteEntity {
  @Column({ type: 'int', nullable: false })
  public winnovate_topic_id: number;

  @Column({ type: 'int', nullable: false })
  public winnovate_group_id: number;
}
