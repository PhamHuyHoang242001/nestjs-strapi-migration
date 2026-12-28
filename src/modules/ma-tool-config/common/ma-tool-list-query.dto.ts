import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsNumberString, IsOptional, IsString, MaxLength } from 'class-validator';

// "1,2,3" or `ids[]=1&ids[]=2`, always handed to the service as "1,2,3"
export const IdListQuery = () =>
  applyDecorators(
    ApiPropertyOptional({ description: 'Comma separated ids' }),
    Transform(({ value }: { value: unknown }) => (Array.isArray(value) ? value.join(',') : value)),
    IsOptional(),
    IsString(),
  );

export class MaToolListQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  keyword?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  page?: string;

  @ApiPropertyOptional({ description: 'Max 200' })
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  limit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  sortField?: string;

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'] })
  @IsOptional()
  @IsString()
  sortValue?: string;
}

export class DeleteManyQueryDto {
  @Transform(({ value }: { value: unknown }) => (Array.isArray(value) ? value.join(',') : value))
  @IsNotEmpty()
  @IsString()
  ids: string;
}
