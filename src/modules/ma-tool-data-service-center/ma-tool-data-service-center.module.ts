import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { MaToolDataServiceCenterAdminController } from './ma-tool-data-service-center-admin.controller';
import { MaToolDataServiceCenterAdminService } from './ma-tool-data-service-center-admin.service';
import { MaToolDataServiceCenterController } from './ma-tool-data-service-center.controller';
import { MaToolDataServiceCenterService } from './ma-tool-data-service-center.service';

@Module({
  controllers: [MaToolDataServiceCenterAdminController, MaToolDataServiceCenterController],
  providers: [MaToolDataServiceCenterAdminService, MaToolDataServiceCenterService, AdminRepository, UserRepository],
})
export class MaToolDataServiceCenterModule {}
