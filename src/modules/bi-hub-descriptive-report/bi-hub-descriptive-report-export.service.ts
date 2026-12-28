import type { DataScope } from '@common/authorization/types/data-scope.types';
import { ExcelColumn, exportExcelToResponse } from '@common/utils';
import { BadRequestException, Injectable } from '@nestjs/common';
import * as dayjs from 'dayjs';
import { Response } from 'express';
import { BiHubDescriptiveReportPeopleService } from './bi-hub-descriptive-report-people.service';
import { BiHubDescriptiveReportService } from './bi-hub-descriptive-report.service';
import { parseIds } from './descriptive-query.helper';
import { UserRef } from './descriptive-report-format.helper';
import { DownloadDescriptiveReportDto } from './dto';

const COMMON_COLUMNS: ExcelColumn[] = [
  { header: 'Report Code', key: 'code', width: 25 },
  { header: 'Report Name', key: 'name', width: 40 },
  { header: 'Description', key: 'description', width: 40 },
  { header: 'Bicc Department Name', key: 'bicc_name', width: 25 },
  { header: 'BU', key: 'bu_name', width: 30 },
  { header: 'Requester', key: 'requester', width: 25 },
  { header: 'Pic', key: 'pic', width: 30 },
  { header: 'Labels', key: 'labels', width: 25 },
  { header: 'Supporter', key: 'supporter', width: 30 },
  { header: 'Total_view', key: 'total_view', width: 12 },
  { header: 'File_url', key: 'file_url', width: 40 },
  { header: 'Activity Status', key: 'status_active', width: 15 },
  { header: 'Average Ratings', key: 'average_ratings', width: 15 },
  { header: 'Update By', key: 'updated_by', width: 25 },
  { header: 'Update Date', key: 'updated_at', width: 20 },
  { header: 'Dims', key: 'dims', width: 30 },
  { header: 'Facts', key: 'facts', width: 30 },
  { header: 'Sensitive Data', key: 'is_sensitive', width: 15 },
];
const REGULAR_COLUMNS: ExcelColumn[] = [
  { header: 'Frequency', key: 'frequency', width: 15 },
  { header: 'Auto Report', key: 'auto_report', width: 12 },
  { header: 'Sending Date', key: 'sending_date', width: 20 },
  { header: 'Ending Date', key: 'ending_date', width: 20 },
];
const ADHOC_COLUMNS: ExcelColumn[] = [
  { header: 'Due Date', key: 'due_date', width: 20 },
  { header: 'Order Date', key: 'order_date', width: 20 },
];

const formatDate = (value?: Date | null) => (value ? dayjs(value).format('DD/MM/YYYY HH:mm') : '');
const emails = (users: UserRef[]) => users.map((user) => user.email).join(', ');

@Injectable()
export class BiHubDescriptiveReportExportService {
  constructor(
    private readonly readService: BiHubDescriptiveReportService,
    private readonly people: BiHubDescriptiveReportPeopleService,
  ) {}

  async download(query: DownloadDescriptiveReportDto, res: Response, scope: DataScope | null, viewerId: number) {
    const reports = await this.buildQuery(query, scope, viewerId).getMany();
    const people = await this.people.getPeople(reports);

    const rows = reports.map((report) => {
      const { pic, admins, updatedBy } = people.get(report.id);
      return {
        code: report.code || '',
        name: report.name || '',
        description: report.description || '',
        bicc_name: report.bicc_department?.name || '',
        bu_name: report.bu_name || '',
        requester: report.requester || '',
        pic: emails(pic),
        labels: (report.labels || []).map((label) => label.name).join(', '),
        supporter: emails(admins),
        total_view: report.total_view ?? 0,
        file_url: report.files?.find((file) => file.lastest_version)?.file_url || '',
        status_active: report.report_status_active || '',
        average_ratings: Number(report.average_ratings ?? 0),
        updated_by: updatedBy?.email || '',
        updated_at: formatDate(report.updated_at),
        dims: report.txt_dim || '',
        facts: report.txt_fact || '',
        is_sensitive: report.is_sensitive ? 'Yes' : 'No',
        frequency: report.frequency_order_date || '',
        auto_report: report.regular_type === 'auto' ? 'Yes' : 'No',
        sending_date: formatDate(report.sending_date),
        ending_date: formatDate(report.ending_date),
        due_date: formatDate(report.due_date),
        order_date: formatDate(report.order_date),
      };
    });

    const typeColumns = query.reportType === 'regular' ? REGULAR_COLUMNS : ADHOC_COLUMNS;
    await exportExcelToResponse(res, {
      sheetName: 'Descriptive Report',
      columns: [...COMMON_COLUMNS, ...typeColumns],
      rows,
    });
  }

  private buildQuery(query: DownloadDescriptiveReportDto, scope: DataScope | null, viewerId: number) {
    if (query.download_type === 'ALL') {
      if (!query.biccDepartmentId) throw new BadRequestException('Missing biccDepartmentId');
      return this.readService.buildListQuery(query, scope, viewerId);
    }
    if (query.download_type === 'MULTIPLE') {
      const ids = parseIds(query.ids);
      if (!ids.length) throw new BadRequestException('Missing IDs');
      return this.readService.buildListQuery({}, scope, viewerId).andWhere('report.id IN (:...ids)', { ids });
    }
    throw new BadRequestException('Invalid download_type');
  }
}
