import { MaToolServiceConfigStorageType } from '@common/enums/ma-tool.enums';
import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { IdListQuery, MaToolListQueryDto } from '../common/ma-tool-list-query.dto';

export class CreateMaToolServiceDto {
  @IsString()
  @MaxLength(255)
  @Matches(/^[\p{L}\p{N}\-_]+(?:\s+[\p{L}\p{N}\-_]+)*$/u)
  serviceName: string;

  @IsString()
  @Matches(/^[A-Za-z0-9\-_]{1,50}$/)
  serviceCode: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  serviceDescription?: string;

  @IsOptional()
  @IsEnum(MaToolServiceConfigStorageType)
  inputType?: MaToolServiceConfigStorageType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  inputS3?: number;

  @IsOptional()
  @IsEnum(MaToolServiceConfigStorageType)
  outputType?: MaToolServiceConfigStorageType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  outputS3?: number;
}

export class UpdateMaToolServiceDto extends PartialType(CreateMaToolServiceDto) {}

export class SearchMaToolServiceDto extends MaToolListQueryDto {
  @IdListQuery()
  updatedIds?: string;
}
