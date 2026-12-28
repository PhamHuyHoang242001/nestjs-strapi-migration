import { ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';
import { SkillPackage, SkillPackageStatus } from '@modules/databases/skill-package.entity';
import { SkillVersion, SkillVersionState } from '@modules/databases/skill-version.entity';
import { ListSkillQueryDto } from './dto/list-skill-query.dto';
import { ListVersionsDto } from './dto/list-versions.dto';
import { ReviewQueryDto } from './dto/review-query.dto';
import { PermissionQueryService } from '@common/authorization/services/permission-query.service';
import { formatVersion } from './skill-response.helper';
import { stripGuide } from '@modules/asset-hub-catalog/asset-hub-response.helper';
import { SkillVersionFileKind } from '@modules/databases/skill-version-file.entity';
import { CategoryService } from '@modules/category/category.service';
import { CategoryType } from '@modules/databases/category.entity';
import {
  AssetHubItemMetaReadService,
  PublisherRef,
  ResponsibleUserRef,
  CoworkerRef,
} from '@modules/asset-hub-catalog/asset-hub-item-meta-read.service';
import { applyAssetHubCatalogFilters } from '@modules/asset-hub-catalog/asset-hub-list-filters';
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

@Injectable()
export class SkillPackageQueryService {
  constructor(
    @InjectRepository(SkillPackage)
    private readonly packageRepo: Repository<SkillPackage>,
    @InjectRepository(SkillVersion)
    private readonly versionRepo: Repository<SkillVersion>,
    private readonly permissionQuery: PermissionQueryService,
    private readonly metaRead: AssetHubItemMetaReadService,
    @Optional() private readonly categoryService?: CategoryService,
    @Optional() private readonly ownerScope?: OwnerScopeResolverService,
    @Optional() private readonly microCache?: MicroCacheService,
  ) {}

  private async isSkillSo(userId: number): Promise<boolean> {
    if (!this.ownerScope) return false;
    return isAiHubWorkspaceSO(await this.ownerScope.getUserOwnerScope(userId), 'skill_packages');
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
        'skill',
        packages.map((p) => p.id),
      ),
      this.metaRead.getCoworkersByVersionIds('skill', versionIds),
      this.metaRead.getSupportersByPackageIds(
        'skill',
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

  // Edit affordance: rejected + newest live id + upload. Submitter/creator access is already
  // enforced by the calling endpoint (list own-scope, detail/diff access union).
  private async resolveIsUpdate(
    packageId: number,
    version: { id: number; state: string },
    canUpload: boolean,
  ): Promise<boolean> {
    if (!canUpload || version.state !== SkillVersionState.REJECTED) {
      return false;
    }
    const newestRows = (await this.versionRepo.manager.query(
      `SELECT id FROM skill_versions
       WHERE skill_package_id = $1 AND is_deleted = false AND deleted_at IS NULL
       ORDER BY id DESC LIMIT 1`,
      [packageId],
    )) as Array<{ id: number }>;
    return Number(newestRows[0]?.id) === version.id;
  }

  // Workspace counters used to live here as stats(); they now come from GET /v1/asset-hub/stats,
  // which reports skill and prompt in one array so the dashboard makes a single request.

  // List active packages, joining the active version's fields.
  // Sort: id DESC (deterministic — prevents page drift). Limit capped at 100 via DTO (M2).
  // Filters are always parameter-bound (never string-interpolated into SQL).
  // The active catalog is identical for every caller, so it is served through the shared 10s
  // micro-cache (one DB round per burst). The inactive list depends on the caller and is never cached.
  async list(query: ListSkillQueryDto, userId: number) {
    if (!this.microCache || query.status === SkillPackageStatus.INACTIVE) return this.listFromDb(query, userId);
    // Normalized so equivalent requests share an entry: omitted status = active, padded search = trimmed.
    const key = stableCacheKey('skill:list', {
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
      'GET /v1/skill/items',
    );
  }

  private async listFromDb(query: ListSkillQueryDto, userId: number) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100); // double-cap even if DTO max bypassed

    // Status gate: omitted/active → active. Inactive: SO sees all; everyone else own/supporter only.
    const isSo = await this.isSkillSo(userId);
    const listMode = inactiveListMode(query.status === SkillPackageStatus.INACTIVE, isSo);
    const statusFilter = listMode === 'active' ? SkillPackageStatus.ACTIVE : SkillPackageStatus.INACTIVE;

    const qb = this.packageRepo
      .createQueryBuilder('pkg')
      .innerJoinAndMapOne(
        'pkg.active_version',
        SkillVersion,
        'av',
        'av.id = pkg.active_version_id AND av.deleted_at IS NULL AND av.is_deleted = false',
      )
      // Zip file(s) live in skill_version_files; join the non-deleted rows so each active_version
      // carries its files[] with full metadata (name/size/mime). avatar_url is a native column on
      // the version (returned automatically). Filter both soft-delete markers uniformly.
      .leftJoinAndSelect('av.files', 'avf', 'avf.deleted_at IS NULL AND avf.is_deleted = false')
      .where('pkg.deleted_at IS NULL')
      .andWhere('COALESCE(pkg.is_deleted, false) = false')
      .andWhere('pkg.status = :status', { status: statusFilter })
      .andWhere('pkg.active_version_id IS NOT NULL');

    const supportedIds =
      listMode === 'own-inactive' ? await this.metaRead.listSupportedPackageIds('skill', userId) : [];
    if (listMode === 'own-inactive') {
      qb.andWhere('(pkg.created_by = :viewerId OR pkg.id = ANY(:supportedIds))', {
        viewerId: userId,
        supportedIds: supportedIds.length ? supportedIds : [0],
      });
    }

    // Keyword + catalog filters (search includes tag name; category; publisher) — applied through
    // one helper so the data query and the count query below carry byte-identical predicates.
    applyAssetHubCatalogFilters(qb, 'skill', query);

    // Deterministic sort prevents page drift on concurrent inserts (id DESC is stable).
    qb.orderBy('pkg.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    // Separate COUNT query for accurate total (reference: bi-payment-document.service.ts:502).
    const countQb = this.packageRepo
      .createQueryBuilder('pkg')
      .innerJoin(
        SkillVersion,
        'av',
        'av.id = pkg.active_version_id AND av.deleted_at IS NULL AND av.is_deleted = false',
      )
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

    applyAssetHubCatalogFilters(countQb, 'skill', query);

    const [data, countRow] = await Promise.all([qb.getMany(), countQb.getRawOne<{ count: string }>()]);

    // Fold each active_version's files[] down to the single `file` object (diagnostic-parity);
    // avatar_url stays an inline URL column. Packages always have an active_version here (innerJoin).
    const categories = await this.resolveCategories(data.map((pkg) => pkg.active_version?.category_id));
    const meta = await this.loadPackageMeta(
      data,
      data.map((pkg) => pkg.active_version_id),
    );

    // The usage guide is stripped here: formatVersion spreads the whole entity, and a guide can run
    // to 200k characters — twenty of them would dominate the page.
    const shaped = data.map((pkg) => ({
      ...pkg,
      publisher: meta.publishers.get(pkg.publisher_id) ?? null,
      responsible_users: meta.responsibles.get(pkg.id) ?? [],
      supporters: meta.supporters.get(pkg.id) ?? [],
      owning_unit_name: pkg.owning_unit_name ?? null,
      active_version: pkg.active_version
        ? {
            ...this.decorateCategory(stripGuide(formatVersion(pkg.active_version)), categories),
            coworkers: meta.coworkers.get(pkg.active_version.id) ?? [],
          }
        : pkg.active_version,
    }));
    return {
      data: shaped,
      meta: { total: Number(countRow?.count ?? 0), page, limit },
    };
  }

  // Detail: active version + all versions history (M7 — no separate versions endpoint).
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
    if (!pkg) throw new NotFoundException('Skill package not found');

    // Resolve caller permissions once (per-user TTL cache upstream).
    const codes = await this.permissionQuery.getUserPermissions(userId);
    const canUpload = codes.includes('ai_hub_skill_package_upload');
    const isOwner = pkg.created_by === userId;
    const isSo = await this.isSkillSo(userId);
    const supporterRows = await this.metaRead.getSupportersByPackageIds('skill', [pkg.id]);
    const supporterIds = (supporterRows.get(pkg.id) ?? []).map((s) => s.id);
    const isSupporter = supporterIds.includes(userId);

    if (pkg.status === SkillPackageStatus.INACTIVE && !canSeeInactivePackage({ isOwner, isSupporter, isSo })) {
      throw new NotFoundException('Skill package not found or inactive');
    }

    // History is APPROVED-only for every caller. The timeline is a thin projection (version number +
    // approval date) — never the full version body (skill.md, files, tags, submitter).
    const versions = await this.versionRepo.find({
      where: { skill_package_id: packageId, is_deleted: false, state: SkillVersionState.APPROVED },
      order: { id: 'DESC' },
      select: ['id', 'version_no', 'reviewed_at'],
    });

    // The `relations` load applies TypeORM's deleted_at auto-filter but not the paired
    // is_deleted boolean; exclude those rows in-memory so detail() matches list()'s filtering.
    const notDeleted = (f: { is_deleted?: boolean }) => !f.is_deleted;
    if (pkg.active_version?.files) {
      pkg.active_version.files = pkg.active_version.files.filter(notDeleted);
    }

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
        where: { skill_package_id: packageId, is_deleted: false, state: SkillVersionState.PENDING },
      })) > 0;

    // Resolve submitter id → email so the client shows "Người đăng" as an email, not a raw id.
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

    // Fold files[] → single `file` object on the active_version. In versions[] the active
    // (latest approved) row is that full object; older history rows are version_no + reviewed_at.
    const formattedActive = withTags(
      addSubmitterEmail(this.decorateCategory(formatVersion(pkg.active_version), categories)),
    );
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
    if (query.skill_package_id?.length) {
      params.push(query.skill_package_id);
      where.push(`p.id = ANY($${params.length})`);
    }
    const whereSql = where.join(' AND ');

    // Filter-options mode: one distinct (id, code, name) row per accessible package, newest name wins.
    if (query.codesOnly) {
      const rows = (await this.versionRepo.manager.query(
        `SELECT DISTINCT ON (p.code) p.id AS package_id, p.code, v.name AS package_name
         FROM skill_versions v
         INNER JOIN skill_packages p ON p.id = v.skill_package_id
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
       FROM skill_versions v
       INNER JOIN skill_packages p ON p.id = v.skill_package_id
       WHERE ${whereSql}${stateSql}`,
      rowParams,
    )) as Array<{ total: number }>;
    const total = Number(countRows[0]?.total ?? 0);

    const codes = await this.permissionQuery.getUserPermissions(userId);
    const canUpload = codes.includes('ai_hub_skill_package_upload');

    const limitIdx = rowParams.push(pageSize);
    const offsetIdx = rowParams.push((page - 1) * pageSize);
    const rows = (await this.versionRepo.manager.query(
      `SELECT p.id AS package_id, p.code, v.id AS version_id, v.name AS package_name,
              v.old_version, v.version_no, v.state, v.submitted_by, v.created_at, v.avatar_url,
              (
                v.state = 'rejected'
                AND v.id = (
                  SELECT MAX(latest.id) FROM skill_versions latest
                  WHERE latest.skill_package_id = v.skill_package_id
                    AND latest.is_deleted = false AND latest.deleted_at IS NULL
                )
              ) AS is_update
       FROM skill_versions v
       INNER JOIN skill_packages p ON p.id = v.skill_package_id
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
      state: SkillVersionState;
      submitted_by: number;
      created_at: Date | string;
      avatar_url: string | null;
      is_update: boolean;
    }>;

    const emailMap = await this.resolveEmails(rows.map((r) => r.submitted_by));
    // This projection bypasses formatVersion, so tags are attached explicitly — one batched query
    // for the whole page. The usage guide is deliberately absent from the SELECT above.
    const coworkerMap = await this.metaRead.getCoworkersByVersionIds(
      'skill',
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
      is_first_pending: r.state === SkillVersionState.PENDING && r.old_version == null,
      // Edit affordance: this row is rejected AND the newest live version of the package.
      isUpdate: canUpload && r.is_update === true,
    }));

    return { data, meta: { total, page, limit: pageSize } };
  }

  // Review queue: approver-only (controller PermissionGuard). Optional display filters below.
  async listReviews(query: ReviewQueryDto) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);

    const qb = this.versionRepo
      .createQueryBuilder('sv')
      // Join the zip file row(s) so each pending version carries its `file` object (diagnostic-parity),
      // non-deleted only (both soft-delete markers), matching list()/detail().
      .leftJoinAndSelect('sv.files', 'svf', 'svf.deleted_at IS NULL AND svf.is_deleted = false')
      .where('sv.deleted_at IS NULL')
      .andWhere('COALESCE(sv.is_deleted, false) = false')
      .andWhere('sv.state = :state', { state: SkillVersionState.PENDING });

    this.applyReviewFilters(qb, query, 'sv');
    this.applyReviewSort(qb, query, 'sv');
    qb.skip((page - 1) * limit).take(limit);

    const countQb = this.versionRepo
      .createQueryBuilder('sv')
      .where('sv.deleted_at IS NULL')
      .andWhere('COALESCE(sv.is_deleted, false) = false')
      .andWhere('sv.state = :state', { state: SkillVersionState.PENDING })
      .select('COUNT(sv.id)', 'count');
    this.applyReviewFilters(countQb, query, 'sv');

    const [data, countRow] = await Promise.all([qb.getMany(), countQb.getRawOne<{ count: string }>()]);

    // Resolve submitter ids → email so the review queue lists "Người tạo" as email, not a raw id.
    const emailMap = await this.resolveEmails(data.map((v) => v.submitted_by));

    // Fold each pending version's files[] → single `file` object (diagnostic-parity), then attach
    // the submitter email (additive; numeric submitted_by kept for the creator filter).
    const categories = await this.resolveCategories(data.map((version) => version.category_id));
    // The review queue is a list surface: it carries tags but not the usage guide. A reviewer opens
    // the version detail to read the guide.
    const coworkerMap = await this.metaRead.getCoworkersByVersionIds(
      'skill',
      data.map((v) => v.id),
    );
    return {
      data: data.map((v) => ({
        ...this.decorateCategory(stripGuide(formatVersion(v)), categories),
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
         FROM skill_versions v
         LEFT JOIN users u ON u.id = v.submitted_by
        WHERE v.state = 'pending'
          AND v.deleted_at IS NULL
          AND COALESCE(v.is_deleted, false) = false
        ORDER BY u.email ASC NULLS LAST, v.submitted_by ASC`,
    )) as Array<{ id: number; email: string | null }>;
    return { data: rows.map((row) => ({ id: Number(row.id), email: row.email ?? null })) };
  }

  // Version detail for review and "My Version". Access: submitter, package creator, or approver.
  // Supporter does not widen. Pending compares against stored approved predecessor (old_version).
  async versionDetail(versionId: number, userId: number) {
    const version = await this.versionRepo.findOne({
      where: { id: versionId, is_deleted: false, deleted_at: IsNull() },
      relations: ['files'],
    });
    if (!version) throw new NotFoundException('Skill version not found');

    const pkg = await this.packageRepo.findOne({
      where: { id: version.skill_package_id, is_deleted: false, deleted_at: IsNull() },
    });
    if (!pkg) throw new NotFoundException('Skill package not found');

    const codes = await this.permissionQuery.getUserPermissions(userId);
    const canApprove = codes.includes('ai_hub_skill_package_approve');
    const canAccess = canAccessAiHubVersion({
      userId,
      submittedBy: version.submitted_by,
      createdBy: pkg.created_by,
      canApprove,
    });
    if (!canAccess) throw new ForbiddenException('You do not have access to this skill version');

    let comparison: {
      base_version_id: number | null;
      base_version_no: number | null;
      base: string | null;
      incoming: string;
    } | null = null;

    if (version.state === SkillVersionState.PENDING) {
      let predecessor: SkillVersion | null = null;
      if (version.old_version != null) {
        predecessor = await this.versionRepo.findOne({
          where: {
            skill_package_id: version.skill_package_id,
            version_no: version.old_version,
            state: SkillVersionState.APPROVED,
            is_deleted: false,
            deleted_at: IsNull(),
          },
        });
        if (!predecessor) {
          throw new ConflictException('Approved predecessor for this skill version was not found');
        }
      }
      comparison = {
        base_version_id: predecessor?.id ?? null,
        base_version_no: predecessor?.version_no ?? null,
        base: predecessor?.skill_md_content ?? null,
        incoming: version.skill_md_content,
      };
    }

    const emailMap = await this.resolveEmails([version.submitted_by, version.reviewed_by].filter(Boolean));
    if (version.files) version.files = version.files.filter((file) => !file.is_deleted);

    const categories = await this.resolveCategories([version.category_id]);
    const formattedVersion = this.decorateCategory(formatVersion(version), categories);
    // Version detail carries the full usage guide: this endpoint already 403s anyone who is not the
    // submitter, the package creator, or an approver, so no extra scrub is needed here.
    const meta = await this.loadPackageMeta([pkg], [version.id]);
    const isUpdate = await this.resolveIsUpdate(pkg.id, version, codes.includes('ai_hub_skill_package_upload'));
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
      version: formattedVersion
        ? {
            ...formattedVersion,
            coworkers: meta.coworkers.get(version.id) ?? [],
            submitted_by_email: emailMap.get(version.submitted_by) ?? null,
            reviewed_by_email: version.reviewed_by ? (emailMap.get(version.reviewed_by) ?? null) : null,
            isUpdate,
          }
        : formattedVersion,
      comparison,
      can_review: version.state === SkillVersionState.PENDING && canApprove,
      isUpdate,
      isSo: await this.isSkillSo(userId),
    };
  }

  // Diff: return base (active version skill.md or null) and incoming (target version skill.md).
  // Controller already requires ai_hub_skill_package_upload OR ai_hub_skill_package_approve. Row-ownership: submitter, creator, or approver.
  async getDiff(versionId: number, userId: number) {
    const version = await this.versionRepo.findOne({
      where: { id: versionId, is_deleted: false },
    });
    if (!version) throw new NotFoundException('Skill version not found');

    const codes = await this.permissionQuery.getUserPermissions(userId);
    const canApprove = codes.includes('ai_hub_skill_package_approve');
    const pkg = await this.packageRepo.findOne({
      where: { id: version.skill_package_id },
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
      baseContent = activeVersion?.skill_md_content ?? null;
    }

    // Resolve the submitter email so the review screen shows "Submitted by" as email, not a raw id.
    const emailMap = await this.resolveEmails([version.submitted_by]);
    const isUpdate = pkg ? await this.resolveIsUpdate(pkg.id, version, codes.includes('ai_hub_skill_package_upload')) : false;

    return {
      base: baseContent,
      incoming: version.skill_md_content,
      isUpdate,
      metadata: {
        version_id: version.id,
        version_no: version.version_no,
        // Stable public code of the item (skill_<id>). Additive: lets the review UI show the same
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
        coworkers: (await this.metaRead.getCoworkersByVersionIds('skill', [version.id])).get(version.id) ?? [],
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

  // Resolve the downloadable zip descriptor for a package's ACTIVE version. Enforces the same
  // visibility rule as detail(): inactive is downloadable only by owner, supporter, or SO.
  // Throws 404 when the package is missing/deleted, has no active version, or that
  // version carries no (non-deleted) zip file row.
  async resolveActiveZip(
    packageId: number,
    userId: number,
  ): Promise<{ fileUrl: string; name: string; versionNo: number }> {
    const pkg = await this.attachActiveVersion(
      await this.packageRepo.findOne({
        where: { id: packageId, is_deleted: false },
      }),
    );
    if (!pkg) throw new NotFoundException('Skill package not found');

    const isOwner = pkg.created_by === userId;
    const isSo = await this.isSkillSo(userId);
    const supporterIds =
      (await this.metaRead.getSupportersByPackageIds('skill', [pkg.id])).get(pkg.id)?.map((s) => s.id) ?? [];
    if (
      pkg.status === SkillPackageStatus.INACTIVE &&
      !canSeeInactivePackage({ isOwner, isSupporter: supporterIds.includes(userId), isSo })
    ) {
      throw new NotFoundException('Skill package not found or inactive');
    }

    const active = pkg.active_version;
    // The relations load auto-filters deleted_at but NOT the paired is_deleted boolean; treat a
    // soft-deleted active version as absent so withdrawn content is never downloadable.
    if (!pkg.active_version_id || !active || active.is_deleted) {
      throw new NotFoundException('Skill package has no active version');
    }

    // The relations load applies TypeORM's deleted_at auto-filter but not the paired is_deleted
    // boolean; exclude those rows in-memory (same pattern as detail()).
    const zip = (active.files ?? []).find((f) => !f.is_deleted && f.file_kind === SkillVersionFileKind.ZIP);
    if (!zip) throw new NotFoundException('Active skill version has no downloadable file');

    return { fileUrl: zip.file_url, name: active.name, versionNo: active.version_no };
  }

  // Zip of a PENDING version, for review (route is approver-only). Any other state, a deleted version
  // or a deleted package is 404, so this cannot be used to fetch arbitrary version history.
  // versionNo is the number the version will get on approval: (approved predecessor ?? 0) + 1.
  async resolvePendingVersionZip(versionId: number): Promise<{ fileUrl: string; name: string; versionNo: number }> {
    const version = await this.versionRepo.findOne({
      where: { id: versionId, is_deleted: false, state: SkillVersionState.PENDING },
      relations: ['files'],
    });
    if (!version) throw new NotFoundException('Pending skill version not found');

    const pkg = await this.packageRepo.findOne({ where: { id: version.skill_package_id, is_deleted: false } });
    if (!pkg) throw new NotFoundException('Skill package not found');

    const zip = (version.files ?? []).find((f) => !f.is_deleted && f.file_kind === SkillVersionFileKind.ZIP);
    if (!zip) throw new NotFoundException('Pending skill version has no downloadable file');

    return { fileUrl: zip.file_url, name: version.name, versionNo: (version.old_version ?? 0) + 1 };
  }

  private async attachActiveVersion(pkg: SkillPackage | null): Promise<SkillPackage | null> {
    if (!pkg) return pkg;
    if (pkg.active_version !== undefined) return pkg;
    if (!pkg.active_version_id) {
      pkg.active_version = null;
      return pkg;
    }
    const loaded = await this.versionRepo.findOne({
      where: { id: pkg.active_version_id },
      relations: ['files'],
    });
    pkg.active_version = loaded ?? pkg.active_version ?? null;
    return pkg;
  }
}
