import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { DataAccessModule } from '@modules/data-access/data-access.module';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { BiHubDescriptiveReportAdminController } from './bi-hub-descriptive-report-admin.controller';
import { BiHubDescriptiveReportBuService } from './bi-hub-descriptive-report-bu.service';
import { BiHubDescriptiveReportCatalogController } from './bi-hub-descriptive-report-catalog.controller';
import { BiHubDescriptiveReportExportService } from './bi-hub-descriptive-report-export.service';
import { BiHubDescriptiveReportLabelService } from './bi-hub-descriptive-report-label.service';
import { BiHubDescriptiveReportPeopleService } from './bi-hub-descriptive-report-people.service';
import { BiHubDescriptiveReportPersonalService } from './bi-hub-descriptive-report-personal.service';
import { BiHubDescriptiveReportUserController } from './bi-hub-descriptive-report-user.controller';
import { BiHubDescriptiveReportWriteService } from './bi-hub-descriptive-report-write.service';
import { BiHubDescriptiveReportService } from './bi-hub-descriptive-report.service';

@Module({
  imports: [DataAccessModule],
  // The catalog controller has `:level` routes, so it must stay last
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
    BiHubDescriptiveReportBuService,
    AdminRepository,
    UserRepository,
  ],
})
export class BiHubDescriptiveReportModule {}
