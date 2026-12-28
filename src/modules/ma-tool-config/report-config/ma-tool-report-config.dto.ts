import { ArrayUnique, IsArray, IsIn, IsInt, IsNumberString, IsOptional, IsString } from 'class-validator';
import { IdListQuery, MaToolListQueryDto } from '../common/ma-tool-list-query.dto';

export class SearchReportConfigDto extends MaToolListQueryDto {
  // Comma separated frequency codes: D, M, Q, Y, M3, Y2
  @IdListQuery()
  frqCode?: string;

  @IdListQuery()
  groupUsers?: string;

  @IdListQuery()
  updatedIds?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  status?: string;
}

export class UpdateReportConfigDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  groupIds?: number[];
}

export class OwnReportQueryDto {
  @IsOptional()
  @IsString()
  frqCode?: string;
}

export class SearchReportConfigHistoryDto extends MaToolListQueryDto {
  @IsNumberString({ no_symbols: true })
  reportConfigId: string;

  @IdListQuery()
  updatedByIds?: string;
}
