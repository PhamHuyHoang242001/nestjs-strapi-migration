import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { OwnerScopeGuard } from '@common/authorization/guards/owner-scope.guard';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { DataAccessInterceptor } from '@common/authorization/interceptors/data-access.interceptor';
import { BearerGuard } from '@common/guards';
import { IsMaintenanceGuard } from '@common/guards/is-maintenance.guard';
import { IsSuperAdminGuard } from '@common/guards/is-super-admin.guard';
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
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CreateMaToolWorkspaceDto,
  DeleteManyMaToolDto,
  MaToolPageQueryDto,
  SearchMaToolWorkspaceDto,
  SearchMaToolWorkspaceHistoryDto,
  SearchMaToolWorkspaceUserDto,
  UpdateMaToolWorkspaceDto,
} from './dto';
import { MaToolWrite, scopeOf, viewerOf, WorkspaceScoped } from './ma-tool-route.decorator';
import { MaToolWorkspaceMemberService } from './ma-tool-workspace-member.service';
import { MaToolWorkspaceWriteService } from './ma-tool-workspace-write.service';
import { WORKSPACE_TABLE, WORKSPACE_VERB } from './ma-tool-workspace.constants';
import { MaToolWorkspaceService } from './ma-tool-workspace.service';

const { VIEW, CREATE, EDIT } = WORKSPACE_VERB;

// Management routes. There is no separate admin login: access comes from role + data_access.
@Controller('admin/ma-tool')
@ApiTags('ma-tool-workspace (admin)')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard, OwnerScopeGuard)
@UseInterceptors(DataAccessInterceptor)
export class MaToolWorkspaceAdminController {
  constructor(
    private readonly service: MaToolWorkspaceService,
    private readonly writeService: MaToolWorkspaceWriteService,
    private readonly members: MaToolWorkspaceMemberService,
  ) {}

  // No record or parent exists yet, so the verb alone decides
  @Post('workspace')
  @HttpCode(200)
  @RequirePermission(CREATE)
  create(@Body() body: CreateMaToolWorkspaceDto, @Req() req: RequestWithInfo) {
    return this.writeService.create(body, viewerOf(req).userId);
  }

  @Get('workspace')
  @WorkspaceScoped(VIEW)
  findAll(@Query() query: SearchMaToolWorkspaceDto, @Req() req: RequestWithInfo) {
    return this.service.findAll(query, scopeOf(req), viewerOf(req).userId, 'admin');
  }

  @Get('workspace-history')
  @WorkspaceScoped(VIEW)
  findHistory(@Query() query: SearchMaToolWorkspaceHistoryDto, @Req() req: RequestWithInfo) {
    return this.service.findHistory(query, scopeOf(req));
  }

  @Get('admin-workspace')
  @WorkspaceScoped(VIEW)
  findAdmins(@Query() query: MaToolPageQueryDto, @Req() req: RequestWithInfo) {
    return this.members.findAdmins(query, scopeOf(req));
  }

  @Get('approver-workspace')
  @WorkspaceScoped(VIEW)
  findApprovers(@Query() query: MaToolPageQueryDto, @Req() req: RequestWithInfo) {
    return this.members.findApprovers(query, scopeOf(req));
  }

  @Get('allow-user-workspace')
  @WorkspaceScoped(VIEW)
  findMembers(@Query() query: SearchMaToolWorkspaceUserDto, @Req() req: RequestWithInfo) {
    return this.members.findMembers(query, scopeOf(req), 'admin');
  }

  @Get('workspace/:id')
  @WorkspaceScoped(VIEW)
  findOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.service.findOne(id, scopeOf(req), viewerOf(req), 'admin');
  }

  @Patch('workspace/:id')
  @MaToolWrite(EDIT, WORKSPACE_TABLE)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateMaToolWorkspaceDto,
    @Req() req: RequestWithInfo,
  ) {
    return this.writeService.update(id, body, viewerOf(req).userId, scopeOf(req));
  }

  // Fixed path stays above `workspace/:id`, or Nest would read it as an id
  @Delete('workspace/delete-many')
  @UseGuards(IsSuperAdminGuard)
  deleteMany(@Query() query: DeleteManyMaToolDto, @Req() req: RequestWithInfo) {
    return this.writeService.deleteMany(query.ids, viewerOf(req).userId);
  }

  @Delete('workspace/:id')
  @UseGuards(IsSuperAdminGuard)
  deleteOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.writeService.deleteOne(id, viewerOf(req).userId);
  }
}
