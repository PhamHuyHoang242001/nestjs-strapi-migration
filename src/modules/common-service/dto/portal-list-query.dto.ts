import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export const MAX_INT = 2147483647;

// Keyword and sort, for the portal lists that return every row
export class PortalSearchQueryDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly keyword?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly sortField?: string;

  @ApiProperty({ required: false, description: 'ASC | DESC' })
  @IsOptional()
  @IsString()
  readonly sortValue?: string;
}

export class PortalListQueryDto extends PortalSearchQueryDto {
  @ApiProperty({ required: false, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  readonly page?: number;

  @ApiProperty({ required: false, default: 10, description: 'At most 100 rows are returned' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  readonly limit?: number;
}
