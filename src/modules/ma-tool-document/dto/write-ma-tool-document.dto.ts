import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';
import { BACK_DATE_REUPDATE, DocumentStatus, MAX_STATUS_BATCH } from '../ma-tool-document.constants';

// The upload form sends '' for a back date it does not use
const EmptyAsUndefined = () =>
  Transform(({ value }: { value: unknown }) => (value === '' || value === null ? undefined : value));

export class CreateDocumentDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  readonly workspaceId: number;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  readonly templateId: number;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  readonly name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  readonly description?: string;

  @ApiProperty({ description: 'Path returned by the upload API, e.g. /uploads/a.xlsx' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  readonly fileUrl: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'number' ? String(value) : value))
  @IsString()
  @MaxLength(50)
  readonly fileSize?: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  readonly fileNameOriginal: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  readonly backDateMode?: boolean;

  @ApiProperty({ required: false, enum: [BACK_DATE_REUPDATE] })
  @EmptyAsUndefined()
  @IsOptional()
  @IsIn([BACK_DATE_REUPDATE])
  readonly backDateType?: string;

  @ApiProperty({ required: false, description: 'Older document of the same template that this one replaces' })
  @EmptyAsUndefined()
  @IsOptional()
  @IsInt()
  @IsPositive()
  readonly backDateFileId?: number;

  @ApiProperty({ required: false, description: 'Must be before today' })
  @EmptyAsUndefined()
  @IsOptional()
  @IsDateString()
  readonly backDateTime?: string;
}

export class UpdateDocumentDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  readonly description?: string;
}

export class UpdateDocumentStatusDto {
  @ApiProperty({ type: [Number] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_STATUS_BATCH)
  @IsInt({ each: true })
  @IsPositive({ each: true })
  readonly ids: number[];

  @ApiProperty({ enum: [DocumentStatus.SUBMIT, DocumentStatus.APPROVAL, DocumentStatus.REJECTED] })
  @IsIn([DocumentStatus.SUBMIT, DocumentStatus.APPROVAL, DocumentStatus.REJECTED])
  readonly status: DocumentStatus;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  readonly rejectionReason?: string;
}
