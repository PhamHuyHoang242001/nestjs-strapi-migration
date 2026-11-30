import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { BearerGuard } from '@common/guards/bearer.guard';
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
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { dataHubCaller } from '../common/data-hub-caller.util';
import { DH_PERMISSIONS } from '../common/data-hub-permission-codes';
import { ListAvailablePhysicalTermQueryDto, UpdatePhysicalTermStatusDto } from './dto';
import { PhysicalTermDetailService } from './physical-term-detail.service';
import { PhysicalTermQueryService } from './physical-term-query.service';
import { PhysicalTermStatusService } from './physical-term-status.service';

// Physical terms are created and edited from the data-service forms (shared by every service that picks them);
// here they are read and switched active / inactive (never deleted).
// Static routes (available) are declared before ':id'.
@Controller('v1/data-hub/physical-terms')
@ApiTags('data-hub-physical-terms')
@ApiBearerAuth()
@UseGuards(BearerGuard, PermissionGuard)
@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
export class PhysicalTermController {
  constructor(
    private readonly queryService: PhysicalTermQueryService,
    private readonly detailService: PhysicalTermDetailService,
    private readonly statusService: PhysicalTermStatusService,
  ) {}

  @ApiOperation({ summary: 'Active physical terms a logical term form can attach (with source table and services)' })
  @Get('available')
  available(@Query() q: ListAvailablePhysicalTermQueryDto, @Req() req: RequestWithInfo) {
    dataHubCaller(req);
    return this.queryService.available(q);
  }

  @ApiOperation({ summary: 'Physical term detail (status and every service using it)' })
  @Get(':id')
  getById(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    dataHubCaller(req);
    return this.detailService.getById(id);
  }

  @ApiOperation({
    summary: 'Activate / deactivate a physical term (inactive only while no service uses it; 409 PHYSICAL_TERM_IN_USE)',
  })
  @Patch(':id/status')
  @RequirePermission(DH_PERMISSIONS.DATA_SERVICE_UPDATE)
  setStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdatePhysicalTermStatusDto,
    @Req() req: RequestWithInfo,
  ) {
    return this.statusService.setStatus(id, dto.status, dataHubCaller(req));
  }
}
