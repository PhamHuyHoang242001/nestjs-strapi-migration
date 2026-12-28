import { MaToolValidationColumnType } from '@common/enums/ma-tool.enums';
import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Allow,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class MaToolSheetRuleDto {
  @ApiProperty({ description: 'Value of the rule; its shape depends on the rule' })
  @Allow()
  readonly ruleValue?: any;

  @ApiProperty()
  @Type(() => Number)
  @IsInt()
  readonly validationRuleConfigId: number;
}

export class MaToolSheetColumnDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  readonly name: string;

  @ApiProperty({ enum: MaToolValidationColumnType })
  @IsEnum(MaToolValidationColumnType)
  readonly type: MaToolValidationColumnType;

  @ApiProperty()
  @IsInt()
  @Min(1)
  readonly order: number;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  readonly isRequire?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  readonly isUnique?: boolean;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  readonly isCompositeUnique?: boolean;

  @ApiProperty({ required: false, type: [MaToolSheetRuleDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MaToolSheetRuleDto)
  readonly validations?: MaToolSheetRuleDto[];
}

export class MaToolSheetDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  readonly name: string;

  @ApiProperty()
  @IsInt()
  @Min(1)
  readonly order: number;

  @ApiProperty({ type: [MaToolSheetColumnDto] })
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => MaToolSheetColumnDto)
  readonly columns: MaToolSheetColumnDto[];
}
