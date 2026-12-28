import { AiModelType } from '@common/enums';
import { PortalListQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

export class SearchAiModelDto extends PortalListQueryDto {
  @ApiProperty({ required: false, enum: AiModelType, default: AiModelType.AI_HUB })
  @IsOptional()
  @IsEnum(AiModelType)
  readonly type?: AiModelType;
}
