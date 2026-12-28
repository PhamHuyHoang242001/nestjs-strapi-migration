import { PORTAL_VIEW_PERMISSION } from '@common/authorization/constants/authorization.constant';
import { PermissionCacheService } from '@common/authorization/services/permission-cache.service';
import type {
  TransformFileModel,
  TransformFileRequest,
  TransformFileResolver,
  TransformFileResult,
} from '@common/transform-file';
import { UserType } from '@modules/databases/user.entity';
import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import * as mime from 'mime-types';
import { DataSource } from 'typeorm';
import { PortalContentFileModel } from './portal-content-file-link.helper';

const LIVE = 'is_deleted IS NOT TRUE AND deleted_at IS NULL';

const FILE_QUERIES: Record<PortalContentFileModel, string> = {
  [PortalContentFileModel.AI_APP]: `SELECT pdf_url FROM ai_apps WHERE id = $1 AND ${LIVE}`,
  [PortalContentFileModel.AI_USECASE]: `SELECT pdf_url FROM ai_usecases WHERE id = $1 AND ${LIVE}`,
  [PortalContentFileModel.WINNOVATE_IDEA]: `SELECT pdf_url FROM winnovate_ideas WHERE id = $1 AND is_published IS TRUE AND ${LIVE}`,
};

// Opens the PDF of an AI app, a use case or an idea. Every portal user may read this content.
@Injectable()
export class PortalContentTransformFileResolver implements TransformFileResolver {
  constructor(
    private readonly dataSource: DataSource,
    private readonly permissionCache: PermissionCacheService,
  ) {}

  supports(model: TransformFileModel): boolean {
    return Object.prototype.hasOwnProperty.call(FILE_QUERIES, model);
  }

  // The transform-file route has no BearerGuard, so the portal permission is checked here
  async authorize(request: TransformFileRequest): Promise<void> {
    const user = request.info?.user;
    const userId = Number(user?.id);
    if (!userId) throw new ForbiddenException('User not authenticated');
    if (user.type === UserType.SUPER_ADMIN) return;
    if (!(await this.permissionCache.hasPermission(userId, PORTAL_VIEW_PERMISSION))) {
      throw new ForbiddenException('No permission');
    }
  }

  async transform(request: TransformFileRequest): Promise<TransformFileResult> {
    const rows = await this.dataSource.query(FILE_QUERIES[request.model as PortalContentFileModel], [request.id]);
    const url = (rows[0]?.pdf_url as string | undefined)?.trim();
    if (!url) throw new NotFoundException('File not found');
    return { url, type: mime.lookup(url) || null };
  }
}
