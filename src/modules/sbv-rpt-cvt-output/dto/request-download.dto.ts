import { SubmissionType } from '@common/enums/ma-tool.enums';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

const asText = ({ value }: { value: unknown }) => (typeof value === 'number' ? String(value) : value);
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.toUpperCase() : value);
const lower = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.toLowerCase() : value);
// Several codes may come as a list or as "A,B"
const commaText = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.join(',') : value);

export class RequestDownloadReportsDto {
  // Ids of converted reports, or "NIL|report code|branch SBV code|period" for a report without data
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @Transform(({ value }: { value: unknown }) => (Array.isArray(value) ? value.map(String) : value))
  @Matches(/^(\d{1,9}|NIL\|[^|]+\|[^|]+\|\d{4,8})$/, { each: true })
  ids: string[];

  @Transform(asText)
  @Matches(/^\d{1,4}$/)
  verNo: string;

  @IsEnum(SubmissionType)
  submissionType: SubmissionType;
}

export class NoteReportDto {
  @Transform(lower)
  @IsIn(['report', 'branch'])
  downloadType: 'report' | 'branch';

  @Matches(/^\d{4}-\d{2}(-\d{2})?/)
  reportDate: string;

  @Transform(commaText)
  @IsString()
  @IsNotEmpty()
  rptCode: string;

  @IsOptional()
  @Transform(commaText)
  @IsString()
  branch?: string;

  @Transform(upper)
  @IsEnum(SubmissionType)
  submissionType: SubmissionType;

  @Transform(upper)
  @IsIn(['M', 'N'])
  rptType: 'M' | 'N';

  @Transform(asText)
  @Matches(/^\d{1,2}$/)
  verNo: string;
}
