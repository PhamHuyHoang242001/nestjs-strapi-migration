import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { DeleteManyQueryDto } from '../common/ma-tool-list-query.dto';
import { callerId } from '../common/ma-tool-route.helper';
import { CreateMaToolServiceDto, SearchMaToolServiceDto, UpdateMaToolServiceDto } from './ma-tool-service-config.dto';
import { MaToolServiceConfigService } from './ma-tool-service-config.service';

// Every route here returns the service token, as the old admin screen did
@Controller('ma-tool/service')
@ApiTags('ma-tool-service-config')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class MaToolServiceConfigController {
  constructor(private readonly service: MaToolServiceConfigService) {}

  @Get()
  @RequirePermission('perm_service_config_view')
  findAll(@Query() query: SearchMaToolServiceDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @RequirePermission('perm_service_config_view')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return { data: await this.service.findOne(id) };
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('perm_service_config_create')
  async create(@Body() body: CreateMaToolServiceDto, @Req() req: RequestWithInfo) {
    return { data: await this.service.create(body, callerId(req)) };
  }

  @Patch(':id')
  @RequirePermission('perm_service_config_update')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateMaToolServiceDto,
    @Req() req: RequestWithInfo,
  ) {
    return { data: await this.service.update(id, body, callerId(req)) };
  }

  @Delete('delete-many')
  @RequirePermission('perm_service_config_delete')
  async deleteMany(@Query() query: DeleteManyQueryDto, @Req() req: RequestWithInfo) {
    return { data: await this.service.deleteMany(query.ids, callerId(req)) };
  }
}
