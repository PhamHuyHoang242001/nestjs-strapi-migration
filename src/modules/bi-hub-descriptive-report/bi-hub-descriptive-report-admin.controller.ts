import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { OwnerScopeGuard } from '@common/authorization/guards/owner-scope.guard';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { DataAccessInterceptor } from '@common/authorization/interceptors/data-access.interceptor';
import { BearerGuard } from '@common/guards';
import { IsMaintenanceGuard } from '@common/guards/is-maintenance.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { BiHubDescriptiveReportExportService } from './bi-hub-descriptive-report-export.service';
import { BiHubDescriptiveReportPeopleService } from './bi-hub-descriptive-report-people.service';
import { BiHubDescriptiveReportPersonalService } from './bi-hub-descriptive-report-personal.service';
import { BiHubDescriptiveReportWriteService } from './bi-hub-descriptive-report-write.service';
import { BiHubDescriptiveReportService } from './bi-hub-descriptive-report.service';
import { DESCRIPTIVE_VERB } from './descriptive-report.constants';
import { ReportScoped, ReportWrite, scopeOf, viewerOf } from './descriptive-route.decorator';
import {
  CreateDescriptiveReportDto,
  DeleteManyDescriptiveReportDto,
  DownloadDescriptiveReportDto,
  PageQueryDto,
  ReportIdDto,
  SaveReportConfigDto,
  SearchDepartmentPicDto,
  SearchDescriptiveHistoryDto,
  SearchDescriptiveReportDto,
  UpdateDescriptiveReportDto,
} from './dto';

const { VIEW, CREATE, EDIT, DELETE, DOWNLOAD } = DESCRIPTIVE_VERB;

// Management routes. Paths are the ones the old backend had, but there is no separate admin login:
// access comes from role + data_access like every other module.
@Controller('admin/bi-hub')
@ApiTags('bi-hub-descriptive-report (admin)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard, OwnerScopeGuard)
@UseInterceptors(DataAccessInterceptor)
export class BiHubDescriptiveReportAdminController {
  constructor(
    private readonly service: BiHubDescriptiveReportService,
    private readonly writeService: BiHubDescriptiveReportWriteService,
    private readonly exportService: BiHubDescriptiveReportExportService,
    private readonly people: BiHubDescriptiveReportPeopleService,
    private readonly personal: BiHubDescriptiveReportPersonalService,
  ) {}

  @Get('report')
  @ReportScoped(VIEW)
  findAll(@Query() query: SearchDescriptiveReportDto, @Req() req: RequestWithInfo) {
    return this.service.findAll(query, scopeOf(req), viewerOf(req).userId, 'admin');
  }

  // Fixed paths stay above `report/:id`, or Nest would read them as an id
  @Get('report/download')
  @ReportScoped(DOWNLOAD)
  async download(@Query() query: DownloadDescriptiveReportDto, @Req() req: RequestWithInfo, @Res() res: Response) {
    await this.exportService.download(query, res, scopeOf(req), viewerOf(req).userId);
  }

  @Get('report/updated-users')
  @ReportScoped(VIEW)
  findUpdaters(@Query() query: PageQueryDto, @Req() req: RequestWithInfo) {
    return this.people.findUpdaters(query, scopeOf(req));
  }

  @Post('report/view')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ReportScoped(VIEW)
  increaseView(@Body() body: ReportIdDto, @Req() req: RequestWithInfo) {
    return this.service.increaseView(body.reportId, scopeOf(req));
  }

  @Get('report/:id')
  @ReportScoped(VIEW)
  findOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.service.findOne(id, scopeOf(req), viewerOf(req), 'admin');
  }

  // No record exists yet, so the service checks the caller against the parent BICC department
  @Post('report')
  @HttpCode(200)
  @RequirePermission(CREATE)
  create(@Body() body: CreateDescriptiveReportDto, @Req() req: RequestWithInfo) {
    return this.writeService.create(body, viewerOf(req));
  }

  @Patch('report/:id')
  @ReportWrite(EDIT)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateDescriptiveReportDto,
    @Req() req: RequestWithInfo,
  ) {
    return this.writeService.update(id, body, viewerOf(req).userId, scopeOf(req));
  }

  @Delete('report-many')
  @ReportScoped(DELETE)
  deleteMany(@Query() query: DeleteManyDescriptiveReportDto, @Req() req: RequestWithInfo) {
    return this.writeService.deleteMany(query.ids, scopeOf(req));
  }

  @Delete('report/:id')
  @ReportWrite(DELETE)
  deleteOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.writeService.deleteOne(id, scopeOf(req));
  }

  @Get('history-report')
  @ReportScoped(VIEW)
  findHistory(@Query() query: SearchDescriptiveHistoryDto, @Req() req: RequestWithInfo) {
    return this.service.findHistory(query, scopeOf(req), 'admin');
  }

  @Get('bicc-department/pic')
  @ReportScoped(VIEW)
  findDepartmentPics(@Query() query: SearchDepartmentPicDto, @Req() req: RequestWithInfo) {
    return this.people.findDepartmentPics(query, scopeOf(req));
  }

  @Get('config')
  @RequirePermission(VIEW)
  findConfig(@Req() req: RequestWithInfo) {
    return this.personal.findConfig(viewerOf(req).userId);
  }

  @Post('save-config')
  @HttpCode(200)
  @RequirePermission(VIEW)
  saveConfig(@Body() body: SaveReportConfigDto, @Req() req: RequestWithInfo) {
    return this.personal.saveConfig(body, viewerOf(req).userId);
  }
}
