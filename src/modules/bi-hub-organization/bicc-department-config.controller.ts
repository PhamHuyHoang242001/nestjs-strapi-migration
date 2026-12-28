import { RequireDataAccess } from '@common/authorization/decorators/require-data-access.decorator';
import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { DataAccessInterceptor } from '@common/authorization/interceptors/data-access.interceptor';
import { BearerGuard } from '@common/guards';
import { IsMaintenanceGuard } from '@common/guards/is-maintenance.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import { DeleteIdsDto } from '@modules/bi-hub-descriptive-report/dto/catalog-descriptive-report.dto';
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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { BiccDepartmentConfigReadService } from './bicc-department-config-read.service';
import { BiccDepartmentConfigWriteService, UploadedImage } from './bicc-department-config-write.service';
import { CreateBiccDepartmentConfigDto, SearchBiccDepartmentConfigDto, UpdateBiccDepartmentConfigDto } from './dto';
import { departmentScopeOf } from './organization-scope.helper';
import { BICC_TABLE, CONFIG_VERB, PORTAL_VIEW } from './organization.constants';

// Kept in memory until it is checked: everything under public/ is served without a guard
const ImageInterceptor = FileInterceptor('files', {
  storage: memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Config screen of BICC departments. `GET admin/bi-hub/bicc-department/pic` belongs to the descriptive module,
// whose controllers must be registered first, or `:id` would take that path.
@Controller('admin/bi-hub/bicc-department')
@ApiTags('bi-hub-organization (BICC department config)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class BiccDepartmentConfigController {
  constructor(
    private readonly read: BiccDepartmentConfigReadService,
    private readonly write: BiccDepartmentConfigWriteService,
  ) {}

  // The scope only fills `is_enable`; the config permission shows every department
  @Get()
  @RequirePermission(CONFIG_VERB.VIEW)
  @RequireDataAccess(BICC_TABLE, PORTAL_VIEW)
  @UseInterceptors(DataAccessInterceptor)
  findAll(@Query() query: SearchBiccDepartmentConfigDto, @Req() req: RequestWithInfo) {
    return this.read.findAll(query, departmentScopeOf(req));
  }

  @Get(':id')
  @RequirePermission(CONFIG_VERB.VIEW)
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.read.findOne(id);
  }

  @Post()
  @HttpCode(200)
  @RequirePermission(CONFIG_VERB.CREATE)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(ImageInterceptor)
  create(
    @Body() body: CreateBiccDepartmentConfigDto,
    @UploadedFile() image: UploadedImage | undefined,
    @Req() req: RequestWithInfo,
  ) {
    return this.write.create(body, image, viewerOf(req));
  }

  @Patch(':id')
  @RequirePermission(CONFIG_VERB.EDIT)
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(ImageInterceptor)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateBiccDepartmentConfigDto,
    @UploadedFile() image: UploadedImage | undefined,
    @Req() req: RequestWithInfo,
  ) {
    return this.write.update(id, body, image, viewerOf(req));
  }

  @Delete()
  @RequirePermission(CONFIG_VERB.DELETE)
  deleteMany(@Query() query: DeleteIdsDto, @Req() req: RequestWithInfo) {
    return this.write.deleteMany(query.ids, viewerOf(req));
  }
}
