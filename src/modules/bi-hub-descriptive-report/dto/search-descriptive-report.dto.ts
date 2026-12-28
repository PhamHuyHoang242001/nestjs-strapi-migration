import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsNumberString, IsOptional, IsString, MaxLength } from 'class-validator';

export class PageQueryDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly keyword?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumberString()
  readonly page?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumberString()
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

// Filters shared by the report list and the Excel export
export class ReportFilterDto extends PageQueryDto {
  @ApiProperty({ required: false, description: 'Comma-separated tag IDs' })
  @IsOptional()
  @IsString()
  readonly tagIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated label IDs' })
  @IsOptional()
  @IsString()
  readonly labelIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs of the last updater' })
  @IsOptional()
  @IsString()
  readonly updatedByIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated PIC user IDs' })
  @IsOptional()
  @IsString()
  readonly picIds?: string;

  @ApiProperty({ required: false, description: 'Comma-separated supporter user IDs' })
  @IsOptional()
  @IsString()
  readonly subAdminIds?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly fromOrderDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly toOrderDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly fromSendingDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly toSendingDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsIn(['ongoing', 'closed'])
  readonly reportStatus?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsIn(['adhoc', 'regular'])
  readonly reportType?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsIn(['inprogress', 'completed', 'overdue'])
  readonly progressStatus?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsIn(['auto', 'manual'])
  readonly regularType?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsIn(['daily', 'weekly', 'bi_weekly', 'monthly', 'quaterly', 'semi_annual', 'yearly'])
  readonly frequency?: string;

  @ApiProperty({ required: false, description: 'Only reports the caller marked as favourite' })
  @IsOptional()
  @IsString()
  readonly isFavourite?: string;
}

// GET /bi-hub/report and GET /admin/bi-hub/report
export class SearchDescriptiveReportDto extends ReportFilterDto {
  @ApiProperty({ required: true, description: 'Comma-separated BICC department IDs' })
  @IsNotEmpty()
  @IsString()
  readonly biccDepartmentId: string;
}

// GET /admin/bi-hub/report/download
export class DownloadDescriptiveReportDto extends ReportFilterDto {
  @ApiProperty({ required: true, description: 'ALL | MULTIPLE' })
  @IsNotEmpty()
  @IsString()
  readonly download_type: string;

  @ApiProperty({ required: false, description: 'Comma-separated report IDs, for MULTIPLE' })
  @IsOptional()
  @IsString()
  readonly ids?: string;

  @ApiProperty({ required: false, description: 'Comma-separated BICC department IDs, required for ALL' })
  @IsOptional()
  @IsString()
  readonly biccDepartmentId?: string;
}

// GET /bi-hub/history-report and GET /admin/bi-hub/history-report
export class SearchDescriptiveHistoryDto extends PageQueryDto {
  @ApiProperty({ required: true })
  @IsNumberString()
  readonly reportId: string;

  @ApiProperty({ required: false, description: 'Comma-separated user IDs' })
  @IsOptional()
  @IsString()
  readonly updatedByIds?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly fromDueDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly toDueDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly fromSendingDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly toSendingDate?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly reportStatus?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly reportType?: string;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  readonly regularType?: string;

  @ApiProperty({ required: false, description: 'true = only changes that touched the file' })
  @IsOptional()
  @IsString()
  readonly isLinkReportChange?: string;
}

// GET /bi-hub/report/updated-user
export class SearchReportUpdaterDto extends PageQueryDto {
  @ApiProperty({ required: true })
  @IsNumberString()
  readonly reportId: string;
}

// GET /bi-hub/bicc-department/pic. Diagnostic has its own route: /bi-hub/diagnostic-report/pic-users/by-department
export class SearchDepartmentPicDto extends PageQueryDto {
  @ApiProperty({ required: true })
  @IsNumberString()
  readonly biccDepartmentId: string;

  @ApiProperty({ required: false, description: 'bi_descriptive_report' })
  @IsOptional()
  @IsIn(['bi_descriptive_report'])
  readonly dataType?: string;
}
