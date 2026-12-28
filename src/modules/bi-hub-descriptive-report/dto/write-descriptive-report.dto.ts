import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { MAX_SUPPORTERS } from '../descriptive-report.constants';

// The FE sends id lists as "1,2,3". Arrays pass through because the body is transformed twice (two global pipes).
const ToIds = () =>
  Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string') return value;
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map(Number);
  });

const ToId = () =>
  Transform(({ value }: { value: unknown }) => (value === undefined || value === null || value === '' ? undefined : Number(value)));

const EmptyToUndefined = () =>
  Transform(({ value }: { value: unknown }) => (value === null || value === '' ? undefined : value));

export class DescriptiveFileDto {
  @ApiProperty({ required: false, nullable: true, description: 'null removes the current file' })
  @IsOptional()
  @IsString()
  readonly fileUrl?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly name?: string;

  @ApiProperty({ required: false, description: 'power_bi | superset | a file extension' })
  @IsOptional()
  @IsString()
  readonly type?: string;
}

// POST /admin/bi-hub/report. Rules that depend on reportType are checked in the write service.
export class CreateDescriptiveReportDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  readonly name: string;

  @ApiProperty({ description: 'Email of the requester' })
  @EmptyToUndefined()
  @IsEmail()
  readonly requester: string;

  @ApiProperty({ description: 'Comma-separated PIC user IDs' })
  @ToIds()
  @IsArray()
  @IsInt({ each: true })
  readonly pic: number[];

  @ApiProperty({ required: false, description: 'Comma-separated supporter user IDs, at most 10' })
  @ToIds()
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_SUPPORTERS)
  @IsInt({ each: true })
  readonly subAdmin?: number[];

  @ApiProperty({ required: false, description: 'Comma-separated label IDs' })
  @ToIds()
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  readonly labels?: number[];

  @ApiProperty({ enum: ['adhoc', 'regular'] })
  @EmptyToUndefined()
  @IsIn(['adhoc', 'regular'])
  readonly reportType: string;

  @ApiProperty({ enum: ['ongoing', 'closed'] })
  @EmptyToUndefined()
  @IsIn(['ongoing', 'closed'])
  readonly reportStatus: string;

  @ApiProperty({ enum: ['active', 'inactive'] })
  @EmptyToUndefined()
  @IsIn(['active', 'inactive'])
  readonly reportStatusActive: string;

  @ApiProperty()
  @ToId()
  @IsInt()
  readonly biccDepartment: number;

  @ApiProperty()
  @ToId()
  @IsInt()
  readonly division: number;

  @ApiProperty()
  @ToId()
  @IsInt()
  readonly center: number;

  @ApiProperty()
  @ToId()
  @IsInt()
  readonly department: number;

  @ApiProperty()
  @IsBoolean()
  readonly isSensitive: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly description?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly dim?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly fact?: string;

  @ApiProperty({ required: false, description: 'Required for ad-hoc reports' })
  @EmptyToUndefined()
  @IsOptional()
  @IsDateString()
  readonly orderDate?: string;

  @ApiProperty({ required: false, description: 'Required for ad-hoc reports' })
  @EmptyToUndefined()
  @IsOptional()
  @IsDateString()
  readonly dueDate?: string;

  @ApiProperty({ required: false, description: 'Required for regular reports' })
  @EmptyToUndefined()
  @IsOptional()
  @IsDateString()
  readonly sendingDate?: string;

  @ApiProperty({ required: false, nullable: true, description: 'Required for manual regular reports; null clears it' })
  @IsOptional()
  @IsDateString()
  readonly endingDate?: string | null;

  @ApiProperty({ required: false })
  @EmptyToUndefined()
  @IsOptional()
  @IsIn(['daily', 'weekly', 'bi_weekly', 'monthly', 'quaterly', 'semi_annual', 'yearly'])
  readonly frequency?: string;

  @ApiProperty({ required: false })
  @EmptyToUndefined()
  @IsOptional()
  @IsIn(['auto', 'manual'])
  readonly regularType?: string;

  @ApiProperty({ required: false, type: DescriptiveFileDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DescriptiveFileDto)
  readonly file?: DescriptiveFileDto;
}

// PATCH /admin/bi-hub/report/:id
export class UpdateDescriptiveReportDto extends PartialType(CreateDescriptiveReportDto) {}

export class DeleteManyDescriptiveReportDto {
  @ApiProperty({ description: 'Comma-separated report IDs' })
  @IsNotEmpty()
  @IsString()
  readonly ids: string;
}
