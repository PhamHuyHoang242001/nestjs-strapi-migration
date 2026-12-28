import { RequireDataAccess } from '@common/authorization/decorators/require-data-access.decorator';
import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { DataAccessInterceptor } from '@common/authorization/interceptors/data-access.interceptor';
import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { IsSuperAdminGuard } from '@common/guards/is-super-admin.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { callerId, scopeOf } from '../common/ma-tool-route.helper';
import {
  OwnReportQueryDto,
  SearchReportConfigDto,
  SearchReportConfigHistoryDto,
  UpdateReportConfigDto,
} from './ma-tool-report-config.dto';
import { MaToolReportConfigService } from './ma-tool-report-config.service';
import { REPORT_CONFIG_TABLE, REPORT_VIEW } from './report-scope.helper';

const VIEW = 'perm_report_config_view';

@Controller('ma-tool')
@ApiTags('ma-tool-report-config')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
@UseInterceptors(DataAccessInterceptor)
export class MaToolReportConfigController {
  constructor(private readonly service: MaToolReportConfigService) {}

  @Get('reports')
  @RequirePermission(VIEW)
  findAll(@Query() query: SearchReportConfigDto) {
    return this.service.findAll(query);
  }

  @Get('reports/all/rpt-codes')
  @RequirePermission(VIEW)
  async findCodes() {
    return { data: await this.service.findCodes() };
  }

  // Any signed-in user. No permission check: a caller without a data_access rule just gets an empty list
  @Get('reports/user/report-codes')
  @RequireDataAccess(REPORT_CONFIG_TABLE, REPORT_VIEW)
  async findOwn(@Query() query: OwnReportQueryDto, @Req() req: RequestWithInfo) {
    return { data: await this.service.findOwn(scopeOf(req), query.frqCode) };
  }

  @Get('reports/:id')
  @RequirePermission(VIEW)
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return { data: await this.service.findOne(id) };
  }

  @Patch('reports/:id')
  @UseGuards(IsSuperAdminGuard)
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateReportConfigDto,
    @Req() req: RequestWithInfo,
  ) {
    return { data: await this.service.update(id, body, callerId(req)) };
  }

  @Get('report-config-history')
  @RequirePermission(VIEW)
  findHistory(@Query() query: SearchReportConfigHistoryDto) {
    return this.service.findHistory(query);
  }
}
