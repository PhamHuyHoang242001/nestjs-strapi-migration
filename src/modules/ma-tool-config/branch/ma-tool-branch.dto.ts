import { MaToolBranchConfigStatus } from '@common/enums/ma-tool.enums';
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsOptional, IsString } from 'class-validator';
import { IdListQuery, MaToolListQueryDto } from '../common/ma-tool-list-query.dto';

const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.toLowerCase() : value);

export class BranchFilterDto extends MaToolListQueryDto {
  @IsOptional()
  @Transform(lower)
  @IsEnum(MaToolBranchConfigStatus)
  status?: MaToolBranchConfigStatus;
}

export class SearchBranchDto extends BranchFilterDto {
  @IdListQuery()
  primaryIds?: string;
}

export type DownloadType = 'all' | 'multiple';

export class DownloadBranchDto extends BranchFilterDto {
  @IdListQuery()
  ids?: string;

  @IsOptional()
  @IsIn(['all', 'multiple'])
  download_type?: DownloadType;

  @IdListQuery()
  primaryUserIds?: string;
}

export class DownloadBranchUserDto extends MaToolListQueryDto {
  @IdListQuery()
  ids?: string;

  @IsOptional()
  @IsIn(['all', 'multiple'])
  download_type?: DownloadType;

  @IdListQuery()
  userIds?: string;
}

export class OwnBranchQueryDto {
  @IsOptional()
  @IsString()
  sortField?: string;

  @IsOptional()
  @IsString()
  sortValue?: string;
}
