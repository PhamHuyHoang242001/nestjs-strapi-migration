import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { OwnerScopeGuard } from '@common/authorization/guards/owner-scope.guard';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { DataAccessInterceptor } from '@common/authorization/interceptors/data-access.interceptor';
import { BearerGuard } from '@common/guards';
import { IsMaintenanceGuard } from '@common/guards/is-maintenance.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import { DeleteManyMaToolDto, MaToolPageQueryDto } from '@modules/ma-tool-workspace/dto';
import { MaToolWrite, scopeOf, viewerOf, WorkspaceScoped } from '@modules/ma-tool-workspace/ma-tool-route.decorator';
import { TEMPLATE_TABLE } from '@modules/ma-tool-workspace/ma-tool-workspace.constants';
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
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import {
  BookmarkMaToolTemplateDto,
  BulkUpdateMaToolTemplateStatusDto,
  CreateMaToolTemplateDto,
  MaToolTemplateFilterDto,
  SearchMaToolTemplateDto,
  SearchMaToolTemplateHistoryDto,
  UpdateMaToolTemplateDto,
  UpdateMaToolTemplateStatusDto,
} from './dto';
import { MaToolTemplateHistoryService } from './ma-tool-template-history.service';
import { MaToolTemplateStatusService } from './ma-tool-template-status.service';
import { MaToolTemplateWriteService, TemplateActor } from './ma-tool-template-write.service';
import { TEMPLATE_VERB } from './ma-tool-template.constants';
import { MaToolTemplateService } from './ma-tool-template.service';

const { VIEW, CREATE, EDIT, DELETE, APPROVE } = TEMPLATE_VERB;

const actorOf = (req: RequestWithInfo): TemplateActor => ({
  ...viewerOf(req),
  email: String(req.info?.user?.email ?? ''),
});

// Fixed paths stay above `:id`, or Nest would read them as an id
@Controller('ma-tool')
@ApiTags('ma-tool-template')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard, OwnerScopeGuard)
@UseInterceptors(DataAccessInterceptor)
export class MaToolTemplateController {
  constructor(
    private readonly service: MaToolTemplateService,
    private readonly writeService: MaToolTemplateWriteService,
    private readonly statusService: MaToolTemplateStatusService,
    private readonly historyService: MaToolTemplateHistoryService,
  ) {}

  @Get('template/user-create')
  @WorkspaceScoped(VIEW)
  findCreators(@Query() query: MaToolPageQueryDto, @Req() req: RequestWithInfo) {
    return this.service.findCreators(query, scopeOf(req));
  }

  @Get('template/user-update')
  @WorkspaceScoped(VIEW)
  findUpdaters(@Query() query: MaToolPageQueryDto, @Req() req: RequestWithInfo) {
    return this.service.findUpdaters(query, scopeOf(req));
  }

  @Get('template/stats')
  @WorkspaceScoped(VIEW)
  findStats(@Query() query: MaToolTemplateFilterDto, @Req() req: RequestWithInfo) {
    return this.service.findStats(query, scopeOf(req), viewerOf(req).userId);
  }

  @Get('template')
  @WorkspaceScoped(VIEW)
  findAll(@Query() query: SearchMaToolTemplateDto, @Req() req: RequestWithInfo) {
    return this.service.findAll(query, scopeOf(req), viewerOf(req).userId);
  }

  @Get('template-history/user-update')
  @WorkspaceScoped(VIEW)
  findHistoryUpdaters(@Query() query: SearchMaToolTemplateHistoryDto, @Req() req: RequestWithInfo) {
    return this.historyService.findUpdaters(query, scopeOf(req));
  }

  @Get('template-history')
  @WorkspaceScoped(VIEW)
  findHistory(@Query() query: SearchMaToolTemplateHistoryDto, @Req() req: RequestWithInfo) {
    return this.historyService.findAll(query, scopeOf(req));
  }

  @Get('validation-config')
  @RequirePermission(VIEW)
  findValidationConfig() {
    return this.service.findValidationConfig();
  }

  @Get('template/:id/download')
  @WorkspaceScoped(VIEW)
  async download(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo, @Res() res: Response) {
    const { fileName, content } = await this.service.buildWorkbook(id, scopeOf(req));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    res.end(content);
  }

  @Get('template/:id')
  @WorkspaceScoped(VIEW)
  findOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.service.findOne(id, scopeOf(req), viewerOf(req));
  }

  // No template exists yet, so the service checks the caller against the workspace in the body
  @Post('template')
  @HttpCode(200)
  @RequirePermission(CREATE)
  create(@Body() body: CreateMaToolTemplateDto, @Req() req: RequestWithInfo) {
    return this.writeService.create(body, actorOf(req));
  }

  @Post('template/bookmark')
  @HttpCode(200)
  @WorkspaceScoped(VIEW)
  addBookmark(@Body() body: BookmarkMaToolTemplateDto, @Req() req: RequestWithInfo) {
    return this.service.addBookmark(body.templateId, scopeOf(req), viewerOf(req).userId);
  }

  @Patch('template/update-status')
  @WorkspaceScoped(APPROVE)
  bulkUpdateStatus(@Body() body: BulkUpdateMaToolTemplateStatusDto, @Req() req: RequestWithInfo) {
    return this.statusService.bulkUpdateStatus(body, actorOf(req), scopeOf(req));
  }

  // Either verb opens the route; the service then checks the one the requested status needs
  @Patch('template/:id/update-status')
  @RequirePermission(APPROVE, EDIT)
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateMaToolTemplateStatusDto,
    @Req() req: RequestWithInfo,
  ) {
    return this.statusService.updateStatus(id, body, actorOf(req));
  }

  @Patch('template/:id')
  @MaToolWrite(EDIT, TEMPLATE_TABLE)
  update(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateMaToolTemplateDto, @Req() req: RequestWithInfo) {
    return this.writeService.update(id, body, actorOf(req), scopeOf(req));
  }

  @Delete('template/delete-many')
  @WorkspaceScoped(DELETE)
  deleteMany(@Query() query: DeleteManyMaToolDto, @Req() req: RequestWithInfo) {
    return this.statusService.deleteMany(query.ids, actorOf(req), scopeOf(req));
  }

  @Delete('template/:id')
  @MaToolWrite(DELETE, TEMPLATE_TABLE)
  deleteOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.statusService.deleteOne(id, actorOf(req), scopeOf(req));
  }

  // Only touches the caller's own bookmark, so it still works after access to the workspace is lost
  @Delete('template/:id/bookmark')
  @RequirePermission(VIEW)
  removeBookmark(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.service.removeBookmark(id, viewerOf(req).userId);
  }
}
