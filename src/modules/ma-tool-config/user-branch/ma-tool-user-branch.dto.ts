import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
} from 'class-validator';
import { DownloadType } from '../branch/ma-tool-branch.dto';
import { IdListQuery, MaToolListQueryDto } from '../common/ma-tool-list-query.dto';

export class EditUserBranchDto {
  @IsInt()
  primaryBranchId: number;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsInt({ each: true })
  crossBranchIds: number[];
}

export class AssignUserBranchDto extends EditUserBranchDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsInt({ each: true })
  userIds: number[];
}

export class SearchUserBranchDto extends MaToolListQueryDto {
  @IdListQuery()
  primaryBranchIds?: string;

  @IdListQuery()
  crossBranchIds?: string;

  @IdListQuery()
  updatedIds?: string;
}

export class DownloadUserBranchDto extends SearchUserBranchDto {
  @IdListQuery()
  ids?: string;

  @IsOptional()
  @IsIn(['all', 'multiple'])
  download_type?: DownloadType;
}

export class UserIdQueryDto {
  @IsNumberString({ no_symbols: true })
  userId: string;
}

export class SearchUserBranchHistoryDto extends MaToolListQueryDto {
  @IsNumberString({ no_symbols: true })
  userId: string;

  @IdListQuery()
  updatedByIds?: string;
}
