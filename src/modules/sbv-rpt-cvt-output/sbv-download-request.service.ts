import { DataScope } from '@common/authorization/types/data-scope.types';
import { TopicName } from '@common/consumer';
import { ZipFileStatus } from '@common/enums/ma-tool.enums';
import { EventData, EventObjectType } from '@common/event-source';
import { KafkaAdapter } from '@common/infrastructure/kafka.adapter';
import {
  MA_REPORT_HEAD_OFFICE_CODE,
  MA_REPORT_TEMPLATE_FOLDER,
  MA_REPORT_WHOLE_BANK_CODE,
  MA_REQUEST_DOWNLOAD,
} from '@configuration/env.config';
import { MaToolCstbRptExportMapping } from '@modules/databases/ma-tool-cstb-rpt-export-mapping.entity';
import { MaToolLogDownloadFile } from '@modules/databases/ma-tool-log-download-file.entity';
import { MaToolSbvRptCvtOutput } from '@modules/databases/ma-tool-sbv-rpt-cvt-output.entity';
import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { DataSource, In } from 'typeorm';
import { RequestDownloadReportsDto } from './dto/request-download.dto';
import { buildDownloadFileName, buildNilDownloadFileName } from './helpers/download-filename.helper';
import { SbvReportAccessService } from './sbv-report-access.service';

export interface Caller {
  id: number;
  email: string;
}

interface DownloadItem {
  id?: number;
  rptCode?: string;
  outputFilePath: string;
  fileName: string;
}

// Names the consumer that builds the file already listens for
const ZIP_FILE_EVENT = 'zip_file';
const REPORT_OBJECT_TYPE = 'MA_TOOL_REPORT' as EventObjectType;

@Injectable()
export class SbvDownloadRequestService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: SbvReportAccessService,
  ) {}

  // Saves the request; the data processor collects the files and marks the log row as completed
  async request(body: RequestDownloadReportsDto, scope: DataScope | null, caller: Caller) {
    const nilReports = body.ids
      .filter((id) => id.startsWith('NIL|'))
      .map((id) => {
        const [, rptCode, branch, period] = id.split('|');
        return { rptCode, branch, period };
      });
    const convertedIds = body.ids.filter((id) => !id.startsWith('NIL|')).map(Number);
    const converted = convertedIds.length
      ? await this.dataSource.getRepository(MaToolSbvRptCvtOutput).find({
          where: { id: In(convertedIds) },
          select: {
            id: true,
            branch_sbv_code: true,
            rpt_code: true,
            output_file_path: true,
            file_name: true,
            is_old_version: true,
          },
        })
      : [];

    const [reports] = await Promise.all([
      this.access.requireReports(scope, [
        ...converted.map((item) => item.rpt_code),
        ...nilReports.map((item) => item.rptCode),
      ]),
      this.access.requireBranches(caller.id, [
        ...converted.map((item) => item.branch_sbv_code),
        ...nilReports.map((item) => item.branch),
      ]),
    ]);

    const items: DownloadItem[] = converted.map((item) => ({
      id: item.id,
      rptCode: item.rpt_code,
      outputFilePath: item.output_file_path,
      fileName: item.is_old_version ? item.file_name : buildDownloadFileName(item, body.submissionType, body.verNo),
    }));

    const mappings = await this.exportMappings(nilReports.map((item) => item.rptCode));
    for (const { rptCode, branch, period } of nilReports) {
      const mapping = mappings.get(rptCode);
      if (!mapping?.export_template) throw new BadRequestException(`Report ${rptCode} has no export template`);
      items.push({
        fileName: buildNilDownloadFileName(
          { sbvCode: mapping.rpt_code_sbv, branch, period, perUnit: reports.get(rptCode).branch_rpt_ind === 'N' },
          body.submissionType,
          body.verNo,
          { wholeBank: MA_REPORT_WHOLE_BANK_CODE, headOffice: MA_REPORT_HEAD_OFFICE_CODE },
        ),
        outputFilePath: `${MA_REPORT_TEMPLATE_FOLDER}${mapping.export_template}.xlsx`,
      });
    }
    if (!items.length) throw new BadRequestException('No reports to download');

    const filename = items.length === 1 ? items[0].fileName : 'reports.zip';
    const log = await this.dataSource.getRepository(MaToolLogDownloadFile).save({
      filename,
      download_status: ZipFileStatus.PROCESSING,
      reports: items,
      user: caller,
    });
    const data = {
      fileName: filename,
      zipStatus: ZipFileStatus.PROCESSING,
      logId: log.id,
      zipFilePath: `${MA_REQUEST_DOWNLOAD}${log.id}/${filename}`,
    };
    // Not awaited: publish() logs its own errors and never rejects
    void KafkaAdapter.publish(
      new EventData({
        id: randomUUID(),
        topic: TopicName.DATA_PROCESSOR,
        event: ZIP_FILE_EVENT,
        key: `${log.id}`,
        pr_obj: { id: `${caller.id}`, type: EventObjectType.USER, data: caller },
        di_obj: { id: randomUUID(), type: REPORT_OBJECT_TYPE, data },
      }),
    );
    return data;
  }

  async status(id: number, caller: Caller) {
    const log = await this.dataSource.getRepository(MaToolLogDownloadFile).findOne({
      where: { id },
      select: { id: true, user: true, download_status: true },
    });
    if (!log) throw new BadRequestException('Log not found');
    if (Number(log.user?.id) !== caller.id) throw new ForbiddenException('No permission');
    return log.download_status;
  }

  private async exportMappings(rptCodes: string[]) {
    if (!rptCodes.length) return new Map<string, MaToolCstbRptExportMapping>();
    const rows = await this.dataSource.getRepository(MaToolCstbRptExportMapping).find({
      where: { rpt_code: In(rptCodes) },
      select: { id: true, rpt_code: true, rpt_code_sbv: true, export_template: true },
    });
    return new Map(rows.map((row) => [row.rpt_code, row]));
  }
}
