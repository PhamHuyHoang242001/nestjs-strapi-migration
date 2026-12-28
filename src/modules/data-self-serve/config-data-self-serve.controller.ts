import { PermissionGuard, RequirePermission } from '@common/authorization';
import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { RequestWithInfo } from '@common/types/request-with-info';
import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConfigDataSelfServeService } from './config-data-self-serve.service';
import {
  CreateConfigDataSelfServeDto,
  SearchConfigDataSelfServeDto,
  UpdateConfigDataSelfServeDto,
} from './dto/config-data-self-serve.dto';

@Controller()
@ApiTags('config-data-self-serve')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class ConfigDataSelfServeController {
  constructor(private readonly service: ConfigDataSelfServeService) {}

  @ApiOperation({ summary: 'List config data self-serve (paginated)' })
  @Get('config-data-self-serve')
  @RequirePermission('config_data_self_serve_view')
  findAll(@Query() query: SearchConfigDataSelfServeDto) {
    return this.service.findAll(query);
  }

  @ApiOperation({ summary: 'Get config data self-serve by ID' })
  @Get('config-data-self-serve/:id')
  @RequirePermission('config_data_self_serve_view')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @ApiOperation({ summary: 'Create config data self-serve' })
  @Post('config-data-self-serve')
  @RequirePermission('config_data_self_serve_create')
  create(@Body() body: CreateConfigDataSelfServeDto, @Req() req: RequestWithInfo) {
    const userId = Number(req.info?.user?.id);
    return this.service.create(body, userId);
  }

  @ApiOperation({ summary: 'Update config data self-serve' })
  @Patch('config-data-self-serve/:id')
  @RequirePermission('config_data_self_serve_edit')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateConfigDataSelfServeDto,
    @Req() req: RequestWithInfo,
  ) {
    const userId = Number(req.info?.user?.id);
    return this.service.update(id, body, userId);
  }

  @ApiOperation({ summary: 'Delete config data self-serve' })
  @Delete('config-data-self-serve/:id')
  @RequirePermission('config_data_self_serve_delete')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
