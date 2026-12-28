import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { RequestWithInfo } from '@common/types/request-with-info';
import { userIdOf } from '@modules/common-service/helpers/portal-list.helper';
import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BookmarkIdeaDto, CategoryGroupDto, CategoryIdDto, SearchWinnovateIdeaDto } from './dto/winnovate.dto';
import { WinnovateIdeaService } from './winnovate-idea.service';

// Fixed paths stay above `:id`, or Nest would read them as an id
@Controller('winnovate-idea')
@ApiTags('winnovate')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard)
export class WinnovateIdeaController {
  constructor(private readonly service: WinnovateIdeaService) {}

  @Get('all')
  findAll(@Query() query: SearchWinnovateIdeaDto, @Req() req: RequestWithInfo) {
    return this.service.findAll(query, userIdOf(req));
  }

  @Get('group')
  findGroups(@Query() query: CategoryIdDto) {
    return this.service.findGroups(query.categoryId);
  }

  @Get('topic')
  findTopics(@Query() query: CategoryGroupDto) {
    return this.service.findTopics(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post(':id/bookmark')
  @HttpCode(200)
  bookmark(@Param('id', ParseIntPipe) id: number, @Body() body: BookmarkIdeaDto, @Req() req: RequestWithInfo) {
    return this.service.bookmark(id, body.is_save_bookmark, userIdOf(req));
  }
}
