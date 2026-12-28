import { Trim } from '@common/decorators/transforms.decorator';
import { MaToolDataServiceCenterStatus, MaToolDataServiceCenterType } from '@common/enums/ma-tool.enums';
import { IdListQuery, MaToolListQueryDto } from '@modules/ma-tool-config/common/ma-tool-list-query.dto';
import { OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

// "/path", never "//host" or an absolute URL
const INTERNAL_PATH = /^(?!\/\/)\/[^\s\\]*$/;
const trimText = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateDataServiceCenterDto {
  @Trim()
  @MaxLength(52)
  @Matches(/^[A-Za-z0-9_]+$/)
  moduleCode: string;

  @Trim()
  @MaxLength(52)
  @Matches(/^[^\\/:*?"<>|]+$/)
  moduleName: string;

  // Only the ends are trimmed: line breaks inside the text stay
  @Transform(trimText)
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  description: string;

  @IsEnum(MaToolDataServiceCenterStatus)
  moduleStatus: MaToolDataServiceCenterStatus;

  @IsString()
  @Matches(/^\/(?!.*:\/\/)(?!.*www\.)[^\s]*$/)
  imageUrl: string;

  @Trim()
  @MaxLength(255)
  @Matches(INTERNAL_PATH)
  linkPortal: string;

  @IsOptional()
  @Transform(trimText)
  @IsString()
  @MaxLength(255)
  @Matches(INTERNAL_PATH)
  linkCms?: string;

  @IsArray()
  @ArrayUnique()
  @IsInt({ each: true })
  @IsPositive({ each: true })
  groupAdmins: number[];

  @Trim()
  @MaxLength(26)
  @Matches(/^[\p{L}\s]+$/u)
  callToActionText: string;

  @IsOptional()
  @IsEnum(MaToolDataServiceCenterType)
  dataType?: MaToolDataServiceCenterType;
}

// The code never changes; a code sent by the old form is ignored
export class UpdateDataServiceCenterDto extends PartialType(OmitType(CreateDataServiceCenterDto, ['moduleCode'])) {}

class DataServiceCenterFilterDto extends MaToolListQueryDto {
  @IdListQuery()
  updatedByIds?: string;

  @IdListQuery()
  groupAdminIds?: string;
}

export class SearchDataServiceCenterAdminDto extends DataServiceCenterFilterDto {
  @IsOptional()
  @IsEnum(MaToolDataServiceCenterStatus)
  status?: MaToolDataServiceCenterStatus;
}

export class SearchDataServiceCenterDto extends DataServiceCenterFilterDto {
  @IsOptional()
  @IsString()
  isBookmark?: string;

  @IsOptional()
  @IsEnum(MaToolDataServiceCenterType)
  dataType?: MaToolDataServiceCenterType;
}

export class BookmarkDataServiceCenterDto {
  @Type(() => Number)
  @IsInt()
  moduleId: number;
}
