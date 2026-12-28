import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { DataAccessModule } from '@modules/data-access/data-access.module';
import { BiHubOrganizationModule } from '@modules/bi-hub-organization/bi-hub-organization.module';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { BiHubDescriptiveReportAdminController } from './bi-hub-descriptive-report-admin.controller';
import { BiHubDescriptiveReportCatalogController } from './bi-hub-descriptive-report-catalog.controller';
import { BiHubDescriptiveReportExportService } from './bi-hub-descriptive-report-export.service';
import { BiHubDescriptiveReportLabelService } from './bi-hub-descriptive-report-label.service';
import { BiHubDescriptiveReportPeopleService } from './bi-hub-descriptive-report-people.service';
import { BiHubDescriptiveReportPersonalService } from './bi-hub-descriptive-report-personal.service';
import { BiHubDescriptiveReportUserController } from './bi-hub-descriptive-report-user.controller';
import { BiHubDescriptiveReportWriteService } from './bi-hub-descriptive-report-write.service';
import { BiHubDescriptiveReportService } from './bi-hub-descriptive-report.service';

@Module({
  // Imported here so its controllers come after the ones below: `admin/bi-hub/bicc-department/pic` must win over
  // the organization module's `admin/bi-hub/bicc-department/:id`
  imports: [DataAccessModule, BiHubOrganizationModule],
  controllers: [
    BiHubDescriptiveReportUserController,
    BiHubDescriptiveReportAdminController,
    BiHubDescriptiveReportCatalogController,
  ],
  providers: [
    BiHubDescriptiveReportService,
    BiHubDescriptiveReportPeopleService,
    BiHubDescriptiveReportWriteService,
    BiHubDescriptiveReportExportService,
    BiHubDescriptiveReportPersonalService,
    BiHubDescriptiveReportLabelService,
    AdminRepository,
    UserRepository,
  ],
})
export class BiHubDescriptiveReportModule {}
