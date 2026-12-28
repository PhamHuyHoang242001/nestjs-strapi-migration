import { MaToolWorkspaceStatusEnum, MaToolWorkspaceStorageTypeEnum } from '@modules/databases/ma-tool-workspace.entity';
import { ApiProperty, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class CreateMaToolWorkspaceDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  readonly name: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly fullname?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly description?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly imageUrl?: string;

  @ApiProperty({ required: false, description: "Needed when storageType is 's3'" })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  readonly s3Id?: number;

  @ApiProperty({ required: false, enum: MaToolWorkspaceStatusEnum })
  @IsOptional()
  @IsEnum(MaToolWorkspaceStatusEnum)
  readonly status?: MaToolWorkspaceStatusEnum;

  @ApiProperty({ required: false, enum: MaToolWorkspaceStorageTypeEnum })
  @IsOptional()
  @IsEnum(MaToolWorkspaceStorageTypeEnum)
  readonly storageType?: MaToolWorkspaceStorageTypeEnum;

  @ApiProperty({ required: false, type: [Number], description: 'User IDs, kept as information only' })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  readonly adminIds?: number[];

  @ApiProperty({ required: false, type: [Number], description: 'User IDs, kept as information only' })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  readonly allowedUserIds?: number[];

  @ApiProperty({ required: false, type: [Number], description: 'User IDs, kept as information only' })
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  readonly approverIds?: number[];
}

export class UpdateMaToolWorkspaceDto extends PartialType(CreateMaToolWorkspaceDto) {}

export class BookmarkMaToolWorkspaceDto {
  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  readonly workspaceId: number;
}
