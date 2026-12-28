import { RequireDataAccess } from '@common/authorization/decorators/require-data-access.decorator';
import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { DataAccessInterceptor } from '@common/authorization/interceptors/data-access.interceptor';
import { BearerGuard } from '@common/guards';
import { IsMaintenanceGuard } from '@common/guards/is-maintenance.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import { PageQueryDto } from '@modules/bi-hub-descriptive-report/dto';
import { UserType } from '@modules/databases/user.entity';
import {
  applyDecorators,
  Body,
  Controller,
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
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import {
  CreateDocumentDto,
  DocumentFilterDto,
  SearchDocumentDto,
  UpdateDocumentDto,
  UpdateDocumentStatusDto,
  UploadStatusQueryDto,
} from './dto';
import { DocumentViewer } from './ma-tool-document-access.service';
import { MaToolDocumentFileService } from './ma-tool-document-file.service';
import { MaToolDocumentStatusService } from './ma-tool-document-status.service';
import { MaToolDocumentUploadService } from './ma-tool-document-upload.service';
import { DOCUMENT_VERB, WORKSPACE_TABLE } from './ma-tool-document.constants';
import { MaToolDocumentService } from './ma-tool-document.service';

const { VIEW, UPLOAD, APPROVE } = DOCUMENT_VERB;

// Verb + the workspaces where the caller holds that verb (read them with `scopeOf`)
const DocumentScoped = (verb: string) =>
  applyDecorators(RequirePermission(verb), RequireDataAccess(WORKSPACE_TABLE, verb));

const viewerOf = (req: RequestWithInfo): DocumentViewer => ({
  userId: Number(req.info?.user?.id),
  email: req.info?.user?.email as string,
  username: req.info?.user?.username as string,
  isSuperAdmin: req.info?.user?.type === UserType.SUPER_ADMIN,
});

// null means "every workspace", so a missing scope must fail closed for everyone but a super admin
const scopeOf = (req: RequestWithInfo) =>
  viewerOf(req).isSuperAdmin ? null : (req.info?.dataScope ?? { explicit: [], ownedRoots: null });

@Controller('ma-tool/document')
@ApiTags('ma-tool-document')
@ApiBearerAuth()
@UseGuards(BearerGuard, IsMaintenanceGuard, PermissionGuard)
@UseInterceptors(DataAccessInterceptor)
export class MaToolDocumentController {
  constructor(
    private readonly service: MaToolDocumentService,
    private readonly uploads: MaToolDocumentUploadService,
    private readonly statuses: MaToolDocumentStatusService,
    private readonly files: MaToolDocumentFileService,
  ) {}

  @Get('download/:id')
  @DocumentScoped(VIEW)
  download(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo, @Res() res: Response) {
    return this.files.downloadOriginal(id, scopeOf(req), res);
  }

  @Get('download-convert/:id')
  @DocumentScoped(VIEW)
  downloadConverted(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo, @Res() res: Response) {
    return this.files.downloadConverted(id, scopeOf(req), res);
  }

  // No document exists yet, so the service checks the caller against the workspace of the template
  @Post()
  @HttpCode(200)
  @RequirePermission(UPLOAD)
  create(@Body() body: CreateDocumentDto, @Req() req: RequestWithInfo) {
    return this.uploads.create(body, viewerOf(req));
  }

  @Get()
  @DocumentScoped(VIEW)
  findAll(@Query() query: SearchDocumentDto, @Req() req: RequestWithInfo) {
    return this.service.findAll(query, scopeOf(req));
  }

  // Fixed paths stay above `:id`, or Nest would read them as an id
  @Get('users-created')
  @DocumentScoped(VIEW)
  findCreators(@Query() query: PageQueryDto, @Req() req: RequestWithInfo) {
    return this.service.findUsers('uploaded_by_id', query, scopeOf(req));
  }

  @Get('users-updated')
  @DocumentScoped(VIEW)
  findUpdaters(@Query() query: PageQueryDto, @Req() req: RequestWithInfo) {
    return this.service.findUsers('document_updated_by_id', query, scopeOf(req));
  }

  @Get('users-approval')
  @DocumentScoped(VIEW)
  findApprovers(@Query() query: PageQueryDto, @Req() req: RequestWithInfo) {
    return this.service.findUsers('approved_by_id', query, scopeOf(req));
  }

  @Get('users-reject')
  @DocumentScoped(VIEW)
  findRejecters(@Query() query: PageQueryDto, @Req() req: RequestWithInfo) {
    return this.service.findUsers('rejected_by_id', query, scopeOf(req));
  }

  @Get('stats')
  @DocumentScoped(VIEW)
  getStats(@Query() query: DocumentFilterDto, @Req() req: RequestWithInfo) {
    return this.service.getStats(query, scopeOf(req));
  }

  @Get('upload-status')
  @DocumentScoped(VIEW)
  getUploadStatus(@Query() query: UploadStatusQueryDto, @Req() req: RequestWithInfo) {
    return this.service.getUploadStatus(query.ids, scopeOf(req));
  }

  @Get(':id')
  @DocumentScoped(VIEW)
  findOne(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    return this.service.findOne(id, scopeOf(req), viewerOf(req));
  }

  // Submit needs the upload verb, approve and reject the approve verb: the service picks by the status sent
  @Patch('update-status')
  @RequirePermission(UPLOAD, APPROVE)
  updateStatus(@Body() body: UpdateDocumentStatusDto, @Req() req: RequestWithInfo) {
    return this.statuses.updateStatus(body, viewerOf(req));
  }

  @Patch(':id')
  @DocumentScoped(UPLOAD)
  update(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateDocumentDto, @Req() req: RequestWithInfo) {
    return this.service.update(id, body, scopeOf(req), viewerOf(req).userId);
  }
}
