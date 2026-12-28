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
import { CreateMaToolS3Dto, SearchMaToolS3Dto, UpdateMaToolS3Dto } from './ma-tool-s3.dto';
import { MaToolS3Service } from './ma-tool-s3.service';

@Controller('admin/ma-tool/s3')
@ApiTags('ma-tool-s3')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class MaToolS3Controller {
  constructor(private readonly service: MaToolS3Service) {}

  @Get()
  @RequirePermission('perm_s3_view')
  findAll(@Query() query: SearchMaToolS3Dto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @RequirePermission('perm_s3_view')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return { data: await this.service.findOne(id) };
  }

  @Post()
  @HttpCode(200)
  @RequirePermission('perm_s3_create')
  async create(@Body() body: CreateMaToolS3Dto, @Req() req: RequestWithInfo) {
    return { data: await this.service.create(body, callerId(req)) };
  }

  @Patch(':id')
  @RequirePermission('perm_s3_update')
  async update(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateMaToolS3Dto, @Req() req: RequestWithInfo) {
    return { data: await this.service.update(id, body, callerId(req)) };
  }

  @Delete('delete-many')
  @RequirePermission('perm_s3_delete')
  async deleteMany(@Query() query: DeleteManyQueryDto, @Req() req: RequestWithInfo) {
    return { data: await this.service.deleteMany(query.ids, callerId(req)) };
  }

  @Delete()
  @RequirePermission('perm_s3_delete')
  async deleteOne(@Query('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    await this.service.deleteOne(id, callerId(req));
    return { data: null };
  }
}
