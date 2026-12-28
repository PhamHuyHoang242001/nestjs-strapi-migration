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
  ParseEnumPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BiHubDescriptiveReportBuService, BuLevel } from './bi-hub-descriptive-report-bu.service';
import { BiHubDescriptiveReportLabelService } from './bi-hub-descriptive-report-label.service';
import { DESCRIPTIVE_VERB } from './descriptive-report.constants';
import { viewerOf } from './descriptive-route.decorator';
import {
  CreateBuUnitDto,
  DeleteBuInfoDto,
  DeleteIdDto,
  DeleteIdsDto,
  LabelDto,
  PageQueryDto,
  SearchBuInfoDto,
  UpdateBuUnitDto,
} from './dto';

const { VIEW, CREATE, EDIT, DELETE } = DESCRIPTIVE_VERB;

// Express 5 paths have no inline alternatives, so the level is checked by this pipe.
// These routes are registered last: every other /admin/bi-hub path must win over `:level`.
const LevelPipe = new ParseEnumPipe({ division: 'division', center: 'center', department: 'department' });

// Lists the report form picks from: labels and division / center / department
@Controller('admin/bi-hub')
@ApiTags('bi-hub-descriptive-report (catalog)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class BiHubDescriptiveReportCatalogController {
  constructor(
    private readonly labels: BiHubDescriptiveReportLabelService,
    private readonly bu: BiHubDescriptiveReportBuService,
  ) {}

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

  @Delete('label')
  @RequirePermission(DELETE)
  deleteLabels(@Query() query: DeleteIdsDto) {
    return this.labels.deleteMany(query.ids);
  }

  @Get('bu-info')
  @RequirePermission(VIEW)
  findBuInfo(@Query() query: SearchBuInfoDto) {
    return this.bu.findInfo(query);
  }

  @Delete('bu-info')
  @RequirePermission(DELETE)
  deleteBuInfo(@Query() query: DeleteBuInfoDto, @Req() req: RequestWithInfo) {
    return this.bu.deleteInfo(query, viewerOf(req));
  }

  @Get(':level')
  @RequirePermission(VIEW)
  findUnits(@Param('level', LevelPipe) level: BuLevel, @Query() query: SearchBuInfoDto) {
    return this.bu.findAll(level, query);
  }

  @Get(':level/:id')
  @RequirePermission(VIEW)
  findUnit(@Param('level', LevelPipe) level: BuLevel, @Param('id', ParseIntPipe) id: number) {
    return this.bu.findOne(level, id);
  }

  @Post(':level')
  @HttpCode(200)
  @RequirePermission(CREATE)
  createUnit(@Param('level', LevelPipe) level: BuLevel, @Body() body: CreateBuUnitDto, @Req() req: RequestWithInfo) {
    return this.bu.create(level, body, viewerOf(req).userId);
  }

  @Patch(':level/:id')
  @RequirePermission(EDIT)
  updateUnit(
    @Param('level', LevelPipe) level: BuLevel,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateBuUnitDto,
    @Req() req: RequestWithInfo,
  ) {
    return this.bu.update(level, id, body, viewerOf(req));
  }

  @Delete(':level')
  @RequirePermission(DELETE)
  deleteUnit(@Param('level', LevelPipe) level: BuLevel, @Query() query: DeleteIdDto, @Req() req: RequestWithInfo) {
    return this.bu.deleteOne(level, query.id, viewerOf(req));
  }
}
