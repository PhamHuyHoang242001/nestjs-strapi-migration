import { MAX_INT, PortalListQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class SearchAiAppDto extends PortalListQueryDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  readonly categoryId?: number;

  @ApiProperty({ required: false, description: '1 = only the apps the caller bookmarked' })
  @IsOptional()
  @IsIn(['0', '1'])
  readonly isSaveBookmark?: string;
}

export class LikeAiAppDto {
  @ApiProperty({ description: 'Above 0 = like, otherwise remove the like' })
  @IsNumber()
  readonly quantity: number;
}

export class BookmarkAiAppDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  readonly is_save_bookmark?: boolean;
}

export class ExtractFileDto {
  @ApiProperty({ description: 'Absolute link of a file uploaded with /custom-upload' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(2000)
  readonly url: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  readonly filename?: string;
}

export class CustomProfileDto {
  @ApiProperty({ type: [Object] })
  @IsArray()
  @ArrayNotEmpty()
  @IsObject({ each: true })
  readonly dataframe_records: object[];
}
