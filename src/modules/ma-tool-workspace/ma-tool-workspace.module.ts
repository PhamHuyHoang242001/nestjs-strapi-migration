import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { DataAccessModule } from '@modules/data-access/data-access.module';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { MaToolAccessService } from './ma-tool-access.service';
import { MaToolPeopleService } from './ma-tool-people.service';
import { MaToolWorkspaceAdminController } from './ma-tool-workspace-admin.controller';
import { MaToolWorkspaceMemberService } from './ma-tool-workspace-member.service';
import { MaToolWorkspaceUserController } from './ma-tool-workspace-user.controller';
import { MaToolWorkspaceWriteService } from './ma-tool-workspace-write.service';
import { MaToolWorkspaceService } from './ma-tool-workspace.service';

@Module({
  imports: [DataAccessModule],
  controllers: [MaToolWorkspaceUserController, MaToolWorkspaceAdminController],
  providers: [
    MaToolAccessService,
    MaToolPeopleService,
    MaToolWorkspaceService,
    MaToolWorkspaceMemberService,
    MaToolWorkspaceWriteService,
    AdminRepository,
    UserRepository,
  ],
  exports: [MaToolAccessService, MaToolPeopleService, MaToolWorkspaceMemberService],
})
export class MaToolWorkspaceModule {}
