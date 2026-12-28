import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { BiHubDescriptiveReportLabelService } from './bi-hub-descriptive-report-label.service';
import { DESCRIPTIVE_VERB } from './descriptive-report.constants';
import { viewerOf } from './descriptive-route.decorator';
import { ApproveLabelDto, DeleteIdsDto, LabelDto, PageQueryDto } from './dto';

const { VIEW, CREATE, EDIT, DELETE } = DESCRIPTIVE_VERB;

// Labels, shared by descriptive and diagnostic reports
@Controller('admin/bi-hub')
@ApiTags('bi-hub-descriptive-report (catalog)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class BiHubDescriptiveReportCatalogController {
  constructor(private readonly labels: BiHubDescriptiveReportLabelService) {}

  @Get('label')
  @RequirePermission(VIEW)
  findLabels(@Query() query: PageQueryDto) {
    return this.labels.findAll(query);
  }

  @Get('label/updated-users')
  @RequirePermission(VIEW)
  findLabelUpdaters() {
    return this.labels.findUpdaters();
  }

  // Fixed paths stay above `label/:id`, or Nest would read them as an id
  @Get('label/users-count')
  @RequirePermission(VIEW)
  countLabelUsers() {
    return this.labels.countUsers();
  }

  @Get('label/download/:id')
  @RequirePermission(VIEW)
  async downloadLabelUsers(@Param('id', ParseIntPipe) id: number, @Res() res: Response) {
    await this.labels.downloadUsers(id, res);
  }

  @Get('label/:id')
  @RequirePermission(VIEW)
  findLabel(@Param('id', ParseIntPipe) id: number) {
    return this.labels.findOne(id);
  }

  @Post('label')
  @HttpCode(200)
  @RequirePermission(CREATE)
  createLabel(@Body() body: LabelDto, @Req() req: RequestWithInfo) {
    return this.labels.create(body.name, viewerOf(req).userId);
  }

  @Patch('label/:id')
  @RequirePermission(EDIT)
  updateLabel(@Param('id', ParseIntPipe) id: number, @Body() body: LabelDto, @Req() req: RequestWithInfo) {
    return this.labels.update(id, body.name, viewerOf(req).userId);
  }

  @Patch('label/approval/:id')
  @RequirePermission(EDIT)
  approveLabel(@Param('id', ParseIntPipe) id: number, @Body() body: ApproveLabelDto, @Req() req: RequestWithInfo) {
    return this.labels.setStatus(id, body?.status, viewerOf(req).userId);
  }

  @Delete('label')
  @RequirePermission(DELETE)
  deleteLabels(@Query() query: DeleteIdsDto) {
    return this.labels.deleteMany(query.ids);
  }
}
