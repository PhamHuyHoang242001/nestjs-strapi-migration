import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DataHubUserRefService } from '../common/data-hub-user-ref.service';
import { activeSql, liveSql } from '../common/data-hub-query.util';
import { termServicesJsonSql, TermServiceRef } from '../common/source-table-groups.util';

interface DetailRow {
  id: number;
  code: string;
  technical_description: string;
  data_type: string | null;
  is_required: boolean;
  example_value: string | null;
  logical_id: number | null;
  logical_code: string | null;
  logical_short_description: string | null;
  st_id: number;
  st_name: string;
  st_description: string | null;
  status: string;
  data_services: TermServiceRef[];
  created_by: number;
  updated_by: number | null;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class PhysicalTermDetailService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly userRefs: DataHubUserRefService,
  ) {}

  // A physical term is created and edited from the data-service forms; the dictionary only switches its status.
  // data_services = every live service whose active version uses it (a term is shared by several services).
  async getById(id: number) {
    const rows: DetailRow[] = await this.dataSource.query(
      `SELECT p.id, p.code, p.technical_description, p.data_type, p.is_required, p.example_value,
              lt.id AS logical_id, lt.code AS logical_code, lt.short_description AS logical_short_description,
              st.id AS st_id, st.name AS st_name, st.description AS st_description,
              p.status, ${termServicesJsonSql('p')} AS data_services,
              p.created_by, p.updated_by, p.created_at, p.updated_at
       FROM data_hub_physical_terms p
       JOIN data_hub_source_tables st ON st.id = p.source_table_id
       LEFT JOIN data_hub_logical_terms lt ON lt.id = p.logical_term_id AND ${liveSql('lt')}
       WHERE p.id = $1 AND ${liveSql('p')}`,
      [id],
    );
    if (rows.length === 0) throw new NotFoundException('PHYSICAL_TERM_NOT_FOUND');
    const r = rows[0];
    // Systems out = active live consumers of the active versions of the active services using the term.
    const systems: Array<{ id: number; code: string; name: string }> = await this.dataSource.query(
      `SELECT DISTINCT c.id, c.code, c.name
       FROM data_hub_data_services ds
       JOIN data_hub_data_service_version_physical_terms vpt ON vpt.data_service_version_id = ds.active_version_id
       JOIN data_hub_data_service_version_consumers vc ON vc.data_service_version_id = ds.active_version_id
       JOIN data_hub_consumers c ON c.id = vc.consumer_id AND ${activeSql('c')}
       WHERE vpt.physical_term_id = $1 AND ${activeSql('ds')}
       ORDER BY c.code, c.id`,
      [id],
    );
    const users = await this.userRefs.resolve([r.created_by, r.updated_by]);
    return {
      id: Number(r.id),
      code: r.code,
      technical_description: r.technical_description,
      data_type: r.data_type,
      is_required: r.is_required,
      example_value: r.example_value,
      logical_term:
        r.logical_id === null
          ? null
          : { id: Number(r.logical_id), code: r.logical_code, short_description: r.logical_short_description },
      source_table: { id: Number(r.st_id), name: r.st_name, description: r.st_description },
      status: r.status,
      data_services: r.data_services,
      systems_out: systems.map((c) => ({ id: Number(c.id), code: c.code, name: c.name })),
      created_by_user: this.userRefs.toRef(users, r.created_by),
      updated_by_user: this.userRefs.toRef(users, r.updated_by),
      created_at: r.created_at,
      updated_at: r.updated_at,
    };
  }
}
