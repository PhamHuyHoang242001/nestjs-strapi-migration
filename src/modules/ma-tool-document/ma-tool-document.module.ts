import { AdminRepository } from '@modules/admins/repository/admin.repository';
import { SbvRptCvtOutputS3Service } from '@modules/sbv-rpt-cvt-output/sbv-rpt-cvt-output-s3.service';
import { UserRepository } from '@modules/users/repository/users.repository';
import { Module } from '@nestjs/common';
import { MaToolDocumentAccessService } from './ma-tool-document-access.service';
import { MaToolDocumentEventService } from './ma-tool-document-event.service';
import { MaToolDocumentFileService } from './ma-tool-document-file.service';
import { MaToolDocumentPeopleService } from './ma-tool-document-people.service';
import { MaToolDocumentStatusService } from './ma-tool-document-status.service';
import { MaToolDocumentUploadService } from './ma-tool-document-upload.service';
import { MaToolDocumentController } from './ma-tool-document.controller';
import { MaToolDocumentService } from './ma-tool-document.service';

@Module({
  controllers: [MaToolDocumentController],
  providers: [
    MaToolDocumentService,
    MaToolDocumentUploadService,
    MaToolDocumentStatusService,
    MaToolDocumentFileService,
    MaToolDocumentPeopleService,
    MaToolDocumentAccessService,
    MaToolDocumentEventService,
    SbvRptCvtOutputS3Service,
    AdminRepository,
    UserRepository,
  ],
})
export class MaToolDocumentModule {}
