import { MaToolPageQueryDto } from '@modules/ma-tool-workspace/dto';
import { ApiProperty } from '@nestjs/swagger';
import { IsNumberString, IsOptional, IsString } from 'class-validator';

// Filters the list and the status counters share
export class MaToolTemplateFilterDto extends MaToolPageQueryDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  readonly workspaceId?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly createdByIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly updatedByIds?: string;

  @ApiProperty({ required: false, description: "'true' = only templates the caller bookmarked" })
  @IsOptional()
  @IsString()
  readonly isBookmark?: string;
}

export class SearchMaToolTemplateDto extends MaToolTemplateFilterDto {
  @ApiProperty({ required: false, description: 'Comma-separated template statuses' })
  @IsOptional()
  @IsString()
  readonly status?: string;

  @ApiProperty({ required: false, description: "'true' = only templates that name the caller as uploader" })
  @IsOptional()
  @IsString()
  readonly isUploaderDocument?: string;
}

export class SearchMaToolTemplateHistoryDto extends MaToolPageQueryDto {
  @ApiProperty()
  @IsNumberString({ no_symbols: true })
  readonly templateId: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly updatedByIds?: string;
}
