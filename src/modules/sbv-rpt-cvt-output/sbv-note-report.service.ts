import { DataScope } from '@common/authorization/types/data-scope.types';
import {
  MA_OUTPUT_BUCKET,
  MA_REPORT_HEAD_OFFICE_CODE,
  MA_REPORT_NOTE_TEMPLATE,
  MA_REPORT_WHOLE_BANK_CODE,
} from '@configuration/env.config';
import { MaToolReportAdtlConfig } from '@modules/databases/ma-tool-report-adtl-config.entity';
import { loadSbvCodes } from '@modules/ma-tool-config/report-config/report-scope.helper';
import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
import AdmZip = require('adm-zip');
import * as ExcelJS from 'exceljs';
import { DataSource, In } from 'typeorm';
import { NoteReportDto } from './dto/request-download.dto';
import {
  BankCodes,
  buildExplainedFileName,
  buildNoteFileName,
  NoteReportMeta,
} from './helpers/download-filename.helper';
import { SbvReportAccessService } from './sbv-report-access.service';
import { SbvRptCvtOutputS3Service } from './sbv-rpt-cvt-output-s3.service';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface NoteFile {
  name: string;
  contentType: string;
  buffer: Buffer;
}

const codesOf = (value = ''): string[] => [
  ...new Set(
    value
      .split(',')
      .map((code) => code.trim())
      .filter(Boolean),
  ),
];

@Injectable()
export class SbvNoteReportService {
  private readonly bankCodes: BankCodes = {
    wholeBank: MA_REPORT_WHOLE_BANK_CODE,
    headOffice: MA_REPORT_HEAD_OFFICE_CODE,
  };

  constructor(
    private readonly dataSource: DataSource,
    private readonly access: SbvReportAccessService,
    private readonly s3: SbvRptCvtOutputS3Service,
  ) {}

  async build(body: NoteReportDto, scope: DataScope | null, userId: number): Promise<NoteFile> {
    const rptCodes = codesOf(body.rptCode);
    const branches = codesOf(body.branch);
    if (!rptCodes.length) throw new BadRequestException('rptCode is required');
    if (body.downloadType === 'report' && branches.length > 1) throw new BadRequestException('Only one branch allowed');
    if (body.downloadType === 'branch' && (rptCodes.length > 1 || !branches.length)) {
      throw new BadRequestException('One report and at least one branch are required');
    }

    const [reports, sbvCodes] = await Promise.all([
      this.access.requireReports(scope, rptCodes),
      loadSbvCodes(this.dataSource, rptCodes),
      this.access.requireBranches(userId, branches),
    ]);
    // A whole-bank report gives one file, whatever branches were asked
    const pairs = rptCodes.flatMap((rptCode) => {
      const report = reports.get(rptCode);
      const sbvCode = sbvCodes.get(rptCode);
      if (!sbvCode) throw new BadRequestException(`Report ${rptCode} has no SBV code`);
      const meta: NoteReportMeta = { sbvCode, frqCode: report.frq_code, perBranch: report.branch_rpt_ind === 'Y' };
      if (meta.perBranch && !branches.length) throw new BadRequestException('branch is required');
      const units = meta.perBranch ? branches : [this.bankCodes.wholeBank];
      return units.map((branch) => ({ rptCode, branch, meta }));
    });

    const [template, approvers] = await Promise.all([this.readTemplate(), this.findApprovers(rptCodes)]);
    const files: Array<{ name: string; buffer: Buffer }> = [];
    for (const { rptCode, branch, meta } of pairs) {
      const params = { ...body, branch, meta };
      files.push({
        name: buildNoteFileName(params, this.bankCodes),
        buffer: await this.fill(
          template,
          branch,
          buildExplainedFileName(params, this.bankCodes),
          approvers.get(rptCode),
        ),
      });
    }
    if (files.length === 1) return { ...files[0], contentType: XLSX_TYPE };
    const zip = new AdmZip();
    files.forEach((file) => zip.addFile(file.name, file.buffer));
    return { name: 'noteReports.zip', contentType: 'application/zip', buffer: zip.toBuffer() };
  }

  private async fill(template: Buffer, branch: string, explainedFile: string, approver?: MaToolReportAdtlConfig) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(template as unknown as ExcelJS.Buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new InternalServerErrorException('Explanation template has no sheet');
    sheet.getCell('B1').value = branch === this.bankCodes.wholeBank ? this.bankCodes.headOffice : branch;
    sheet.getCell('C7').value = approver?.approver_id ?? '';
    sheet.getCell('C8').value = approver?.approver_phone ?? '';
    sheet.getCell('C9').value = approver?.department ?? '';
    sheet.getCell('C10').value = 'Truyền lại do lỗi số liệu';
    sheet.getCell('C11').value = '01';
    sheet.getCell('C12').value = explainedFile;
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  private async readTemplate(): Promise<Buffer> {
    if (!MA_REPORT_NOTE_TEMPLATE) throw new InternalServerErrorException('MA_REPORT_NOTE_TEMPLATE is not configured');
    const file = await this.s3.readFile(MA_OUTPUT_BUCKET, MA_REPORT_NOTE_TEMPLATE);
    const chunks: Buffer[] = [];
    for await (const chunk of file.Body as AsyncIterable<Uint8Array>) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
  }

  private async findApprovers(rptCodes: string[]) {
    const rows = await this.dataSource.getRepository(MaToolReportAdtlConfig).find({
      where: { rpt_code: In(rptCodes), status: 'active' },
      select: { id: true, rpt_code: true, approver_id: true, approver_phone: true, department: true },
      order: { id: 'DESC' },
    });
    // The oldest row wins when a report has several
    return new Map(rows.map((row) => [row.rpt_code, row]));
  }
}
