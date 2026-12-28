import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { MaToolWorkspaceModule } from '@modules/ma-tool-workspace/ma-tool-workspace.module';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { MaToolTemplateCheckService } from './ma-tool-template-check.service';
import { MaToolTemplateHistoryService } from './ma-tool-template-history.service';
import { MaToolTemplateLinkService } from './ma-tool-template-link.service';
import { MaToolTemplateLoaderService } from './ma-tool-template-loader.service';
import { MaToolTemplateNotifierService } from './ma-tool-template-notifier.service';
import { MaToolTemplateSheetService } from './ma-tool-template-sheet.service';
import { MaToolTemplateStatusService } from './ma-tool-template-status.service';
import { MaToolTemplateWriteService } from './ma-tool-template-write.service';
import { MaToolTemplateController } from './ma-tool-template.controller';
import { MaToolTemplateService } from './ma-tool-template.service';

@Module({
  imports: [MaToolWorkspaceModule],
  controllers: [MaToolTemplateController],
  providers: [
    MaToolTemplateService,
    MaToolTemplateLoaderService,
    MaToolTemplateCheckService,
    MaToolTemplateSheetService,
    MaToolTemplateLinkService,
    MaToolTemplateHistoryService,
    MaToolTemplateNotifierService,
    MaToolTemplateWriteService,
    MaToolTemplateStatusService,
    AdminRepository,
    UserRepository,
  ],
  exports: [MaToolTemplateLoaderService],
})
export class MaToolTemplateModule {}
