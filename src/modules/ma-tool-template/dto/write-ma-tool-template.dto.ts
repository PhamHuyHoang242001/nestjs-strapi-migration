import {
  MaToolFrequency,
  MaToolTemplateStatus,
  MaToolUploadMethod,
} from '@common/enums/ma-tool.enums';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { MaToolSheetDto } from './ma-tool-sheet.dto';

export class CreateMaToolTemplateDto {
  @ApiProperty({ description: 'Letters, digits, spaces and underscores' })
  @IsString()
  @IsNotEmpty()
  readonly name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly description?: string;

  @ApiProperty({ required: false, description: 'Path that starts with /' })
  @IsOptional()
  @IsString()
  readonly imageUrl?: string;

  @ApiProperty({ enum: MaToolUploadMethod })
  @IsEnum(MaToolUploadMethod)
  readonly uploadMethod: MaToolUploadMethod;

  @ApiProperty({ required: false, enum: MaToolFrequency })
  @IsOptional()
  @IsEnum(MaToolFrequency)
  readonly uploadDateFrequency?: MaToolFrequency;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly workspaceId: number;

  @ApiProperty({ required: false, type: [Number], description: 'Workspaces that may use the data' })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  readonly exploitWorkspaceIds?: number[];

  @ApiProperty({ required: false, type: [Number], description: 'Members of the workspace' })
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  readonly ownerIds?: number[];

  @ApiProperty({ type: [Number], description: 'Members of the workspace' })
  @IsArray()
  @IsInt({ each: true })
  readonly uploaderIds: number[];

  @ApiProperty({ type: [Number], description: 'Members of the workspace, none of them an uploader' })
  @IsArray()
  @IsInt({ each: true })
  readonly approverIds: number[];

  @ApiProperty()
  @IsDateString()
  readonly requestActiveAt: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  readonly sendingDate?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsDateString()
  readonly endingDate?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  readonly isConvert?: boolean;

  @ApiProperty({ type: [MaToolSheetDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MaToolSheetDto)
  readonly sheets: MaToolSheetDto[];

  @ApiProperty({ required: false, enum: MaToolTemplateStatus, description: "'draft' or 'submit' on create" })
  @IsOptional()
  @IsEnum(MaToolTemplateStatus)
  readonly status?: MaToolTemplateStatus;
}

export class UpdateMaToolTemplateDto extends PartialType(CreateMaToolTemplateDto) {}

const { APPROVAL, REJECTED, ACTIVE, INACTIVE } = MaToolTemplateStatus;

export class UpdateMaToolTemplateStatusDto {
  @ApiProperty({ enum: [APPROVAL, REJECTED, ACTIVE, INACTIVE] })
  @IsIn([APPROVAL, REJECTED, ACTIVE, INACTIVE])
  readonly status: MaToolTemplateStatus;

  @ApiProperty({ required: false, description: 'Default: today' })
  @IsOptional()
  @IsDateString()
  readonly activatedAt?: string;

  @ApiProperty({ required: false, description: 'Default: today' })
  @IsOptional()
  @IsDateString()
  readonly inactivatedAt?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly reason?: string;
}

export class BulkUpdateMaToolTemplateStatusDto {
  @ApiProperty({ type: [Number] })
  @ArrayNotEmpty()
  @IsInt({ each: true })
  readonly ids: number[];

  @ApiProperty({ enum: [APPROVAL, REJECTED] })
  @IsIn([APPROVAL, REJECTED])
  readonly status: MaToolTemplateStatus;

  @ApiProperty({ required: false, description: 'Default: today' })
  @IsOptional()
  @IsDateString()
  readonly activatedAt?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly reason?: string;
}

export class BookmarkMaToolTemplateDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly templateId: number;
}
