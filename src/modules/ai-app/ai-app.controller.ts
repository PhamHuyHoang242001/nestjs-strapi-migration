import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { BearerGuard, IsMaintenanceGuard, PermissionGuard } from '@common/guards';
import { RequestWithInfo } from '@common/types/request-with-info';
import { PortalListQueryDto } from '@modules/common-service/dto/portal-list-query.dto';
import { userIdOf } from '@modules/common-service/helpers/portal-list.helper';
import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AiAppExtractService, ODE_UPLOAD_PERMISSION } from './ai-app-extract.service';
import { AiAppInteractionService } from './ai-app-interaction.service';
import { AiAppService } from './ai-app.service';
import { BookmarkAiAppDto, CustomProfileDto, ExtractFileDto, LikeAiAppDto, SearchAiAppDto } from './dto/ai-app.dto';

@Controller()
@ApiTags('ai-app')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class AiAppController {
  constructor(
    private readonly service: AiAppService,
    private readonly interaction: AiAppInteractionService,
    private readonly extractor: AiAppExtractService,
  ) {}

  @Get('ai-app-category/all')
  findCategories(@Query() query: PortalListQueryDto) {
    return this.service.findCategories(query);
  }

  // Stays above `ai-app/:id`, or Nest would read "all" as an id
  @Get('ai-app/all')
  findAll(@Query() query: SearchAiAppDto, @Req() req: RequestWithInfo) {
    return this.service.findAll(query, userIdOf(req));
  }

  @Get('ai-app/:id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Post('ai-app/:id/like')
  @HttpCode(200)
  like(@Param('id', ParseIntPipe) id: number, @Body() body: LikeAiAppDto, @Req() req: RequestWithInfo) {
    return this.interaction.like(id, body.quantity, userIdOf(req));
  }

  @Post('ai-app/:id/bookmark')
  @HttpCode(200)
  bookmark(@Param('id', ParseIntPipe) id: number, @Body() body: BookmarkAiAppDto, @Req() req: RequestWithInfo) {
    return this.interaction.bookmark(id, body.is_save_bookmark, userIdOf(req));
  }

  @Post('ai-app/:id/custom-profile/invocation')
  @HttpCode(200)
  invokeProfile(@Param('id', ParseIntPipe) id: number, @Body() body: CustomProfileDto, @Req() req: RequestWithInfo) {
    return this.extractor.invokeProfile(id, body, req.info);
  }

  @Post('ai-app/:id/generate')
  @HttpCode(200)
  extractTables(@Param('id', ParseIntPipe) id: number, @Body() body: ExtractFileDto, @Req() req: RequestWithInfo) {
    return this.extractor.extractTables(id, body, req.info);
  }

  @Post('ai-app/:id/ode-extract')
  @HttpCode(200)
  @RequirePermission(ODE_UPLOAD_PERMISSION)
  extractOde(@Param('id', ParseIntPipe) id: number, @Body() body: ExtractFileDto, @Req() req: RequestWithInfo) {
    return this.extractor.extractOde(id, body, req.info);
  }

  @Post('ai-app/:id/cavet-extract')
  @HttpCode(200)
  extractCavet(@Param('id', ParseIntPipe) id: number, @Body() body: ExtractFileDto, @Req() req: RequestWithInfo) {
    return this.extractor.extractCavet(id, body, req.info);
  }
}
