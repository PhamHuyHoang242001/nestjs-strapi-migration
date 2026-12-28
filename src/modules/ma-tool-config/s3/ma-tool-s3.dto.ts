import { IdListQuery, MaToolListQueryDto } from '../common/ma-tool-list-query.dto';
import { Trim } from '@common/decorators/transforms.decorator';
import { PartialType } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsNumberString, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const REGIONS = ['ap-southeast-1'];

export class CreateMaToolS3Dto {
  @Trim()
  @IsNotEmpty()
  @MaxLength(255)
  bucketName: string;

  @Trim()
  @IsNotEmpty()
  @MaxLength(255)
  endPoint: string;

  @IsIn(REGIONS)
  region: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  // Empty clears it; otherwise S3 key characters only, without a slash at either end
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(/^(?!\/)[a-zA-Z0-9!_.*'()/-]*(?<!\/)$/, { message: "prefix is invalid or starts or ends with '/'" })
  prefix?: string;
}

export class UpdateMaToolS3Dto extends PartialType(CreateMaToolS3Dto) {}

export class SearchMaToolS3Dto extends MaToolListQueryDto {
  @IdListQuery()
  updatedByIds?: string;

  @IdListQuery()
  workspaceIds?: string;

  @IsOptional()
  @IsString()
  region?: string;

  @IsOptional()
  @IsNumberString({ no_symbols: true })
  biccDepartmentId?: string;

  // Sent by the old screens. It only chose which old permission list to check, so it has no effect now
  @IsOptional()
  @IsString()
  s3Type?: string;
}
