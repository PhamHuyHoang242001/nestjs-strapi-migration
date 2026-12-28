import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDefined, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { MAX_RATE } from '../descriptive-report.constants';

export class ReportIdDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  readonly reportId: number;
}

export class RateReportDto extends ReportIdDto {
  @ApiProperty({ minimum: 1, maximum: MAX_RATE })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_RATE)
  readonly rate: number;
}

export class CreateTagDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  readonly tagName: string;

  @ApiProperty({ enum: ['adhoc', 'regular'] })
  @IsIn(['adhoc', 'regular'])
  readonly reportType: string;
}

export class ReportFilterOptionsDto {
  @ApiProperty({ required: false, enum: ['adhoc', 'regular'] })
  @IsOptional()
  @IsIn(['adhoc', 'regular'])
  readonly type?: string;
}

export class SaveReportConfigDto {
  @ApiProperty({ enum: ['adhoc', 'regular'] })
  @IsIn(['adhoc', 'regular'])
  readonly type: 'adhoc' | 'regular';

  @ApiProperty({ description: 'Column settings as the FE stores them' })
  @IsDefined()
  readonly value: unknown;
}
