import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DataHubServiceType } from '@modules/databases/data-hub-enums';
import { DataHubAccessService, DataHubCaller } from '../common/data-hub-access.service';
import { liveSql } from '../common/data-hub-query.util';
import { DetailSourceTable, loadVersionSourceTables } from '../data-service/data-service-source-tables-detail.util';
import { normalizeDomainUrl } from '@modules/domain/domain-url.util';
import { codeMap, ConsumerRef, consumerMap, domainMap, lower, uniqueLower, userMap } from './import-helpers.util';
import { ImportRow, splitList } from './import-workbook.util';

// Everything a service upload refers to by code or email, looked up once per upload. Keys are lower case.
export interface ImportReferences {
  requestUnits: Map<string, number>;
  divisions: Map<string, number>;
  departments: Map<string, number>;
  // Live consumers; `active` = may be picked on a service.
  consumers: Map<string, ConsumerRef>;
  // Active domains by normalized url.
  domains: Map<string, number>;
  // Live users; an email shared by several live users maps to null (cannot tell which one is meant).
  users: Map<string, number | null>;
  // Departments the caller may create services in / update services of; null = every department (super_admin).
  writableDepartmentIds: { create: Set<number> | null; update: Set<number> | null };
  // Live services by lower-case code: a row with one of these codes updates that service.
  services: Map<string, ExistingService>;
}

export interface ExistingService {
  id: number;
  type: DataHubServiceType;
  // Department (Đơn vị phát hành) of the active version.
  departmentId: number | null;
}

@Injectable()
export class DataServiceImportReferenceLookupService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: DataHubAccessService,
  ) {}

  async load(rows: ImportRow[], caller: DataHubCaller): Promise<ImportReferences> {
    const pick = (key: string) => uniqueLower(rows.map((r) => r.values[key]));
    const many = (keys: string[]) => uniqueLower(rows.flatMap((r) => keys.flatMap((k) => splitList(r.values[k]))));
    const urls = [...new Set(rows.map((r) => normalizeDomainUrl(r.values.domain ?? '')).filter(Boolean))];
    const [requestUnits, divisions, departments, consumers, domains, users, canCreate, canUpdate, services] =
      await Promise.all([
        codeMap(this.dataSource, 'data_hub_request_units', pick('request_unit')),
        codeMap(this.dataSource, 'data_hub_divisions', pick('division')),
        codeMap(this.dataSource, 'data_hub_departments', pick('department')),
        consumerMap(this.dataSource, many(['consumers'])),
        domainMap(this.dataSource, urls),
        userMap(this.dataSource, many(['requesters', 'service_owners', 'created_by'])),
        this.access.writableDepartmentIds(caller, 'create'),
        this.access.writableDepartmentIds(caller, 'update'),
        this.services(pick('service_code')),
      ]);
    const asSet = (ids: number[] | null) => (ids === null ? null : new Set(ids));
    return {
      requestUnits,
      divisions,
      departments,
      consumers,
      domains,
      users,
      writableDepartmentIds: { create: asSet(canCreate), update: asSet(canUpdate) },
      services,
    };
  }

  private async services(codes: string[]): Promise<Map<string, ExistingService>> {
    if (codes.length === 0) return new Map();
    const rows: Array<{
      id: number;
      service_code: string;
      service_type: DataHubServiceType;
      department_id: number | null;
    }> = await this.dataSource.query(
      `SELECT s.id, s.service_code, s.service_type, v.department_id
       FROM data_hub_data_services s
       LEFT JOIN data_hub_data_service_versions v ON v.id = s.active_version_id
       WHERE LOWER(s.service_code) = ANY($1) AND ${liveSql('s')}`,
      [codes],
    );
    return new Map(
      rows.map((r) => [
        lower(r.service_code),
        {
          id: Number(r.id),
          type: r.service_type,
          departmentId: r.department_id === null ? null : Number(r.department_id),
        },
      ]),
    );
  }
}

export interface SourceTableService {
  id: number;
  code: string;
  activeVersionId: number;
  departmentId: number | null;
  // Tables and terms of the active version.
  tables: DetailSourceTable[];
}

// Everything the upload refers to, looked up once per upload. Keys are lower case.
@Injectable()
export class SourceTableImportLookupService {
  constructor(private readonly dataSource: DataSource) {}

  logicals(codes: string[]): Promise<Map<string, number>> {
    return codeMap(this.dataSource, 'data_hub_logical_terms', codes);
  }

  // Live services with an active version, each with the tables of that version.
  async services(codes: string[]): Promise<Map<string, SourceTableService>> {
    if (codes.length === 0) return new Map();
    const rows: Array<{ id: number; service_code: string; active_version_id: number; department_id: number | null }> =
      await this.dataSource.query(
        `SELECT s.id, s.service_code, s.active_version_id, v.department_id
         FROM data_hub_data_services s
         JOIN data_hub_data_service_versions v ON v.id = s.active_version_id
         WHERE LOWER(s.service_code) = ANY($1) AND ${liveSql('s')}`,
        [codes.map(lower)],
      );
    const out = new Map<string, SourceTableService>();
    for (const r of rows) {
      out.set(lower(r.service_code), {
        id: Number(r.id),
        code: r.service_code,
        activeVersionId: Number(r.active_version_id),
        departmentId: r.department_id === null ? null : Number(r.department_id),
        tables: await loadVersionSourceTables(this.dataSource, Number(r.active_version_id)),
      });
    }
    return out;
  }

  // Live source tables among the given names, by lower-case name, with their live terms (a row whose code is
  // already in the table picks that term instead of creating one).
  async tables(names: string[]): Promise<Map<string, ExistingSourceTable>> {
    const out = new Map<string, ExistingSourceTable>();
    if (names.length === 0) return out;
    const rows: Array<{
      st_id: number;
      st_name: string;
      st_description: string | null;
      id: number | null;
      code: string | null;
      technical_description: string;
      data_type: string | null;
      is_required: boolean;
      example_value: string | null;
      logical_id: number | null;
      logical_code: string | null;
      status: string;
    }> = await this.dataSource.query(
      `SELECT st.id AS st_id, st.name AS st_name, st.description AS st_description, p.id, p.code,
              p.technical_description, p.data_type, p.is_required, p.example_value, p.status,
              lt.id AS logical_id, lt.code AS logical_code
       FROM data_hub_source_tables st
       LEFT JOIN data_hub_physical_terms p ON p.source_table_id = st.id AND ${liveSql('p')}
       LEFT JOIN data_hub_logical_terms lt ON lt.id = p.logical_term_id AND ${liveSql('lt')}
       WHERE LOWER(st.name) = ANY($1) AND ${liveSql('st')}
       ORDER BY st.id, p.id`,
      [names.map(lower)],
    );
    for (const r of rows) {
      const key = lower(r.st_name);
      const table = out.get(key) ?? {
        id: Number(r.st_id),
        name: r.st_name,
        description: r.st_description,
        terms: new Map(),
      };
      out.set(key, table);
      if (r.id === null || r.code === null) continue;
      table.terms.set(lower(r.code), {
        id: Number(r.id),
        code: r.code,
        technical_description: r.technical_description,
        data_type: r.data_type,
        is_required: r.is_required,
        example_value: r.example_value,
        logical_term:
          r.logical_id === null || r.logical_code === null ? null : { id: Number(r.logical_id), code: r.logical_code },
        status: r.status,
      });
    }
    return out;
  }
}

// A live source table of the system with its live terms by lower-case code.
export interface ExistingSourceTable {
  id: number;
  name: string;
  description: string | null;
  terms: Map<string, DetailSourceTable['terms'][number] & { status: string }>;
}
