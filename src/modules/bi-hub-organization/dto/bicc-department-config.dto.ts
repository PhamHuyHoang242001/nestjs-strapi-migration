import { PageQueryDto } from '@modules/bi-hub-descriptive-report/dto/search-descriptive-report.dto';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const trimText = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SearchBiccDepartmentConfigDto extends PageQueryDto {
  @ApiProperty({ required: false, description: 'Comma-separated S3 bucket IDs' })
  @IsOptional()
  @IsString()
  readonly s3Ids?: string;
}

export class SearchPortalBiccDepartmentDto extends PageQueryDto {
  @ApiProperty({ required: false, description: 'true = only departments the caller can open' })
  @IsOptional()
  @IsString()
  readonly isEnable?: string;
}

// Sent as multipart/form-data next to the image, so every value arrives as text
export class CreateBiccDepartmentConfigDto {
  @ApiProperty()
  @Transform(trimText)
  @IsNotEmpty()
  @IsString()
  @MaxLength(50)
  readonly name: string;

  @ApiProperty({ description: 'Letters and digits only' })
  @Transform(trimText)
  @IsString()
  @Matches(/^[a-zA-Z0-9]+$/)
  @MaxLength(10)
  readonly code: string;

  @ApiProperty({ required: false, description: 'Comma-separated S3 bucket IDs; an empty value removes every link' })
  @IsOptional()
  @IsString()
  readonly s3Ids?: string;
}

export class UpdateBiccDepartmentConfigDto extends PartialType(CreateBiccDepartmentConfigDto) {}
