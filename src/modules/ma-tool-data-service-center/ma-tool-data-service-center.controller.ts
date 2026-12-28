import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { RequestWithInfo } from '@common/types/request-with-info';
import { MaToolListQueryDto } from '@modules/ma-tool-config/common/ma-tool-list-query.dto';
import { callerId } from '@modules/ma-tool-config/common/ma-tool-route.helper';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BookmarkDataServiceCenterDto, SearchDataServiceCenterDto } from './ma-tool-data-service-center.dto';
import { MaToolDataServiceCenterService } from './ma-tool-data-service-center.service';

// Portal side: any signed-in user, active centers only
@Controller('ma-tool/data-service-center')
@ApiTags('ma-tool-data-service-center (user)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard)
export class MaToolDataServiceCenterController {
  constructor(private readonly service: MaToolDataServiceCenterService) {}

  @Get()
  findAll(@Query() query: SearchDataServiceCenterDto, @Req() req: RequestWithInfo) {
    return this.service.findAll(query, callerId(req));
  }

  @Get('module-type')
  async findTypes() {
    return { data: await this.service.findTypes() };
  }

  @Get('recently-used')
  findRecentlyUsed(@Query() query: MaToolListQueryDto, @Req() req: RequestWithInfo) {
    return this.service.findRecentlyUsed(query, callerId(req));
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return { data: await this.service.findOne(id, callerId(req)) };
  }

  @Post('bookmark')
  @HttpCode(200)
  async bookmark(@Body() body: BookmarkDataServiceCenterDto, @Req() req: RequestWithInfo) {
    return { data: await this.service.bookmark(body.moduleId, callerId(req)) };
  }

  @Delete(':id/bookmark')
  async removeBookmark(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    await this.service.removeBookmark(id, callerId(req));
    return { data: null };
  }

  @Post(':id/view')
  @HttpCode(200)
  async recordUse(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return { data: await this.service.recordUse(id, callerId(req)) };
  }
}
