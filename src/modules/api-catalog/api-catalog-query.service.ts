import { ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';
import { ApiPackage, ApiPackageStatus } from '@modules/databases/api-catalog-package.entity';
import { ApiVersion, ApiVersionState } from '@modules/databases/api-catalog-version.entity';
import { ListApiQueryDto } from './dto/list-api-query.dto';
import { ListVersionsDto } from './dto/list-versions.dto';
import { ReviewQueryDto } from './dto/review-query.dto';
import { PermissionQueryService } from '@common/authorization/services/permission-query.service';
import { CategoryService } from '@modules/category/category.service';
import { CategoryType } from '@modules/databases/category.entity';
import {
  AssetHubItemMetaReadService,
  PublisherRef,
  ResponsibleUserRef,
  CoworkerRef,
} from '@modules/asset-hub-catalog/asset-hub-item-meta-read.service';
import { stripGuide } from '@modules/asset-hub-catalog/asset-hub-response.helper';
import { applyAssetHubCatalogFilters } from '@modules/asset-hub-catalog/asset-hub-list-filters';
import { stringifyApiSpec } from './api-spec.util';
import { OwnerScopeResolverService } from '@common/authorization/services/owner-scope-resolver.service';
import { AI_HUB_MICRO_CACHE_TTL_MS, MicroCacheService, stableCacheKey } from '@common/micro-cache';
import {
  canAccessAiHubVersion,
  canBumpPackage,
  canSeeInactivePackage,
  inactiveListMode,
  isAiHubWorkspaceSO,
  ownVersionScopeSql,
} from '@modules/asset-hub-catalog/ai-hub-package-access.helper';

function stripCatalogListVersion<T extends { usage_guide_html?: string; mock_req?: unknown; mock_res?: unknown }>(
  version: T,
): Omit<T, 'usage_guide_html' | 'zip_tree' | 'mock_req' | 'mock_res'> {
  const row = { ...(stripGuide(version) as T & { mock_req?: unknown; mock_res?: unknown }) };
  delete row.mock_req;
  delete row.mock_res;
  return row as Omit<T, 'usage_guide_html' | 'zip_tree' | 'mock_req' | 'mock_res'>;
}

@Injectable()
export class ApiCatalogQueryService {
  constructor(
    @InjectRepository(ApiPackage)
    private readonly packageRepo: Repository<ApiPackage>,
    @InjectRepository(ApiVersion)
    private readonly versionRepo: Repository<ApiVersion>,
    private readonly permissionQuery: PermissionQueryService,
    private readonly metaRead: AssetHubItemMetaReadService,
    @Optional() private readonly categoryService?: CategoryService,
    @Optional() private readonly ownerScope?: OwnerScopeResolverService,
    @Optional() private readonly microCache?: MicroCacheService,
  ) {}

  private async isApiSo(userId: number): Promise<boolean> {
    if (!this.ownerScope) return false;
    return isAiHubWorkspaceSO(await this.ownerScope.getUserOwnerScope(userId), 'api_catalog_packages');
  }

  // Attach publisher / people in charge / tags to a set of packages, using one batched query per
  // dimension for the whole page (no N+1). Returns lookup maps the callers fold into their payloads.
  private async loadPackageMeta(
    packages: Array<{ id: number; publisher_id?: number | null }>,
    versionIds: Array<number | null | undefined>,
  ): Promise<{
    publishers: Map<number, PublisherRef>;
    responsibles: Map<number, ResponsibleUserRef[]>;
    coworkers: Map<number, CoworkerRef[]>;
    supporters: Map<number, ResponsibleUserRef[]>;
  }> {
    const [publishers, responsibles, coworkers, supporters] = await Promise.all([
      this.metaRead.getPublishersByIds(packages.map((p) => p.publisher_id)),
      this.metaRead.getResponsiblesByPackageIds(
        'api-catalog',
        packages.map((p) => p.id),
      ),
      this.metaRead.getCoworkersByVersionIds('api-catalog', versionIds),
      this.metaRead.getSupportersByPackageIds(
        'api-catalog',
        packages.map((p) => p.id),
      ),
    ]);
    return { publishers, responsibles, coworkers, supporters };
  }

  private async resolveCategories(ids: Array<number | null | undefined>) {
    return this.categoryService?.resolve(ids.filter((id): id is number => typeof id === 'number')) ?? new Map();
  }

  private decorateCategory<T extends { category_id?: number | null }>(
    version: T,
    categories: Map<number, { id: number; name: string; type: CategoryType; is_active?: boolean }>,
  ) {
    const category = version.category_id == null ? undefined : categories.get(version.category_id);
    return {
      ...version,
      category: category?.name ?? null,
      category_detail: category
        ? { id: category.id, name: category.name, type: category.type, is_active: category.is_active }
        : null,
    };
  }

  // Display filters for the review queue. Caller is already an approver (controller PermissionGuard).
  private applyReviewFilters<T extends ObjectLiteral>(
    qb: SelectQueryBuilder<T>,
    query: ReviewQueryDto,
    alias: string,
  ): void {
    if (query.submitted_by) {
      qb.andWhere(`${alias}.submitted_by = :submitted_by`, { submitted_by: query.submitted_by });
    }
    if (query.category_id) {
      qb.andWhere(`${alias}.category_id = :category_id`, { category_id: query.category_id });
    }
  }

  // newest/oldest use created_at with id as a stable tie-break; name is A→Z then id ASC.
  private applyReviewSort<T extends ObjectLiteral>(
    qb: SelectQueryBuilder<T>,
    query: ReviewQueryDto,
    alias: string,
  ): void {
    if (query.sort === 'name') {
      qb.orderBy(`${alias}.name`, 'ASC').addOrderBy(`${alias}.id`, 'ASC');
      return;
    }
    const dir = query.sort === 'oldest' ? 'ASC' : 'DESC';
    qb.orderBy(`${alias}.created_at`, dir).addOrderBy(`${alias}.id`, dir);
  }

  // Resolve a set of user ids → email for person-display fields (e.g. "Người đăng"). One batched
  // query, deduped, null-safe. Returns a Map(id → email); ids with no user row are simply absent.
  private async resolveEmails(ids: Array<number | null | undefined>): Promise<Map<number, string>> {
    const unique = Array.from(new Set(ids.filter((x): x is number => typeof x === 'number')));
    if (!unique.length) return new Map();
    const rows = (await this.versionRepo.manager.query('SELECT id, email FROM users WHERE id = ANY($1)', [
      unique,
    ])) as Array<{ id: number; email: string }>;
    return new Map(rows.map((r) => [Number(r.id), r.email]));
  }

  // Edit affordance: a draft (always), or rejected + newest live id; both need upload. Submitter/creator
  // access is already enforced by the calling endpoint (list own-scope, detail/diff access union).
  private async resolveIsUpdate(
    packageId: number,
    version: { id: number; state: string },
    canUpload: boolean,
  ): Promise<boolean> {
    if (!canUpload) return false;
    if ((version.state as ApiVersionState) === ApiVersionState.DRAFT) return true;
    if (version.state !== ApiVersionState.REJECTED) {
      return false;
    }
    const newestRows = (await this.versionRepo.manager.query(
      `SELECT id FROM api_catalog_versions
       WHERE api_catalog_package_id = $1 AND is_deleted = false AND deleted_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [packageId],
    )) as Array<{ id: number }>;
    return Number(newestRows[0]?.id) === version.id;
  }

  // Workspace counters used to live here as stats(); they now come from GET /v1/asset-hub/stats,
  // which reports skill and prompt in one array so the dashboard makes a single request.

  // List active packages, joining the active version's fields.
  // Sort: id DESC (deterministic — prevents page drift). Limit capped at 100 via DTO.
  // Filters are always parameter-bound (never string-interpolated into SQL).
  // The active catalog is identical for every caller, so it is served through the shared 10s
  // micro-cache (one DB round per burst). The inactive list depends on the caller and is never cached.
  async list(query: ListApiQueryDto, userId: number) {
    if (!this.microCache || query.status === ApiPackageStatus.INACTIVE) return this.listFromDb(query, userId);
    // Normalized so equivalent requests share an entry: omitted status = active, padded search = trimmed.
    const key = stableCacheKey('api-catalog:list', {
      ...query,
      status: undefined,
      search: query.search?.trim() || undefined,
      page: query.page ?? 1,
      limit: Math.min(query.limit ?? 20, 100),
    });
    return this.microCache.getOrLoad(
      key,
      AI_HUB_MICRO_CACHE_TTL_MS,
      () => this.listFromDb(query, userId),
      'GET /v1/ai-hub/api-catalog/items',
    );
  }

  private async listFromDb(query: ListApiQueryDto, userId: number) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100); // double-cap even if DTO max bypassed

    // Status gate: omitted/active → active. Inactive: SO sees all; everyone else own/supporter only.
    const isSo = await this.isApiSo(userId);
    const listMode = inactiveListMode(query.status === ApiPackageStatus.INACTIVE, isSo);
    const statusFilter = listMode === 'active' ? ApiPackageStatus.ACTIVE : ApiPackageStatus.INACTIVE;

    const qb = this.packageRepo
      .createQueryBuilder('pkg')
      .innerJoinAndMapOne(
        'pkg.active_version',
        ApiVersion,
        'av',
        'av.id = pkg.active_version_id AND av.deleted_at IS NULL AND av.is_deleted = false',
      )
      .where('pkg.deleted_at IS NULL')
      .andWhere('COALESCE(pkg.is_deleted, false) = false')
      .andWhere('pkg.status = :status', { status: statusFilter })
      .andWhere('pkg.active_version_id IS NOT NULL');

    const supportedIds =
      listMode === 'own-inactive' ? await this.metaRead.listSupportedPackageIds('api-catalog', userId) : [];
    if (listMode === 'own-inactive') {
      qb.andWhere('(pkg.created_by = :viewerId OR pkg.id = ANY(:supportedIds))', {
        viewerId: userId,
        supportedIds: supportedIds.length ? supportedIds : [0],
      });
    }

    // Keyword + catalog filters (search includes tag name; category; publisher) — applied through
    // one helper so the data query and the count query below carry byte-identical predicates.
    applyAssetHubCatalogFilters(qb, 'api-catalog', query);
    if (query.http_method) {
      qb.andWhere('av.http_method = :http_method', { http_method: query.http_method });
    }

    // Deterministic sort prevents page drift on concurrent inserts (id DESC is stable).
    qb.orderBy('pkg.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    // Separate COUNT query for accurate total.
    const countQb = this.packageRepo
      .createQueryBuilder('pkg')
      // Match the data query's soft-delete filter exactly (both markers) so total never overcounts.
      .innerJoin(ApiVersion, 'av', 'av.id = pkg.active_version_id AND av.deleted_at IS NULL AND av.is_deleted = false')
      .where('pkg.deleted_at IS NULL')
      .andWhere('COALESCE(pkg.is_deleted, false) = false')
      .andWhere('pkg.status = :status', { status: statusFilter })
      .andWhere('pkg.active_version_id IS NOT NULL')
      .select('COUNT(pkg.id)', 'count');

    if (listMode === 'own-inactive') {
      countQb.andWhere('(pkg.created_by = :viewerId OR pkg.id = ANY(:supportedIds))', {
        viewerId: userId,
        supportedIds: supportedIds.length ? supportedIds : [0],
      });
    }

    applyAssetHubCatalogFilters(countQb, 'api-catalog', query);
    if (query.http_method) {
      countQb.andWhere('av.http_method = :http_method', { http_method: query.http_method });
    }

    const [data, countRow] = await Promise.all([qb.getMany(), countQb.getRawOne<{ count: string }>()]);

    const categories = await this.resolveCategories(data.map((pkg) => pkg.active_version?.category_id));
    const meta = await this.loadPackageMeta(
      data,
      data.map((pkg) => pkg.active_version_id),
    );

    // The usage guide is stripped here: it can run to 200k characters, so it never rides a list.
    const shaped = data.map((pkg) => ({
      ...pkg,
      publisher: meta.publishers.get(pkg.publisher_id) ?? null,
      responsible_users: meta.responsibles.get(pkg.id) ?? [],
      supporters: meta.supporters.get(pkg.id) ?? [],
      owning_unit_name: pkg.owning_unit_name ?? null,
      active_version: pkg.active_version
        ? {
            ...this.decorateCategory(stripCatalogListVersion(pkg.active_version), categories),
            coworkers: meta.coworkers.get(pkg.active_version.id) ?? [],
          }
        : pkg.active_version,
    }));
    // The prompt artifact is an inline column on the active_version — returned as-is (no fold).
    return {
      data: shaped,
      meta: { total: Number(countRow?.count ?? 0), page, limit },
    };
  }

  // Detail: active version + all versions history (no separate versions endpoint).
  // Versions ordered by id DESC (insertion order = recency) so the newest submitted version is
  // first. Recency is deliberately derived from the surrogate id, NOT from version_no: version_no
  // is a display label whose definition may later change to a non-numeric scheme (e.g. "1.0.1"),
  // under which a version_no sort would be lexicographic and wrong. Caller-scoped: computes
  // edit/pending flags, gates inactive access to owner/supporter/SO, and scrubs non-approved draft
  // content from callers who are neither the owner nor an approver.
  async detail(packageId: number, userId: number) {
    const pkg = await this.attachActiveVersion(
      await this.packageRepo.findOne({
        where: { id: packageId, is_deleted: false },
      }),
    );
    if (!pkg) throw new NotFoundException('API package not found');

    // Resolve caller permissions once (per-user TTL cache upstream).
    const codes = await this.permissionQuery.getUserPermissions(userId);
    const canUpload = codes.includes('ai_hub_api_catalog_upload');
    const isOwner = pkg.created_by === userId;
    const isSo = await this.isApiSo(userId);
    const supporterRows = await this.metaRead.getSupportersByPackageIds('api-catalog', [pkg.id]);
    const supporterIds = (supporterRows.get(pkg.id) ?? []).map((s) => s.id);
    const isSupporter = supporterIds.includes(userId);

    if (pkg.status === ApiPackageStatus.INACTIVE && !canSeeInactivePackage({ isOwner, isSupporter, isSo })) {
      throw new NotFoundException('API package not found or inactive');
    }

    // History is APPROVED-only for every caller. Thin projection: version number + approval date.
    const versions = await this.versionRepo.find({
      where: { api_catalog_package_id: packageId, is_deleted: false, state: ApiVersionState.APPROVED },
      order: { id: 'DESC' },
      select: ['id', 'version_no', 'reviewed_at'],
    });

    const isUpdate = canBumpPackage({
      userId,
      createdBy: pkg.created_by,
      hasUpload: canUpload,
      supporterIds,
    });
    // hasPendingVersion MUST be sourced from a separate query — the versions[] above is approved-only
    // now, so deriving it from that array would always report false and never disable the Edit button.
    const hasPendingVersion =
      (await this.versionRepo.count({
        where: { api_catalog_package_id: packageId, is_deleted: false, state: ApiVersionState.PENDING },
      })) > 0;

    const emailMap = await this.resolveEmails([pkg.active_version?.submitted_by, pkg.created_by]);
    const addSubmitterEmail = <T extends { submitted_by: number }>(fv: T | null | undefined) =>
      fv
        ? ({ ...fv, submitted_by_email: emailMap.get(fv.submitted_by) ?? null } as T & {
            submitted_by_email: string | null;
          })
        : fv;

    const categories = await this.resolveCategories([pkg.active_version?.category_id]);
    const meta = await this.loadPackageMeta([pkg], [pkg.active_version_id]);
    const withTags = <T extends { id: number }>(version: T | null | undefined) =>
      version ? { ...version, coworkers: meta.coworkers.get(version.id) ?? [] } : version;

    const formattedActive = withTags(addSubmitterEmail(this.decorateCategory(pkg.active_version, categories)));
    const activeId = pkg.active_version_id ?? pkg.active_version?.id;
    return {
      ...pkg,
      publisher: meta.publishers.get(pkg.publisher_id) ?? null,
      responsible_users: meta.responsibles.get(pkg.id) ?? [],
      supporters: meta.supporters.get(pkg.id) ?? supporterRows.get(pkg.id) ?? [],
      owning_unit_name: pkg.owning_unit_name ?? null,
      active_version: formattedActive,
      versions: versions.map((v) =>
        activeId != null && v.id === activeId
          ? formattedActive
          : { version_no: v.version_no, reviewed_at: v.reviewed_at ?? null },
      ),
      isUpdate,
      hasPendingVersion,
      // Package creator as { id, email } (same shape as responsible_users / supporters); null if the user is gone.
      created_by_user: emailMap.has(pkg.created_by)
        ? { id: pkg.created_by, email: emailMap.get(pkg.created_by) }
        : null,
      // Workspace SO (rootId 0 on this workspace's table): lets the UI show SO-only actions.
      isSo,
    };
  }

  // "My Version" list: flat 1-row-per-version across pending + approved + rejected, always scoped to
  // the caller. Every caller — INCLUDING approvers — sees only the versions they personally submitted
  // (v.submitted_by) or a package they created (p.created_by). Supporter is edit-only.
  // There is no role-based "see all" here; an approver's org-wide view lives in the review queue.
  // Thin projection (NO content columns). codesOnly=true short-circuits to the distinct-code list for
  // the filter multi-select under the IDENTICAL visibility predicate so the options can never drift.
  async listVersions(query: ListVersionsDto, userId: number) {
    // Shared visibility WHERE + params for both the list and codesOnly modes. Own-scope is always
    // applied — the caller's role does not widen it.
    const params: unknown[] = [];
    const where: string[] = ['v.is_deleted = false', 'v.deleted_at IS NULL', 'p.is_deleted = false'];
    params.push(userId);
    where.push(ownVersionScopeSql(params.length));
    if (query.api_catalog_package_id?.length) {
      params.push(query.api_catalog_package_id);
      where.push(`p.id = ANY($${params.length})`);
    }
    const whereSql = where.join(' AND ');

    // Filter-options mode: one distinct (id, code, name) row per accessible package, newest name wins.
    if (query.codesOnly) {
      const rows = (await this.versionRepo.manager.query(
        `SELECT DISTINCT ON (p.code) p.id AS package_id, p.code, v.name AS package_name
         FROM api_catalog_versions v
         INNER JOIN api_catalog_packages p ON p.id = v.api_catalog_package_id
         WHERE ${whereSql}
         ORDER BY p.code, v.id DESC`,
        params,
      )) as Array<{ package_id: number; code: string; package_name: string }>;
      return { data: rows.map((r) => ({ ...r, package_id: Number(r.package_id) })) };
    }

    // State filter is applied to the rows only (NOT to codesOnly — the select lists all accessible
    // packages regardless of the currently chosen state).
    const rowParams = [...params];
    let stateSql = '';
    if (query.state && query.state !== 'all') {
      rowParams.push(query.state);
      stateSql = ` AND v.state = $${rowParams.length}`;
    }

    const page = query.page ?? 1;
    const pageSize = Math.min(query.pageSize ?? 20, 100);
    const orderDir = query.sort === 'oldest' ? 'ASC' : 'DESC';

    const countRows = (await this.versionRepo.manager.query(
      `SELECT COUNT(*)::int AS total
       FROM api_catalog_versions v
       INNER JOIN api_catalog_packages p ON p.id = v.api_catalog_package_id
       WHERE ${whereSql}${stateSql}`,
      rowParams,
    )) as Array<{ total: number }>;
    const total = Number(countRows[0]?.total ?? 0);

    const codes = await this.permissionQuery.getUserPermissions(userId);
    const canUpload = codes.includes('ai_hub_api_catalog_upload');

    const limitIdx = rowParams.push(pageSize);
    const offsetIdx = rowParams.push((page - 1) * pageSize);
    const rows = (await this.versionRepo.manager.query(
      `SELECT p.id AS package_id, p.code, v.id AS version_id, v.name AS package_name,
              v.old_version, v.version_no, v.state, v.submitted_by, v.created_at, v.avatar_url,
              (
                v.state = 'draft'
                OR v.state = 'rejected'
                AND v.id = (
                  SELECT MAX(latest.id) FROM api_catalog_versions latest
                  WHERE latest.api_catalog_package_id = v.api_catalog_package_id
                    AND latest.is_deleted = false AND latest.deleted_at IS NULL
                )
              ) AS is_update
       FROM api_catalog_versions v
       INNER JOIN api_catalog_packages p ON p.id = v.api_catalog_package_id
       WHERE ${whereSql}${stateSql}
       ORDER BY v.created_at ${orderDir}, v.id ${orderDir}
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      rowParams,
    )) as Array<{
      package_id: number;
      code: string;
      version_id: number;
      package_name: string;
      old_version: number | null;
      version_no: number;
      state: ApiVersionState;
      submitted_by: number;
      created_at: Date | string;
      avatar_url: string | null;
      is_update: boolean;
    }>;

    const emailMap = await this.resolveEmails(rows.map((r) => r.submitted_by));
    // This projection is raw SQL, so tags are attached explicitly — one batched query for the whole
    // page. The usage guide is deliberately absent from the SELECT above.
    const coworkerMap = await this.metaRead.getCoworkersByVersionIds(
      'api-catalog',
      rows.map((r) => Number(r.version_id)),
    );
    const data = rows.map((r) => ({
      package_id: Number(r.package_id),
      code: r.code,
      package_name: r.package_name,
      version_id: Number(r.version_id),
      coworkers: coworkerMap.get(Number(r.version_id)) ?? [],
      old_version: r.old_version == null ? null : Number(r.old_version),
      version_no: Number(r.version_no),
      state: r.state,
      submitted_by_email: emailMap.get(Number(r.submitted_by)) ?? null,
      created_at: r.created_at,
      avatar_url: r.avatar_url ?? null,
      // "mới" badge signal: first-ever pending (never had an approved predecessor).
      is_first_pending: r.state === ApiVersionState.PENDING && r.old_version == null,
      isUpdate: canUpload && r.is_update === true,
    }));

    return { data, meta: { total, page, limit: pageSize } };
  }

  // Review queue: approver-only (controller PermissionGuard). Optional display filters below.
  async listReviews(query: ReviewQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);

    const qb = this.versionRepo
      .createQueryBuilder('pv')
      .where('pv.deleted_at IS NULL')
      .andWhere('COALESCE(pv.is_deleted, false) = false')
      .andWhere('pv.state = :state', { state: ApiVersionState.PENDING });

    this.applyReviewFilters(qb, query, 'pv');
    this.applyReviewSort(qb, query, 'pv');
    qb.skip((page - 1) * limit).take(limit);

    const countQb = this.versionRepo
      .createQueryBuilder('pv')
      .where('pv.deleted_at IS NULL')
      .andWhere('COALESCE(pv.is_deleted, false) = false')
      .andWhere('pv.state = :state', { state: ApiVersionState.PENDING })
      .select('COUNT(pv.id)', 'count');
    this.applyReviewFilters(countQb, query, 'pv');

    const [data, countRow] = await Promise.all([qb.getMany(), countQb.getRawOne<{ count: string }>()]);

    // Resolve submitter ids → email so the review queue lists "Người tạo" as email, not a raw id.
    const emailMap = await this.resolveEmails(data.map((v) => v.submitted_by));

    // Versions returned directly (no files fold); attach the submitter email (additive; numeric
    // submitted_by kept for the creator filter).
    const categories = await this.resolveCategories(data.map((version) => version.category_id));
    // The review queue is a list surface: it carries tags but not the usage guide. A reviewer opens
    // the version detail to read the guide.
    const coworkerMap = await this.metaRead.getCoworkersByVersionIds(
      'api-catalog',
      data.map((v) => v.id),
    );
    return {
      data: data.map((v) => ({
        ...this.decorateCategory(stripCatalogListVersion(v), categories),
        coworkers: coworkerMap.get(v.id) ?? [],
        submitted_by_email: emailMap.get(v.submitted_by) ?? null,
      })),
      meta: { total: Number(countRow?.count ?? 0), page, limit },
    };
  }

  // Distinct submitters of pending versions — feeds the review-queue "Người tạo" filter.
  // Approver-only (controller PermissionGuard); lists every pending submitter.
  async listReviewSubmitters() {
    const rows = (await this.versionRepo.manager.query(
      `SELECT DISTINCT v.submitted_by AS id, u.email
         FROM api_catalog_versions v
         LEFT JOIN users u ON u.id = v.submitted_by
        WHERE v.state = 'pending'
          AND v.deleted_at IS NULL
          AND COALESCE(v.is_deleted, false) = false
        ORDER BY u.email ASC NULLS LAST, v.submitted_by ASC`,
    )) as Array<{ id: number; email: string | null }>;
    return { data: rows.map((row) => ({ id: Number(row.id), email: row.email ?? null })) };
  }

  // Full version detail shared by review and "My Version". Access: submitter, package creator,
  // or approver. Supporter does not widen. Pending comparison uses the stored approved predecessor.
  async versionDetail(versionId: number, userId: number) {
    const version = await this.versionRepo.findOne({
      where: { id: versionId, is_deleted: false, deleted_at: IsNull() },
    });
    if (!version) throw new NotFoundException('API version not found');

    const pkg = await this.packageRepo.findOne({
      where: { id: version.api_catalog_package_id, is_deleted: false, deleted_at: IsNull() },
    });
    if (!pkg) throw new NotFoundException('API package not found');

    const codes = await this.permissionQuery.getUserPermissions(userId);
    const canApprove = codes.includes('ai_hub_api_catalog_approve');
    const canAccess = canAccessAiHubVersion({
      userId,
      submittedBy: version.submitted_by,
      createdBy: pkg.created_by,
      canApprove,
    });
    if (!canAccess) throw new ForbiddenException('You do not have access to this API version');

    let comparison: {
      base_version_id: number | null;
      base_version_no: number | null;
      base: string | null;
      incoming: string;
    } | null = null;

    if (version.state === ApiVersionState.PENDING) {
      let predecessor: ApiVersion | null = null;
      if (version.old_version != null) {
        predecessor = await this.versionRepo.findOne({
          where: {
            api_catalog_package_id: version.api_catalog_package_id,
            version_no: version.old_version,
            state: ApiVersionState.APPROVED,
            is_deleted: false,
            deleted_at: IsNull(),
          },
        });
        if (!predecessor) {
          throw new ConflictException('Approved predecessor for this API version was not found');
        }
      }
      comparison = {
        base_version_id: predecessor?.id ?? null,
        base_version_no: predecessor?.version_no ?? null,
        base: predecessor ? stringifyApiSpec(predecessor) : null,
        incoming: stringifyApiSpec(version),
      };
    }

    const emailMap = await this.resolveEmails([version.submitted_by, version.reviewed_by].filter(Boolean));
    const categories = await this.resolveCategories([version.category_id]);
    // Version detail carries the full usage guide: this endpoint already 403s anyone who is not the
    // submitter, the package creator, or an approver, so no extra scrub is needed here.
    const meta = await this.loadPackageMeta([pkg], [version.id]);
    const isUpdate = await this.resolveIsUpdate(pkg.id, version, codes.includes('ai_hub_api_catalog_upload'));
    return {
      package: {
        id: pkg.id,
        code: pkg.code,
        status: pkg.status,
        active_version_id: pkg.active_version_id,
        created_by: pkg.created_by,
        publisher: meta.publishers.get(pkg.publisher_id) ?? null,
        responsible_users: meta.responsibles.get(pkg.id) ?? [],
        supporters: meta.supporters.get(pkg.id) ?? [],
        owning_unit_name: pkg.owning_unit_name ?? null,
      },
      version: {
        ...this.decorateCategory(version, categories),
        coworkers: meta.coworkers.get(version.id) ?? [],
        submitted_by_email: emailMap.get(version.submitted_by) ?? null,
        reviewed_by_email: version.reviewed_by ? (emailMap.get(version.reviewed_by) ?? null) : null,
        isUpdate,
      },
      comparison,
      can_review: version.state === ApiVersionState.PENDING && canApprove,
      isUpdate,
      isSo: await this.isApiSo(userId),
    };
  }

  // Diff: return base (active version spec or null) and incoming (target version content).
  // Controller already requires ai_hub_api_catalog_upload OR ai_hub_api_catalog_approve. Row-ownership: submitter, creator, or approver.
  async getDiff(versionId: number, userId: number) {
    const version = await this.versionRepo.findOne({
      where: { id: versionId, is_deleted: false },
    });
    if (!version) throw new NotFoundException('API version not found');

    const codes = await this.permissionQuery.getUserPermissions(userId);
    const canApprove = codes.includes('ai_hub_api_catalog_approve');
    const pkg = await this.packageRepo.findOne({
      where: { id: version.api_catalog_package_id },
    });
    const canAccess = canAccessAiHubVersion({
      userId,
      submittedBy: version.submitted_by,
      createdBy: pkg?.created_by,
      canApprove,
    });
    if (!canAccess) {
      throw new ForbiddenException('You do not have access to this version diff');
    }

    let baseContent: string | null = null;
    if (pkg?.active_version_id && pkg.active_version_id !== versionId) {
      const activeVersion = await this.versionRepo.findOne({
        where: { id: pkg.active_version_id, is_deleted: false },
      });
      baseContent = activeVersion ? stringifyApiSpec(activeVersion) : null;
    }

    // Resolve the submitter email so the review screen shows "Submitted by" as email, not a raw id.
    const emailMap = await this.resolveEmails([version.submitted_by]);
    const isUpdate = pkg ? await this.resolveIsUpdate(pkg.id, version, codes.includes('ai_hub_api_catalog_upload')) : false;

    return {
      base: baseContent,
      incoming: stringifyApiSpec(version),
      isUpdate,
      metadata: {
        version_id: version.id,
        version_no: version.version_no,
        // Stable public code of the item (api_<id>). Additive: lets the review UI show the same
        // identifier as detail()/list without a second fetch. Null-safe if the package row is missing.
        code: pkg?.code ?? null,
        // Predecessor approved number this version builds on (NULL = first-ever). Additive: lets the
        // review UI render "mới" vs "v{old_version} chờ duyệt" instead of a bare placeholder number.
        old_version: version.old_version ?? null,
        state: version.state,
        name: version.name,
        avatar_url: version.avatar_url ?? null,
        category: (await this.resolveCategories([version.category_id])).get(version.category_id ?? -1)?.name ?? null,
        category_id: version.category_id,
        category_detail: (await this.resolveCategories([version.category_id])).get(version.category_id ?? -1) ?? null,
        coworkers: (await this.metaRead.getCoworkersByVersionIds('api-catalog', [version.id])).get(version.id) ?? [],
        // Single-version surface, and this method already 403s anyone who is not the submitter or
        // an approver — so the guide rides along and the review screen needs no second request.
        usage_guide_html: version.usage_guide_html ?? '',
        changelog_note: version.changelog_note,
        submitted_by: version.submitted_by,
        submitted_by_email: emailMap.get(version.submitted_by) ?? null,
        submitted_at: version.created_at,
        isUpdate,
      },
    };
  }

  // Resolve the active prompt version + author email for Markdown export. Enforces the same
  // visibility rule as detail(): inactive is exportable only by owner, supporter, or SO.
  // Throws 404 when the package is missing/deleted or has no active version.
  async resolveActiveForExport(
    packageId: number,
    userId: number,
  ): Promise<{ version: ApiVersion; authorEmail: string | null; categoryName: string | null; coworkers: CoworkerRef[] }> {
    const pkg = await this.attachActiveVersion(
      await this.packageRepo.findOne({
        where: { id: packageId, is_deleted: false },
      }),
    );
    if (!pkg) throw new NotFoundException('API package not found');

    const isOwner = pkg.created_by === userId;
    const isSo = await this.isApiSo(userId);
    const supporterIds =
      (await this.metaRead.getSupportersByPackageIds('api-catalog', [pkg.id])).get(pkg.id)?.map((s) => s.id) ?? [];
    if (
      pkg.status === ApiPackageStatus.INACTIVE &&
      !canSeeInactivePackage({ isOwner, isSupporter: supporterIds.includes(userId), isSo })
    ) {
      throw new NotFoundException('API package not found or inactive');
    }

    // The relations load auto-filters deleted_at but NOT the paired is_deleted boolean; treat a
    // soft-deleted active version as absent so withdrawn content is never exportable.
    if (!pkg.active_version_id || !pkg.active_version || pkg.active_version.is_deleted) {
      throw new NotFoundException('API package has no active version');
    }

    const emailMap = await this.resolveEmails([pkg.active_version.submitted_by]);
    const authorEmail = emailMap.get(pkg.active_version.submitted_by) ?? null;
    const categoryName =
      (await this.resolveCategories([pkg.active_version.category_id])).get(pkg.active_version.category_id ?? -1)
        ?.name ?? null;
    const coworkers = (await this.metaRead.getCoworkersByVersionIds('api-catalog', [pkg.active_version.id])).get(
      pkg.active_version.id,
    );
    return { version: pkg.active_version, authorEmail, categoryName, coworkers: coworkers ?? [] };
  }

  private async attachActiveVersion(pkg: ApiPackage | null): Promise<ApiPackage | null> {
    if (!pkg) return pkg;
    if (pkg.active_version !== undefined) return pkg;
    if (!pkg.active_version_id) {
      pkg.active_version = null;
      return pkg;
    }
    const loaded = await this.versionRepo.findOne({ where: { id: pkg.active_version_id } });
    pkg.active_version = loaded ?? pkg.active_version ?? null;
    return pkg;
  }
}
