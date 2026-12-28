import { RequirePermission } from '@common/authorization/decorators/require-permission.decorator';
import { PermissionGuard } from '@common/authorization/guards/permission.guard';
import { BearerGuard } from '@common/guards/bearer.guard';
import { RequestWithInfo } from '@common/types/request-with-info';
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { buildDownloadFilename } from '@common/utils';
import { Response } from 'express';
import * as fs from 'fs';
import { SkillPackageQueryService } from './skill-package-query.service';
import { SkillPackageUploadService } from './skill-package-upload.service';
import { SkillFileFetchService } from './skill-file-fetch.util';
import { SkillZipPreviewService } from './skill-zip-preview.service';
import {
  CreateSkillPackageDto,
  CreateSkillVersionDto,
  ListSkillQueryDto,
  ListVersionsDto,
  PreviewZipFileQueryDto,
  RejectSkillVersionDto,
  ReviewQueryDto,
  ToggleStatusDto,
} from './dto';

// Controller mounted at 'v1/skill' so routes resolve to /api/v1/skill/* (C6).
// IMPORTANT: No DataAccessInterceptor, no OwnerScopeGuard on skill routes (M6).
//
// Upload model is PULL-based: clients upload the zip/avatar to Strapi first and send
// the resulting URLs in the JSON body (zip as a `file` object, avatar as a plain URL —
// mirroring the diagnostic report's file/icon). The backend fetches file.fileUrl to unzip/validate.
@Controller('v1/skill')
@ApiTags('skill-package')
@ApiBearerAuth()
@UseGuards(BearerGuard)
// Controller-scoped strict validation: unknown properties are rejected outright
// (forbidNonWhitelisted) so a client-supplied media id / stray field fails loudly
// rather than being silently dropped (M2). Scoped here — not global — to avoid
// changing validation semantics for other modules.
@UsePipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
export class SkillPackageController {
  constructor(
    private readonly queryService: SkillPackageQueryService,
    private readonly uploadService: SkillPackageUploadService,
    private readonly fileFetchService: SkillFileFetchService,
    private readonly zipPreviewService: SkillZipPreviewService,
  ) {}

  // GET /v1/skill/items — list packages with active version joined. Defaults to active-only;
  // status=inactive: SO sees all; everyone else sees own/supporter only.
  @ApiOperation({ summary: 'List skill packages (active by default; inactive = SO all, else own)' })
  @Get('items')
  listItems(@Query() q: ListSkillQueryDto, @Req() req: RequestWithInfo) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.queryService.list(q, userId);
  }

  // Workspace counters moved to GET /v1/asset-hub/stats, which reports skill and prompt together
  // so the dashboard makes one request instead of two.

  // GET /v1/skill/items/:id — detail with versions[] folded in (M7) + caller-scoped flags.
  // All callers are authenticated (BearerGuard); userId drives isUpdate / inactive access / scrubbing.
  @ApiOperation({ summary: 'Get skill package detail with version history' })
  @Get('items/:id')
  getItem(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.queryService.detail(id, userId);
  }

  // GET /v1/skill/items/:id/download — stream the active version's zip as an attachment.
  // Needs the download code; uploaders and approvers already work with these files, so their codes pass too
  // (inactive packages are downloadable only by owner/supporter/SO — enforced in resolveActiveZip).
  @ApiOperation({ summary: "Download the active skill version's zip archive" })
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_download', 'ai_hub_skill_package_upload', 'ai_hub_skill_package_approve')
  @Get('items/:id/download')
  async downloadZip(@Param('id', ParseIntPipe) id: number, @Req() req: RequestWithInfo, @Res() res: Response) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');

    const { fileUrl, name, versionNo } = await this.queryService.resolveActiveZip(id, userId);
    this.streamZipAttachment(res, fileUrl, buildDownloadFilename(name, versionNo, 'zip', 'skill'));
  }

  // GET /v1/skill/items/:id/files/preview — utf-8 file inside the active zip. Any signed-in user (detail page).
  @ApiOperation({ summary: "Preview a text file inside the active skill version's zip" })
  @Get('items/:id/files/preview')
  previewZipFile(
    @Param('id', ParseIntPipe) id: number,
    @Query() q: PreviewZipFileQueryDto,
    @Req() req: RequestWithInfo,
  ) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.zipPreviewService.preview(id, userId, q.file);
  }

  // GET /v1/skill/versions/:vid/download — zip of a PENDING version, for review. Approver-only;
  // non-pending / unknown ids are 404 (see resolvePendingVersionZip).
  @ApiOperation({ summary: "Download a pending skill version's zip archive (approver-only)" })
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_approve')
  @Get('versions/:vid/download')
  async downloadPendingVersionZip(@Param('vid', ParseIntPipe) vid: number, @Res() res: Response) {
    const { fileUrl, name, versionNo } = await this.queryService.resolvePendingVersionZip(vid);
    this.streamZipAttachment(res, fileUrl, buildDownloadFilename(`${name} pending`, versionNo, 'zip', 'skill'));
  }

  // GET /v1/skill/versions/:vid/files/preview — utf-8 file inside a PENDING version's zip. Auth = its download.
  @ApiOperation({ summary: "Preview a text file inside a pending skill version's zip (approver-only)" })
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_approve')
  @Get('versions/:vid/files/preview')
  previewPendingVersionZipFile(@Param('vid', ParseIntPipe) vid: number, @Query() q: PreviewZipFileQueryDto) {
    return this.zipPreviewService.previewPendingVersion(vid, q.file);
  }

  // GET /v1/skill/reviews/submitters — distinct pending-version creators for the queue filter.
  // Static path before GET reviews so it is never captured as a param. Approver-only.
  @ApiOperation({ summary: 'Distinct submitters of pending skill versions (approver-only)' })
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_approve')
  @Get('reviews/submitters')
  listReviewSubmitters() {
    return this.queryService.listReviewSubmitters();
  }

  // GET /v1/skill/reviews — pending versions queue. Approver-only (PermissionGuard).
  @ApiOperation({ summary: 'Review queue (approver-only pending versions)' })
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_approve')
  @Get('reviews')
  listReviews(@Query() q: ReviewQueryDto) {
    return this.queryService.listReviews(q);
  }

  // GET /v1/skill/versions — flat "My Version" list (all states) with code/state filters +
  // pagination. codesOnly=true returns the distinct-code options for the filter select.
  // BearerGuard only; always own-scoped in the service — every caller, approver included, sees only
  // versions they submitted or that belong to a package they created (role never widens this).
  @ApiOperation({ summary: 'List my versions (own-scope for every role, approver included)' })
  @Get('versions')
  listVersions(@Query() q: ListVersionsDto, @Req() req: RequestWithInfo) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.queryService.listVersions(q, userId);
  }

  // GET /v1/skill/versions/:vid — full caller-authorized version detail. Service permits the
  // submitter, package creator, or an approver and builds predecessor comparison for pending rows.
  @ApiOperation({ summary: 'Get skill version detail' })
  @Get('versions/:vid')
  getVersion(@Param('vid', ParseIntPipe) vid: number, @Req() req: RequestWithInfo) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.queryService.versionDetail(vid, userId);
  }

  // GET /v1/skill/versions/:vid/diff — capability: upload OR approve. Service then restricts
  // upload-only callers to submitter / package creator; approvers see any version.
  @ApiOperation({ summary: 'Get skill.md diff (upload or approve; row-ownership in service)' })
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_upload', 'ai_hub_skill_package_approve')
  @Get('versions/:vid/diff')
  getDiff(@Param('vid', ParseIntPipe) vid: number, @Req() req: RequestWithInfo) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.queryService.getDiff(vid, userId);
  }

  // GET /v1/skill/my-permissions — caller's skill permission flags.
  @ApiOperation({ summary: 'Get caller skill permission flags' })
  @Get('my-permissions')
  myPermissions(@Req() req: RequestWithInfo) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.uploadService.getMyPermissions(userId);
  }

  // POST /v1/skill/items — create new package from Strapi URLs; requires ai_hub_skill_package_upload.
  @ApiOperation({ summary: 'Create new skill package (from Strapi zip/avatar URLs)' })
  @Post('items')
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_upload')
  async createItem(@Body() dto: CreateSkillPackageDto, @Req() req: RequestWithInfo) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.uploadService.createNew(dto, userId);
  }

  // PUT /v1/skill/items/:id/versions — submit a new version from Strapi URLs (full-body replace);
  // requires ai_hub_skill_package_upload. Creates a pending version; the current active version keeps serving
  // until this one is approved (see uploadService.createVersion / approve).
  @ApiOperation({ summary: 'Submit new version of an existing skill package (from Strapi URLs)' })
  @Put('items/:id/versions')
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_upload')
  async createVersion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateSkillVersionDto,
    @Req() req: RequestWithInfo,
  ) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.uploadService.createVersion(id, dto, userId);
  }

  // PUT /v1/skill/versions/:vid — submitter resubmits latest rejected, or approver patches pending
  // (zip `file` is locked for the approver path via SKILL_APPROVER_PENDING_LOCKED_FIELDS).
  @ApiOperation({
    summary: 'Edit a skill version (submitter: latest rejected; approver: pending, zip locked)',
  })
  @Put('versions/:vid')
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_upload', 'ai_hub_skill_package_approve')
  async editVersion(
    @Param('vid', ParseIntPipe) vid: number,
    @Body() dto: CreateSkillVersionDto,
    @Req() req: RequestWithInfo,
  ) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.uploadService.editVersion(vid, dto, userId);
  }

  // POST /v1/skill/versions/:vid/approve — requires ai_hub_skill_package_approve.
  @ApiOperation({ summary: 'Approve a pending skill version (promotes to active)' })
  @Post('versions/:vid/approve')
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_approve')
  async approveVersion(@Param('vid', ParseIntPipe) vid: number, @Req() req: RequestWithInfo) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.uploadService.approve(vid, userId);
  }

  // POST /v1/skill/versions/:vid/reject — requires ai_hub_skill_package_approve; reason required in body.
  @ApiOperation({ summary: 'Reject a pending skill version (reason required)' })
  @Post('versions/:vid/reject')
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_approve')
  async rejectVersion(
    @Param('vid', ParseIntPipe) vid: number,
    @Body() dto: RejectSkillVersionDto,
    @Req() req: RequestWithInfo,
  ) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.uploadService.reject(vid, dto, userId);
  }

  // PATCH /v1/skill/items/:id/status — toggle active/inactive; requires ai_hub_skill_package_approve.
  @ApiOperation({ summary: 'Toggle skill package active/inactive status' })
  @Patch('items/:id/status')
  @UseGuards(PermissionGuard)
  @RequirePermission('ai_hub_skill_package_upload', 'ai_hub_skill_package_approve')
  async toggleStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: ToggleStatusDto, @Req() req: RequestWithInfo) {
    const userId = req.info?.user?.id as number;
    if (!userId) throw new ForbiddenException('User not authenticated');
    return this.uploadService.toggleStatus(id, dto, userId);
  }

  // Stream a stored skill zip as an attachment (shared by the active and pending-version downloads).
  private streamZipAttachment(res: Response, fileUrl: string, filename: string): void {
    // resolveZipPath applies the same path-traversal guard as the upload fetch; never resolve
    // the stored file_url against the filesystem without it.
    const filePath = this.fileFetchService.resolveZipPath(fileUrl);
    // Must be a regular file (not a directory / special file) that exists — the DB row can
    // outlive the on-disk file since Strapi shares and sweeps this upload volume.
    let stat: fs.Stats;
    try {
      stat = fs.statSync(filePath);
    } catch {
      throw new NotFoundException('File not found');
    }
    if (!stat.isFile()) throw new NotFoundException('File not found');

    // Filename is already a safe slug ([a-z0-9-] + -v<n> + ext) — quote it directly; do NOT
    // percent-encode inside the quotes (browsers would save the literal %xx sequences).
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

    // Stream from disk (not the 20MB in-memory buffer) — mirrors transform-file.controller.
    // Handle a mid-stream read error (TOCTOU deletion / permission race): once headers are sent
    // an unhandled stream 'error' would hang the socket, so destroy the response explicitly.
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (res.headersSent) res.destroy();
      else res.status(404).end();
    });
    stream.pipe(res);
  }
}
