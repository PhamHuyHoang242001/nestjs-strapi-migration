import { NewsType } from '@common/enums';
import { PortalListQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class SearchNewsDto extends PortalListQueryDto {}

export class CreateNewsDto {
  @ApiProperty({ maxLength: 254 })
  @Trim()
  @IsNotEmpty()
  @IsString()
  @MaxLength(254)
  readonly title: string;

  @ApiProperty({ enum: NewsType })
  @IsEnum(NewsType)
  readonly type: NewsType;

  @ApiProperty({ required: false, maxLength: 5000 })
  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  readonly description?: string;

  @ApiProperty({ required: false, description: 'HTML; only simple formatting tags are kept' })
  @IsOptional()
  @IsString()
  readonly content?: string;

  @ApiProperty({ required: false, type: 'array', items: { type: 'string', format: 'binary' } })
  @IsOptional()
  readonly files?: unknown;
}
