import { RequireDataAccess } from '@common/authorization/decorators/require-data-access.decorator';
import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { DataAccessInterceptor } from '@common/authorization/interceptors/data-access.interceptor';
import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { RequestWithInfo } from '@common/types/request-with-info';
import { callerId, scopeOf } from '@modules/ma-tool-config/common/ma-tool-route.helper';
import { REPORT_CONFIG_TABLE, REPORT_VIEW } from '@modules/ma-tool-config/report-config/report-scope.helper';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { NoteReportDto, RequestDownloadReportsDto } from './dto/request-download.dto';
import { SbvDownloadRequestService } from './sbv-download-request.service';
import { SbvNoteReportService } from './sbv-note-report.service';

const callerOf = (req: RequestWithInfo) => ({ id: callerId(req), email: (req.info.user.email as string) ?? '' });

// Must be registered before SbvRptCvtOutputController: its POST download-reports/:id would take "note-report"
@Controller('ma-tool')
@ApiTags('MA Tool - SBV Report Download')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
@UseInterceptors(DataAccessInterceptor)
@RequirePermission(REPORT_VIEW)
@RequireDataAccess(REPORT_CONFIG_TABLE, REPORT_VIEW)
export class SbvDownloadRequestController {
  constructor(
    private readonly requests: SbvDownloadRequestService,
    private readonly noteReports: SbvNoteReportService,
  ) {}

  @Post('request-download-reports')
  @HttpCode(200)
  async request(@Body() body: RequestDownloadReportsDto, @Req() req: RequestWithInfo) {
    return { data: await this.requests.request(body, scopeOf(req), callerOf(req)) };
  }

  @Get('download-reports-status/:id')
  async status(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return { data: await this.requests.status(id, callerOf(req)) };
  }

  @Post('download-reports/note-report')
  @HttpCode(200)
  async noteReport(@Body() body: NoteReportDto, @Req() req: RequestWithInfo, @Res() res: Response) {
    const file = await this.noteReports.build(body, scopeOf(req), callerId(req));
    res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length, Content-Type');
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(file.name)}"`);
    res.end(file.buffer);
  }
}
