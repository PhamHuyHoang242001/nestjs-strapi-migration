import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { MAX_INT } from './portal-list-query.dto';

export class GenerateMediaHashDto {
  @ApiProperty({ required: false, description: 'Record that holds the file; not needed for a config file' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  readonly data_id?: number;

  @ApiProperty({ description: 'Kind of record, e.g. ai_app' })
  @IsNotEmpty()
  @IsString()
  @MaxLength(100)
  readonly data_type: string;

  @ApiProperty({ required: false, description: 'Config key' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly key?: string;
}
