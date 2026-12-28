import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { BearerGuard, IsMaintenanceGuard } from '@common/guards';
import { RequestWithInfo } from '@common/types/request-with-info';
import { Controller, Get, Param, ParseIntPipe, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { MaToolListQueryDto } from '../common/ma-tool-list-query.dto';
import { callerId } from '../common/ma-tool-route.helper';
import { MaToolBranchUserService } from './ma-tool-branch-user.service';
import { DownloadBranchDto, DownloadBranchUserDto, OwnBranchQueryDto, SearchBranchDto } from './ma-tool-branch.dto';
import { MaToolBranchService } from './ma-tool-branch.service';

const VIEW = 'perm_branch_config_view';

@Controller('ma-tool/branch')
@ApiTags('ma-tool-branch')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class MaToolBranchController {
  constructor(
    private readonly service: MaToolBranchService,
    private readonly branchUsers: MaToolBranchUserService,
  ) {}

  @Get()
  @RequirePermission(VIEW)
  findAll(@Query() query: SearchBranchDto) {
    return this.service.findAll(query);
  }

  @Get('all/branches')
  @RequirePermission(VIEW)
  findNames(@Query() query: MaToolListQueryDto) {
    return this.service.findNames(query);
  }

  @Get('all/download')
  @RequirePermission(VIEW)
  async download(@Query() query: DownloadBranchDto, @Res() res: Response) {
    await this.service.download(query, res);
  }

  // Any signed-in user: the caller's own cross branches only
  @Get('user/branches')
  async findOwn(@Query() query: OwnBranchQueryDto, @Req() req: RequestWithInfo) {
    return { data: await this.service.findOwn(callerId(req), query) };
  }

  @Get('primary-user/:id')
  @RequirePermission(VIEW)
  findPrimaryUsers(@Param('id', ParseIntPipe) id: number, @Query() query: MaToolListQueryDto) {
    return this.branchUsers.findUsers(id, true, query);
  }

  @Get('cross-user/:id')
  @RequirePermission(VIEW)
  findCrossUsers(@Param('id', ParseIntPipe) id: number, @Query() query: MaToolListQueryDto) {
    return this.branchUsers.findUsers(id, false, query);
  }

  @Get('download-primary/:id')
  @RequirePermission(VIEW)
  async downloadPrimaryUsers(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: DownloadBranchUserDto,
    @Res() res: Response,
  ) {
    await this.branchUsers.download(id, true, query, res);
  }

  @Get('download-cross/:id')
  @RequirePermission(VIEW)
  async downloadCrossUsers(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: DownloadBranchUserDto,
    @Res() res: Response,
  ) {
    await this.branchUsers.download(id, false, query, res);
  }

  @Get(':id')
  @RequirePermission(VIEW)
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return { data: await this.service.findOne(id) };
  }
}
