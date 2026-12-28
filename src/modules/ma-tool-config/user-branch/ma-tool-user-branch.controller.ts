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
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { DeleteManyQueryDto } from '../common/ma-tool-list-query.dto';
import { callerId } from '../common/ma-tool-route.helper';
import { MaToolUserBranchWriteService } from './ma-tool-user-branch-write.service';
import {
  AssignUserBranchDto,
  DownloadUserBranchDto,
  EditUserBranchDto,
  SearchUserBranchDto,
  SearchUserBranchHistoryDto,
  UserIdQueryDto,
} from './ma-tool-user-branch.dto';
import { MaToolUserBranchService } from './ma-tool-user-branch.service';

const VIEW = 'perm_branch_config_view';

@Controller('ma-tool')
@ApiTags('ma-tool-user-branch')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
export class MaToolUserBranchController {
  constructor(
    private readonly service: MaToolUserBranchService,
    private readonly writeService: MaToolUserBranchWriteService,
  ) {}

  @Get('mapping-branch')
  @RequirePermission(VIEW)
  findAll(@Query() query: SearchUserBranchDto) {
    return this.service.findAll(query);
  }

  @Get('mapping-branch/primary')
  @RequirePermission(VIEW)
  async findPrimary(@Query() query: UserIdQueryDto) {
    const { userId, username, email, primaryBranch } = await this.service.findByUser(+query.userId);
    return { data: { userId, username, email, primaryBranch } };
  }

  @Get('mapping-branch/all/download-user')
  @RequirePermission(VIEW)
  async download(@Query() query: DownloadUserBranchDto, @Res() res: Response) {
    await this.service.download(query, res);
  }

  @Get('mapping-branch/:id/mapping')
  @RequirePermission(VIEW)
  async findByUser(@Param('id', ParseIntPipe) userId: number) {
    return { data: await this.service.findByUser(userId) };
  }

  @Get('user-branch-history')
  @RequirePermission(VIEW)
  findHistory(@Query() query: SearchUserBranchHistoryDto) {
    return this.service.findHistory(query);
  }

  @Post('mapping-branch')
  @HttpCode(200)
  @RequirePermission('perm_branch_config_create')
  async assign(@Body() body: AssignUserBranchDto, @Req() req: RequestWithInfo) {
    return { data: await this.writeService.assign(body, callerId(req)) };
  }

  @Patch('mapping-branch/:userId/edit')
  @RequirePermission('perm_branch_config_update')
  async edit(
    @Param('userId', ParseIntPipe) userId: number,
    @Body() body: EditUserBranchDto,
    @Req() req: RequestWithInfo,
  ) {
    return { data: await this.writeService.edit(userId, body, callerId(req)) };
  }

  @Delete('mapping-branch/delete-many')
  @RequirePermission('perm_branch_config_delete')
  async deleteMany(@Query() query: DeleteManyQueryDto, @Req() req: RequestWithInfo) {
    return { data: await this.writeService.deleteMany(query.ids, callerId(req)) };
  }
}
