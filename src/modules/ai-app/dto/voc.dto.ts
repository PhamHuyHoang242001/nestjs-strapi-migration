import { VocHistoryProduct } from '@common/enums';
import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsNotEmpty, IsObject, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class FindVocHistoryDto {
  @ApiProperty({ example: '2026-01-31' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  readonly date: string;

  @ApiProperty({ required: false, enum: VocHistoryProduct, default: VocHistoryProduct.ALL })
  @IsOptional()
  @IsEnum(VocHistoryProduct)
  readonly type?: VocHistoryProduct;
}

export class VocWebhookDto {
  @ApiProperty({ example: '2026-01-31' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  readonly date: string;

  @ApiProperty({ enum: VocHistoryProduct })
  @IsEnum(VocHistoryProduct)
  readonly type: VocHistoryProduct;

  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  readonly name: string;

  @ApiProperty({ type: Object })
  @IsObject()
  readonly data: object;
}
