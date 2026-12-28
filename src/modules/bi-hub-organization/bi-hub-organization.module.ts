import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { DataAccessModule } from '@modules/data-access/data-access.module';
import { UploadsModule } from '@modules/upload/uploads.module';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { BiccDepartmentConfigReadService } from './bicc-department-config-read.service';
import { BiccDepartmentConfigWriteService } from './bicc-department-config-write.service';
import { BiccDepartmentConfigController } from './bicc-department-config.controller';
import { OrganizationInfoController } from './organization-info.controller';
import { OrganizationInfoService } from './organization-info.service';
import { OrganizationUnitControllers } from './organization-unit.controller';
import { OrganizationUnitService } from './organization-unit.service';
import { PortalBiccDepartmentController } from './portal-bicc-department.controller';

// Who is who in BI Hub: BICC departments, and division > center > department
@Module({
  imports: [DataAccessModule, UploadsModule],
  controllers: [
    PortalBiccDepartmentController,
    BiccDepartmentConfigController,
    ...OrganizationUnitControllers,
    OrganizationInfoController,
  ],
  providers: [
    BiccDepartmentConfigReadService,
    BiccDepartmentConfigWriteService,
    OrganizationUnitService,
    OrganizationInfoService,
    AdminRepository,
    UserRepository,
  ],
})
export class BiHubOrganizationModule {}
