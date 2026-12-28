import { BiHubLabelStatusEnum } from '@modules/databases/bi-hub-label.entity';
import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class LabelDto {
  @ApiProperty()
  @IsNotEmpty()
  @IsString()
  @MaxLength(255)
  readonly name: string;
}

export class DeleteIdsDto {
  @ApiProperty({ description: 'Comma-separated IDs' })
  @IsNotEmpty()
  @IsString()
  readonly ids: string;
}

export class ApproveLabelDto {
  @ApiProperty({ required: false, enum: BiHubLabelStatusEnum, default: BiHubLabelStatusEnum.ACTIVE })
  @IsOptional()
  @IsEnum(BiHubLabelStatusEnum)
  readonly status?: BiHubLabelStatusEnum;
}
