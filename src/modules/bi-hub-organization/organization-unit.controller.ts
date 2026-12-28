import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { BearerGuard } from '@common/guards';
import { IsMaintenanceGuard } from '@common/guards/is-maintenance.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import { viewerOf } from '@modules/bi-hub-descriptive-report/descriptive-route.decorator';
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
  Type,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CreateBuUnitDto, DeleteIdDto, SearchBuInfoDto, UpdateBuUnitDto } from './dto';
import { OrganizationUnitService } from './organization-unit.service';
import { CONFIG_VERB, UnitLevel } from './organization.constants';

// Same five routes for each level. The level is part of the controller path, not a `:level` parameter,
// so it can never catch another /admin/bi-hub path.
function createUnitController(level: UnitLevel): Type<unknown> {
  @Controller(`admin/bi-hub/${level}`)
  @ApiTags('bi-hub-organization (division, center, department)')
  @ApiBearerAuth()
  @UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
  class OrganizationUnitController {
    constructor(readonly units: OrganizationUnitService) {}

    @Get()
    @RequirePermission(CONFIG_VERB.VIEW)
    findAll(@Query() query: SearchBuInfoDto) {
      return this.units.findAll(level, query);
    }

    @Get(':id')
    @RequirePermission(CONFIG_VERB.VIEW)
    findOne(@Param('id', ParseIntPipe) id: number) {
      return this.units.findOne(level, id);
    }

    @Post()
    @HttpCode(200)
    @RequirePermission(CONFIG_VERB.CREATE)
    create(@Body() body: CreateBuUnitDto, @Req() req: RequestWithInfo) {
      return this.units.create(level, body, viewerOf(req).userId);
    }

    @Patch(':id')
    @RequirePermission(CONFIG_VERB.EDIT)
    update(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateBuUnitDto, @Req() req: RequestWithInfo) {
      return this.units.update(level, id, body, viewerOf(req));
    }

    @Delete()
    @RequirePermission(CONFIG_VERB.DELETE)
    deleteOne(@Query() query: DeleteIdDto, @Req() req: RequestWithInfo) {
      return this.units.deleteOne(level, query.id, viewerOf(req));
    }
  }
  return OrganizationUnitController;
}

export const OrganizationUnitControllers = (['division', 'center', 'department'] as const).map(createUnitController);
