import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { RequestWithInfo } from '@common/types/request-with-info';
import { DeleteManyQueryDto } from '@modules/ma-tool-config/common/ma-tool-list-query.dto';
import { callerId } from '@modules/ma-tool-config/common/ma-tool-route.helper';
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { MaToolDataServiceCenterAdminService } from './ma-tool-data-service-center-admin.service';
import {
  CreateDataServiceCenterDto,
  SearchDataServiceCenterAdminDto,
  UpdateDataServiceCenterDto,
} from './ma-tool-data-service-center.dto';

@Controller('admin/ma-tool/data-service-center')
@ApiTags('ma-tool-data-service-center (admin)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class MaToolDataServiceCenterAdminController {
  constructor(private readonly service: MaToolDataServiceCenterAdminService) {}

  @Get()
  @RequirePermission('data_service_center_view')
  findAll(@Query() query: SearchDataServiceCenterAdminDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @RequirePermission('data_service_center_view')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return { data: await this.service.findOne(id) };
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('data_service_center_create')
  async create(@Body() body: CreateDataServiceCenterDto, @Req() req: RequestWithInfo) {
    return { data: await this.service.create(body, callerId(req)) };
  }

  @Patch(':id')
  @RequirePermission('data_service_center_edit')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateDataServiceCenterDto,
    @Req() req: RequestWithInfo,
  ) {
    return { data: await this.service.update(id, body, callerId(req)) };
  }

  @Delete()
  @RequirePermission('data_service_center_delete')
  async deleteMany(@Query() query: DeleteManyQueryDto, @Req() req: RequestWithInfo) {
    return { data: await this.service.deleteMany(query.ids, callerId(req)) };
  }

  @Delete(':id')
  @RequirePermission('data_service_center_delete')
  async deleteOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return { data: await this.service.deleteOne(id, callerId(req)) };
  }
}
