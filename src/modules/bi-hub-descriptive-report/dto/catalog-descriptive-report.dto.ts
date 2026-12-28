import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from './search-descriptive-report.dto';

export class LabelDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  readonly name: string;
}

export class DeleteIdsDto {
  @ApiProperty({ description: 'Comma-separated IDs' })
  @IsNotEmpty()
  @IsString()
  readonly ids: string;
}

export class DeleteIdDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  readonly id: number;
}

// Body for division, center and department; which parents are required depends on the unit
export class CreateBuUnitDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  @MaxLength(50)
  readonly name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly description?: string;

  @ApiProperty({ required: false, description: 'Required for center and department' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  readonly divisionId?: number;

  @ApiProperty({ required: false, description: 'Required for department' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  readonly centerId?: number;
}

export class UpdateBuUnitDto extends PartialType(CreateBuUnitDto) {}

export class SearchBuInfoDto extends PageQueryDto {
  @ApiProperty({ required: false, description: 'Comma-separated IDs' })
  @IsOptional()
  @IsString()
  readonly divisionIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated IDs' })
  @IsOptional()
  @IsString()
  readonly centerIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated IDs' })
  @IsOptional()
  @IsString()
  readonly departmentIds?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly divisionsName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly centersName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly departmentsName?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly divisionsDescription?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly centersDescription?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly departmentsDescription?: string;

  @ApiProperty({ required: false, description: 'true = only rows that reach a department' })
  @IsOptional()
  @IsString()
  readonly existingDepartment?: string;
}

export class DeleteBuInfoDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly divisionIdsReq?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly centerIdsReq?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly departmentIdsReq?: string;
}
