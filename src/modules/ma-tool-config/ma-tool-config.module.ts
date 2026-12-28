import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { DataAccessModule } from '@modules/data-access/data-access.module';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { MaToolBranchUserService } from './branch/ma-tool-branch-user.service';
import { MaToolBranchController } from './branch/ma-tool-branch.controller';
import { MaToolBranchService } from './branch/ma-tool-branch.service';
import { MaToolReportConfigController } from './report-config/ma-tool-report-config.controller';
import { MaToolReportConfigService } from './report-config/ma-tool-report-config.service';
import { MaToolS3Controller } from './s3/ma-tool-s3.controller';
import { MaToolS3Service } from './s3/ma-tool-s3.service';
import { MaToolServiceConfigController } from './service-config/ma-tool-service-config.controller';
import { MaToolServiceConfigService } from './service-config/ma-tool-service-config.service';
import { MaToolUserBranchWriteService } from './user-branch/ma-tool-user-branch-write.service';
import { MaToolUserBranchController } from './user-branch/ma-tool-user-branch.controller';
import { MaToolUserBranchService } from './user-branch/ma-tool-user-branch.service';

@Module({
  imports: [DataAccessModule],
  controllers: [
    MaToolS3Controller,
    MaToolServiceConfigController,
    MaToolBranchController,
    MaToolUserBranchController,
    MaToolReportConfigController,
  ],
  providers: [
    MaToolS3Service,
    MaToolServiceConfigService,
    MaToolBranchService,
    MaToolBranchUserService,
    MaToolUserBranchService,
    MaToolUserBranchWriteService,
    MaToolReportConfigService,
    AdminRepository,
    UserRepository,
  ],
})
export class MaToolConfigModule {}
