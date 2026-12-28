import { ReportViewer } from '@modules/bi-hub-descriptive-report/bi-hub-descriptive-report.service';
import { parseIds } from '@modules/bi-hub-descriptive-report/descriptive-query.helper';
import { CreatorAccessGrantService } from '@modules/data-access/services/creator-access-grant.service';
import { BiccDepartmentStatusEnum, BiHubBiccDepartment } from '@modules/databases/bi-hub-bicc-department.entity';
import { CustomUploadService } from '@modules/upload/custom-upload.service';
import { BadRequestException, Injectable } from '@nestjs/common';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { DataSource, EntityManager } from 'typeorm';
import { BiccDepartmentConfigReadService } from './bicc-department-config-read.service';
import { CreateBiccDepartmentConfigDto, UpdateBiccDepartmentConfigDto } from './dto';
import { BICC_TABLE } from './organization.constants';

export type UploadedImage = { buffer: Buffer; originalname: string; mimetype: string; size: number };

const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png'];
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png'];
// Records that must keep their department
const USED_BY = ['bi_hub_reports', 'bi_hub_diagnostic_reports', 'bi_payment_projects'];

@Injectable()
export class BiccDepartmentConfigWriteService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly read: BiccDepartmentConfigReadService,
    private readonly creatorAccessGrant: CreatorAccessGrantService,
    private readonly uploads: CustomUploadService,
  ) {}

  async create(dto: CreateBiccDepartmentConfigDto, image: UploadedImage, viewer: ReportViewer) {
    this.assertImage(image);
    const s3Ids = await this.resolveBuckets(dto.s3Ids);
    await this.assertFree('name', dto.name);
    await this.assertFree('code', dto.code);
    const url = await this.storeImage(image, viewer.userId);

    const { id, granted } = await this.dataSource.transaction(async (manager) => {
      const dept = await manager.save(BiHubBiccDepartment, {
        name: dto.name,
        code: dto.code,
        image: url,
        status: BiccDepartmentStatusEnum.ACTIVE,
        created_by_user_id: viewer.userId,
        updated_by_user_id: viewer.userId,
      });
      await this.replaceBuckets(manager, dept.id, s3Ids);
      const access = { tableName: BICC_TABLE, dataId: dept.id, userId: viewer.userId };
      return { id: dept.id, granted: await this.creatorAccessGrant.grantCreatorAccess(manager, access) };
    });
    // After the commit, or another request could cache the old access again
    if (granted) await this.creatorAccessGrant.invalidateUserCache(viewer.userId);
    return this.read.findOne(id);
  }

  async update(
    id: number,
    dto: UpdateBiccDepartmentConfigDto,
    image: UploadedImage | undefined,
    viewer: ReportViewer,
  ) {
    if (image) this.assertImage(image);
    await this.read.getDepartment(id);
    const s3Ids = dto.s3Ids === undefined ? null : await this.resolveBuckets(dto.s3Ids);
    if (dto.name) await this.assertFree('name', dto.name, id);
    if (dto.code) await this.assertFree('code', dto.code, id);
    const url = image ? await this.storeImage(image, viewer.userId) : undefined;

    await this.dataSource.transaction(async (manager) => {
      await manager.update(BiHubBiccDepartment, id, {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.code ? { code: dto.code } : {}),
        ...(url ? { image: url } : {}),
        updated_by_user_id: viewer.userId,
      });
      if (s3Ids) await this.replaceBuckets(manager, id, s3Ids);
    });
    return this.read.findOne(id);
  }

  // A department stays when a report or payment project still uses it, or when someone else created it.
  // Those are counted as errors; unknown ids are ignored.
  async deleteMany(value: string, viewer: ReportViewer) {
    const ids = parseIds(value);
    if (!ids.length) throw new BadRequestException('Invalid IDs');
    return this.dataSource.transaction(async (manager) => {
      const [{ count }] = await manager.query(
        `SELECT COUNT(*)::int AS count FROM bi_hub_bicc_departments
         WHERE id = ANY($1) AND deleted_at IS NULL AND is_deleted IS NOT TRUE`,
        [ids],
      );
      const unused = USED_BY.map(
        (table) => `AND NOT EXISTS (SELECT 1 FROM ${table} r
          WHERE r.bicc_department_id = d.id AND r.deleted_at IS NULL AND r.is_deleted IS NOT TRUE)`,
      ).join(' ');
      const [deleted] = await manager.query(
        `UPDATE bi_hub_bicc_departments d
         SET is_deleted = true, deleted_at = CURRENT_TIMESTAMP, updated_by_user_id = $2::int
         WHERE d.id = ANY($1) AND d.deleted_at IS NULL AND d.is_deleted IS NOT TRUE
           AND ($3::boolean OR d.created_by_user_id = $2::int) ${unused}
         RETURNING d.id`,
        [ids, viewer.userId, viewer.isSuperAdmin],
      );
      // A deleted department must not keep its S3 buckets in use
      await manager.query('DELETE FROM bicc_departments_s3s WHERE bicc_department_id = ANY($1)', [
        deleted.map((row: { id: number }) => row.id),
      ]);
      return { data: { error: count - deleted.length, success: deleted.length } };
    });
  }

  // Names and codes are unique among living departments, ignoring case
  private async assertFree(field: 'name' | 'code', value: string, exceptId = 0): Promise<void> {
    const taken = await this.dataSource
      .createQueryBuilder(BiHubBiccDepartment, 'dept')
      .where(`LOWER(dept.${field}) = LOWER(:value) AND dept.id <> :exceptId`, { value, exceptId })
      .andWhere('dept.is_deleted IS NOT TRUE')
      .getExists();
    if (taken) throw new BadRequestException(`Department ${field} already exists`);
  }

  private async resolveBuckets(value?: string): Promise<number[]> {
    const ids = parseIds(value);
    if (!ids.length) return [];
    const rows = await this.dataSource.query(
      'SELECT id FROM ma_tool_s3 WHERE id = ANY($1) AND deleted_at IS NULL AND is_deleted IS NOT TRUE',
      [ids],
    );
    if (rows.length !== ids.length) throw new BadRequestException('S3 bucket not found');
    return ids;
  }

  private async replaceBuckets(manager: EntityManager, departmentId: number, s3Ids: number[]): Promise<void> {
    await manager.query('DELETE FROM bicc_departments_s3s WHERE bicc_department_id = $1', [departmentId]);
    await manager.query(
      'INSERT INTO bicc_departments_s3s (bicc_department_id, s3_id) SELECT $1::int, unnest($2::int[])',
      [departmentId, s3Ids],
    );
  }

  // The extension is checked too: the file is served from a public folder under the extension it came with
  private assertImage(image?: UploadedImage): void {
    const extension = path.extname(image?.originalname ?? '').toLowerCase();
    if (!image || !IMAGE_MIME_TYPES.includes(image.mimetype) || !IMAGE_EXTENSIONS.includes(extension)) {
      throw new BadRequestException('Image must be a JPG or PNG file');
    }
  }

  private async storeImage(image: UploadedImage, userId: number): Promise<string> {
    // The upload service moves a file from disk into the public folder
    const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'bicc-image-'));
    try {
      const file = { ...image, path: path.join(folder, 'image') };
      await fs.writeFile(file.path, image.buffer);
      const [media] = await this.uploads.moveAndCreateMedia([file], { user: { id: userId } });
      return media.url;
    } finally {
      await fs.rm(folder, { recursive: true, force: true });
    }
  }
}
