import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { PortalSearchQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import { Controller, Get, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SearchWinnovateGroupDto, SearchWinnovateTopicDto } from './dto/winnovate.dto';
import { WinnovateCatalogService } from './winnovate-catalog.service';

// The `/all` routes stay above `/:id`, or Nest would read "all" as an id
@Controller()
@ApiTags('winnovate')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard)
export class WinnovateCatalogController {
  constructor(private readonly service: WinnovateCatalogService) {}

  @Get('winnovate-category/all')
  findCategories(@Query() query: PortalSearchQueryDto) {
    return this.service.findCategories(query);
  }

  @Get('winnovate-category/:id')
  findCategory(@Param('id', ParseIntPipe) id: number) {
    return this.service.findCategory(id);
  }

  @Get('winnovate-group/all')
  findGroups(@Query() query: SearchWinnovateGroupDto) {
    return this.service.findGroups(query);
  }

  @Get('winnovate-group/:id')
  findGroup(@Param('id', ParseIntPipe) id: number) {
    return this.service.findGroup(id);
  }

  @Get('winnovate-topic/all')
  findTopics(@Query() query: SearchWinnovateTopicDto) {
    return this.service.findTopics(query);
  }

  @Get('winnovate-topic/:id')
  findTopic(@Param('id', ParseIntPipe) id: number) {
    return this.service.findTopic(id);
  }
}
