import { MAX_INT, PortalListQueryDto, PortalSearchQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import { ApiProperty, IntersectionType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export class CategoryIdDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  readonly categoryId: number;
}

export class CategoryGroupDto extends CategoryIdDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  readonly groupId?: number;
}

export class SearchWinnovateGroupDto extends IntersectionType(CategoryIdDto, PortalSearchQueryDto) {}

export class SearchWinnovateTopicDto extends IntersectionType(CategoryGroupDto, PortalSearchQueryDto) {}

export class SearchWinnovateIdeaDto extends IntersectionType(CategoryGroupDto, PortalListQueryDto) {
  @ApiProperty({ required: false })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_INT)
  readonly topicId?: number;

  @ApiProperty({ required: false, description: '1 = only the ideas the caller bookmarked' })
  @IsOptional()
  @IsIn(['0', '1'])
  readonly isSaveBookmark?: string;
}

export class BookmarkIdeaDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  readonly is_save_bookmark?: boolean;
}
