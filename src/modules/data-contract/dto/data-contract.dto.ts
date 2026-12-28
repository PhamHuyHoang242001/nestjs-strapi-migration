import { MAX_INT } from '@modules/common-service/dto/portal-list-query.dto';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class SearchDataContractDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly query?: string;

  @ApiProperty({ required: false, default: 10, description: 'At most 100 rows are returned' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  readonly limit?: number;

  @ApiProperty({ required: false, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_INT)
  readonly offset?: number;
}

export class SubscribeDataContractDto {
  @ApiProperty({ description: '`document_id` (or id) of the data contract' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  readonly dataContractDocumentId: number;
}
