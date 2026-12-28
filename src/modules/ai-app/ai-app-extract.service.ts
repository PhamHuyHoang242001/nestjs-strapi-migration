import { PermissionCacheService } from '@common/authorization/services/permission-cache.service';
import { RequestInfo } from '@common/types/request-with-info';
import { AiAppHistory } from '@modules/databases/ai-app-history.entity';
import { AiApp } from '@modules/databases/ai-app.entity';
import { UserType } from '@modules/databases/user.entity';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AiServiceClient, AiServiceResult } from './ai-service.client';
import { AiServiceConfig } from './ai-service.config';
import { CustomProfileDto, ExtractFileDto } from './dto/ai-app.dto';
import { isOwnUploadUrl, saveBase64Image } from './extracted-image.helper';

export const ODE_UPLOAD_PERMISSION = 'ai_app_ode_upload';
// The front end recognises the ODE app by this name
const ODE_APP = 'ODE';

@Injectable()
export class AiAppExtractService {
  private readonly logger = new Logger(AiAppExtractService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly client: AiServiceClient,
    private readonly config: AiServiceConfig,
    private readonly permissionCache: PermissionCacheService,
  ) {}

  async invokeProfile(id: number, dto: CustomProfileDto, info: RequestInfo) {
    await this.assertCanRun(id, info);
    const body = { dataframe_records: dto.dataframe_records };
    const result = await this.client.invokeProfile(id, body);
    await this.saveHistory(id, body, info, result);
    return { data: result.data };
  }

  /** IDE app: every table comes with a list of base64 pictures, replaced by saved files. */
  async extractTables(id: number, dto: ExtractFileDto, info: RequestInfo) {
    const { body, result } = await this.run(id, dto, info);
    const pictures = result.data?.tables_image ?? {};
    for (const key of Object.keys(pictures)) {
      if (!Array.isArray(pictures[key])) continue;
      pictures[key] = await Promise.all(pictures[key].map((picture: unknown) => saveBase64Image(picture)));
    }
    await this.saveHistory(id, body, info, result);
    return { data: result.data };
  }

  async extractOde(id: number, dto: ExtractFileDto, info: RequestInfo) {
    const { body, result } = await this.run(id, dto, info);
    if (Array.isArray(result.data?.info_extracted)) {
      for (const item of result.data.info_extracted) item.image = await saveBase64Image(item.image);
    }
    await this.saveHistory(id, body, info, result);
    return { data: result.data };
  }

  async extractCavet(id: number, dto: ExtractFileDto, info: RequestInfo) {
    const { body, result } = await this.run(id, dto, info, { role: 'EDA_PORTAL' });
    await this.saveHistory(id, body, info, result);
    return { data: result.data };
  }

  private async run(id: number, dto: ExtractFileDto, info: RequestInfo, extra: object = {}) {
    // The AI service downloads this address, so only our own uploads are allowed
    if (!isOwnUploadUrl(dto.url, this.config.read().backendUrl)) {
      throw new BadRequestException('url must be a file uploaded to this portal');
    }
    await this.assertCanRun(id, info);
    const body = { url: dto.url, ...(dto.filename === undefined ? {} : { filename: dto.filename }) };
    return { body, result: await this.client.extract(id, { ...body, ...extra }) };
  }

  // All extract routes reach the same AI service of the app, so without this check the ODE app
  // could be run through the routes that need no permission.
  private async assertCanRun(id: number, info: RequestInfo): Promise<void> {
    const app = await this.dataSource
      .createQueryBuilder(AiApp, 'app')
      .select(['app.id', 'app.name', 'app.ref_key'])
      .where('app.id = :id AND app.is_deleted IS NOT TRUE', { id })
      .getOne();
    if (!app) throw new NotFoundException('AI app not found');

    const isOde = [app.name, app.ref_key].some((value) => value?.trim().toUpperCase() === ODE_APP);
    if (!isOde || info?.user?.type === UserType.SUPER_ADMIN) return;
    if (!(await this.permissionCache.hasPermission(Number(info?.user?.id), ODE_UPLOAD_PERMISSION))) {
      throw new ForbiddenException(`Missing required permission: ${ODE_UPLOAD_PERMISSION}`);
    }
  }

  // The caller already has a result at this point, so a failed history write must not lose it
  private async saveHistory(id: number, body: object, info: RequestInfo, result: AiServiceResult): Promise<void> {
    try {
      await this.dataSource.transaction(async (manager) => {
        await manager.insert(AiAppHistory, {
          ai_app_id: id,
          user_id: Number(info.user.id),
          result: result.data,
          body,
          endpoint: result.endpoint,
        } as any);
        await manager.query(
          'UPDATE ai_apps SET total_quantity_used = COALESCE(total_quantity_used, 0) + 1 WHERE id = $1',
          [id],
        );
      });
    } catch (err) {
      this.logger.error(`AI app ${id}: history was not saved (${(err as { code?: string })?.code ?? 'unknown'})`);
    }
  }
}
