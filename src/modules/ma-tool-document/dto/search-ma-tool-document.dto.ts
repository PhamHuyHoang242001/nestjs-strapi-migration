import { MaToolUploadMethod } from '@common/enums/ma-tool.enums';
import { PageQueryDto } from '@modules/bi-hub-descriptive-report/dto';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsBooleanString,
  IsDateString,
  IsEnum,
  IsNumberString,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { DocumentStatus } from '../ma-tool-document.constants';

// Filters shared by the list and the status counters
export class DocumentFilterDto extends PageQueryDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  @MaxLength(9)
  readonly workspaceId?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  @MaxLength(9)
  readonly templateId?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly createdByIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly updatedByIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly approvedByIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly rejectedByIds?: string;

  @ApiProperty({ required: false, enum: MaToolUploadMethod })
  @IsOptional()
  @IsEnum(MaToolUploadMethod)
  readonly uploadMethod?: MaToolUploadMethod;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  readonly s3UploadStatus?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  readonly backDateType?: string;

  @ApiProperty({ required: false, description: 'true | false' })
  @IsOptional()
  @IsBooleanString()
  readonly backDateMode?: string;

  @ApiProperty({ required: false, description: 'Used only together with endDateApproval' })
  @IsOptional()
  @IsDateString()
  readonly startDateApproval?: string;

  @ApiProperty({ required: false, description: 'Used only together with startDateApproval' })
  @IsOptional()
  @IsDateString()
  readonly endDateApproval?: string;
}

export class SearchDocumentDto extends DocumentFilterDto {
  @ApiProperty({ required: false, enum: DocumentStatus })
  @IsOptional()
  @IsEnum(DocumentStatus)
  readonly documentStatus?: DocumentStatus;

  @ApiProperty({ required: false, description: 'true | false' })
  @IsOptional()
  @IsBooleanString()
  readonly isReuploaded?: string;
}

export class UploadStatusQueryDto {
  @ApiProperty({ required: false, description: 'Comma-separated document IDs' })
  @IsOptional()
  @IsString()
  readonly ids?: string;
}
