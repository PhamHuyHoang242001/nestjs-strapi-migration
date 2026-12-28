import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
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
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { BiHubDescriptiveReportLabelService } from './bi-hub-descriptive-report-label.service';
import { BiHubDescriptiveReportPeopleService } from './bi-hub-descriptive-report-people.service';
import { BiHubDescriptiveReportPersonalService } from './bi-hub-descriptive-report-personal.service';
import { BiHubDescriptiveReportService } from './bi-hub-descriptive-report.service';
import { DESCRIPTIVE_VERB } from './descriptive-report.constants';
import { ReportScoped, scopeOf, viewerOf } from './descriptive-route.decorator';
import {
  CreateTagDto,
  PageQueryDto,
  RateReportDto,
  ReportFilterOptionsDto,
  ReportIdDto,
  SaveReportConfigDto,
  SearchDepartmentPicDto,
  SearchDescriptiveHistoryDto,
  SearchDescriptiveReportDto,
  SearchReportUpdaterDto,
} from './dto';

const { VIEW } = DESCRIPTIVE_VERB;

// Reader routes. Paths are the ones the old backend had.
@Controller('bi-hub')
@ApiTags('bi-hub-descriptive-report (user)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
@UseInterceptors(DataAccessInterceptor)
export class BiHubDescriptiveReportUserController {
  constructor(
    private readonly service: BiHubDescriptiveReportService,
    private readonly people: BiHubDescriptiveReportPeopleService,
    private readonly personal: BiHubDescriptiveReportPersonalService,
    private readonly labels: BiHubDescriptiveReportLabelService,
  ) {}

  // Readers see ongoing reports unless they ask for another status
  @Get('report')
  @ReportScoped(VIEW)
  findAll(@Query() query: SearchDescriptiveReportDto, @Req() req: RequestWithInfo) {
    const filters = { ...query, reportStatus: query.reportStatus || 'ongoing' };
    return this.service.findAll(filters, scopeOf(req), viewerOf(req).userId, 'user');
  }

  // Fixed paths stay above `report/:id`, or Nest would read them as an id
  @Get('report/updated-user')
  @ReportScoped(VIEW)
  async findReportUpdaters(@Query() query: SearchReportUpdaterDto, @Req() req: RequestWithInfo) {
    await this.service.assertAccessible(+query.reportId, scopeOf(req));
    return this.people.findReportUpdaters(query);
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
    return this.service.findOne(id, scopeOf(req), viewerOf(req), 'user');
  }

  @Get('history-report')
  @ReportScoped(VIEW)
  findHistory(@Query() query: SearchDescriptiveHistoryDto, @Req() req: RequestWithInfo) {
    return this.service.findHistory(query, scopeOf(req), 'user');
  }

  @Get('bicc-department/pic')
  @ReportScoped(VIEW)
  findDepartmentPics(@Query() query: SearchDepartmentPicDto, @Req() req: RequestWithInfo) {
    return this.people.findDepartmentPics(query, scopeOf(req));
  }

  @Get('label')
  @RequirePermission(VIEW)
  findLabels(@Query() query: PageQueryDto) {
    return this.labels.findAll(query);
  }

  @Get('report-filter')
  @RequirePermission(VIEW)
  findFilterOptions(@Query() query: ReportFilterOptionsDto, @Req() req: RequestWithInfo) {
    return this.personal.findFilterOptions(viewerOf(req).userId, query.type);
  }

  @Post('favourite')
  @HttpCode(200)
  @ReportScoped(VIEW)
  toggleFavourite(@Body() body: ReportIdDto, @Req() req: RequestWithInfo) {
    return this.personal.toggleFavourite(body.reportId, viewerOf(req).userId, scopeOf(req));
  }

  @Post('rate')
  @HttpCode(200)
  @ReportScoped(VIEW)
  rate(@Body() body: RateReportDto, @Req() req: RequestWithInfo) {
    return this.personal.rate(body.reportId, body.rate, viewerOf(req).userId, scopeOf(req));
  }

  @Post('tag')
  @HttpCode(200)
  @RequirePermission(VIEW)
  createTag(@Body() body: CreateTagDto, @Req() req: RequestWithInfo) {
    return this.personal.createTag(body, viewerOf(req).userId);
  }

  @Patch('tag/:id')
  @ReportScoped(VIEW)
  tagReport(@Param('id', ParseIntPipe) id: number, @Body() body: ReportIdDto, @Req() req: RequestWithInfo) {
    return this.personal.setTagOnReport(id, body.reportId, viewerOf(req).userId, scopeOf(req), true);
  }

  @Patch('untag/:id')
  @ReportScoped(VIEW)
  untagReport(@Param('id', ParseIntPipe) id: number, @Body() body: ReportIdDto, @Req() req: RequestWithInfo) {
    return this.personal.setTagOnReport(id, body.reportId, viewerOf(req).userId, scopeOf(req), false);
  }

  @Delete('tag/:id')
  @RequirePermission(VIEW)
  deleteTag(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.personal.deleteTag(id, viewerOf(req).userId);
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
