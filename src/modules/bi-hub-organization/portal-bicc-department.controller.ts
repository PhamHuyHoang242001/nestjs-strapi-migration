import { RequireDataAccess } from '@common/authorization/decorators/require-data-access.decorator';
import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { DataAccessInterceptor } from '@common/authorization/interceptors/data-access.interceptor';
import { BearerGuard } from '@common/guards';
import { IsMaintenanceGuard } from '@common/guards/is-maintenance.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import { Controller, Get, Param, ParseIntPipe, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BiccDepartmentConfigReadService } from './bicc-department-config-read.service';
import { SearchPortalBiccDepartmentDto } from './dto';
import { departmentScopeOf } from './organization-scope.helper';
import { BICC_TABLE, PORTAL_VIEW } from './organization.constants';

// Department cards of the BI Hub portal
@Controller('bi-hub')
@ApiTags('bi-hub-organization (portal)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
@UseInterceptors(DataAccessInterceptor)
@RequirePermission(PORTAL_VIEW)
@RequireDataAccess(BICC_TABLE, PORTAL_VIEW)
export class PortalBiccDepartmentController {
  constructor(private readonly read: BiccDepartmentConfigReadService) {}

  @Get('bicc-department')
  findAll(@Query() query: SearchPortalBiccDepartmentDto, @Req() req: RequestWithInfo) {
    return this.read.findPortalList(query, departmentScopeOf(req));
  }

  // Each BI Hub section opens a department under its own path; the answer is the same
  @Get([
    'descriptive/bicc-department/:id',
    'diagnostic/bicc-department/:id',
    'kpi-incentive/bicc-department/:id',
  ])
  findOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.read.findPortalOne(id, departmentScopeOf(req));
  }
}
