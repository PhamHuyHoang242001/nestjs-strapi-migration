import { MaToolWorkspaceStatusEnum } from '@modules/databases/ma-tool-workspace.entity';
import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNumberString, IsOptional, IsString, MaxLength } from 'class-validator';

export class MaToolPageQueryDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly keyword?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  readonly page?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumberString({ no_symbols: true })
  readonly limit?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly sortField?: string;

  @ApiProperty({ required: false, description: 'ASC | DESC' })
  @IsOptional()
  @IsString()
  readonly sortValue?: string;
}

export class SearchMaToolWorkspaceDto extends MaToolPageQueryDto {
  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly adminIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly allowedUserIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly approverIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs of the last updater' })
  @IsOptional()
  @IsString()
  readonly updatedIds?: string;

  @ApiProperty({ required: false, description: 'Workspace IDs to leave out' })
  @IsOptional()
  @IsString({ each: true })
  readonly excludeIds?: string | string[];

  @ApiProperty({ required: false, description: "'true' = only workspaces the caller bookmarked" })
  @IsOptional()
  @IsString()
  readonly isBookmark?: string;

  @ApiProperty({ required: false, enum: MaToolWorkspaceStatusEnum, description: 'Admin list only' })
  @IsOptional()
  @IsEnum(MaToolWorkspaceStatusEnum)
  readonly status?: MaToolWorkspaceStatusEnum;
}

export class SearchMaToolWorkspaceHistoryDto extends MaToolPageQueryDto {
  @ApiProperty()
  @IsNumberString({ no_symbols: true })
  readonly workSpaceId: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly updatedByIds?: string;
}

export class SearchMaToolWorkspaceUserDto extends MaToolPageQueryDto {
  @ApiProperty()
  @IsNumberString({ no_symbols: true })
  readonly workspaceId: string;
}

export class DeleteManyMaToolDto {
  @ApiProperty({ description: 'Comma-separated IDs' })
  @IsString()
  readonly ids: string;
}
