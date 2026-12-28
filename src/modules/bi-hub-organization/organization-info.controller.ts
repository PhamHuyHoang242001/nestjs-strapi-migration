import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { BearerGuard } from '@common/guards';
import { IsMaintenanceGuard } from '@common/guards/is-maintenance.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import { DESCRIPTIVE_VERB } from '@modules/bi-hub-descriptive-report/descriptive-report.constants';
import { viewerOf } from '@modules/bi-hub-descriptive-report/descriptive-route.decorator';
import { Controller, Delete, Get, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DeleteBuInfoDto, SearchBuInfoDto } from './dto';
import { OrganizationInfoService } from './organization-info.service';
import { CONFIG_VERB } from './organization.constants';

@Controller('admin/bi-hub/bu-info')
@ApiTags('bi-hub-organization (BU paths)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class OrganizationInfoController {
  constructor(private readonly info: OrganizationInfoService) {}

  // Either permission is enough: the report form picks a path from this list, the config screen manages it
  @Get()
  @RequirePermission(DESCRIPTIVE_VERB.VIEW, CONFIG_VERB.VIEW)
  findAll(@Query() query: SearchBuInfoDto) {
    return this.info.findInfo(query);
  }

  // Deletes divisions, centers and departments, so it needs the same permission as deleting them one by one
  @Delete()
  @RequirePermission(CONFIG_VERB.DELETE)
  deleteMany(@Query() query: DeleteBuInfoDto, @Req() req: RequestWithInfo) {
    return this.info.deleteInfo(query, viewerOf(req));
  }
}
