import { BaseSoftDeleteEntity } from '@configuration/base-entity';
import { Column, Entity, OneToMany } from 'typeorm';
import { MaToolWorkspace } from './ma-tool-workspace.entity';

// S3 bucket configuration for MA Tool file storage
@Entity('ma_tool_s3')
export class MaToolS3 extends BaseSoftDeleteEntity {
  @Column({ nullable: true })
  public bucket_name: string;

  @Column({ nullable: true })
  public aws_region: string;

  @Column({ nullable: true })
  public endpoint_url: string;

  @Column({ nullable: true })
  public s3_status: string;

  @Column({ nullable: true })
  public description: string;

  @Column({ nullable: true })
  public prefix: string;

  // Never loaded unless a query names it
  @Column({ nullable: true, select: false })
  public role_arn: string;

  // Users who created / last changed the row: plain ids, no relation
  @Column({ nullable: true, type: 'int', select: false })
  public created_by_user_id: number;

  @Column({ nullable: true, type: 'int', select: false })
  public updated_by_user_id: number;

  @Column({ nullable: true })
  public is_deleted: boolean;

  // Reverse: workspaces using this S3 bucket
  @OneToMany(() => MaToolWorkspace, (w) => w.s3)
  public workspaces: MaToolWorkspace[];
}
