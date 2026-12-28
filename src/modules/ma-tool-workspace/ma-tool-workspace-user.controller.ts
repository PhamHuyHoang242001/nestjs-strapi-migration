import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { DataAccessInterceptor } from '@common/authorization/interceptors/data-access.interceptor';
import { BearerGuard } from '@common/guards';
import { IsMaintenanceGuard } from '@common/guards/is-maintenance.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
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
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  BookmarkMaToolWorkspaceDto,
  MaToolPageQueryDto,
  SearchMaToolWorkspaceDto,
  SearchMaToolWorkspaceUserDto,
} from './dto';
import { scopeOf, viewerOf, WorkspaceScoped } from './ma-tool-route.decorator';
import { MaToolWorkspaceMemberService } from './ma-tool-workspace-member.service';
import { WORKSPACE_VERB } from './ma-tool-workspace.constants';
import { MaToolWorkspaceService } from './ma-tool-workspace.service';

const { VIEW } = WORKSPACE_VERB;

// Portal routes: active workspaces only
@Controller('ma-tool')
@ApiTags('ma-tool-workspace')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
@UseInterceptors(DataAccessInterceptor)
export class MaToolWorkspaceUserController {
  constructor(
    private readonly service: MaToolWorkspaceService,
    private readonly members: MaToolWorkspaceMemberService,
  ) {}

  @Get('allow-user-workspace')
  @WorkspaceScoped(VIEW)
  findMembers(@Query() query: SearchMaToolWorkspaceUserDto, @Req() req: RequestWithInfo) {
    return this.members.findMembers(query, scopeOf(req), 'user');
  }

  @Get('workspace')
  @WorkspaceScoped(VIEW)
  findAll(@Query() query: SearchMaToolWorkspaceDto, @Req() req: RequestWithInfo) {
    return this.service.findAll(query, scopeOf(req), viewerOf(req).userId, 'user');
  }

  // Fixed path stays above `workspace/:id`, or Nest would read it as an id
  @Get('workspace/bookmark')
  @WorkspaceScoped(VIEW)
  findBookmarked(@Query() query: MaToolPageQueryDto, @Req() req: RequestWithInfo) {
    return this.service.findBookmarked(query, scopeOf(req), viewerOf(req).userId);
  }

  @Get('workspace/:id')
  @WorkspaceScoped(VIEW)
  findOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.service.findOne(id, scopeOf(req), viewerOf(req), 'user');
  }

  @Post('workspace/bookmark')
  @HttpCode(200)
  @WorkspaceScoped(VIEW)
  addBookmark(@Body() body: BookmarkMaToolWorkspaceDto, @Req() req: RequestWithInfo) {
    return this.service.addBookmark(body.workspaceId, scopeOf(req), viewerOf(req).userId);
  }

  // Only touches the caller's own bookmark, so it still works after access to the workspace is lost
  @Delete('workspace/:id/bookmark')
  @RequirePermission(VIEW)
  removeBookmark(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.service.removeBookmark(id, viewerOf(req).userId);
  }
}
