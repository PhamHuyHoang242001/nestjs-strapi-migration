import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { DataHubStatus } from '@modules/databases/data-hub-enums';
import { DataHubAccessService, DataHubCaller } from '../common/data-hub-access.service';
import { liveSql } from '../common/data-hub-query.util';
import { sourceTableScopeSql } from '../common/source-table-groups.util';

// Active / inactive switch of a physical term (the dictionary never deletes one). An inactive term cannot be put on
// a service or a logical term, so a term may only become inactive while no live service's active version uses it.
@Injectable()
export class PhysicalTermStatusService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: DataHubAccessService,
  ) {}

  async setStatus(id: number, status: DataHubStatus, caller: DataHubCaller) {
    const depts = await this.access.sourceTableDepartmentIds(caller);
    return this.dataSource.transaction(async (manager) => {
      // The row lock makes a service save that picks this term (it locks the term too) run before or after.
      const rows: Array<{ status: DataHubStatus; usable: boolean }> = await manager.query(
        `SELECT p.status, ${sourceTableScopeSql('$2::int[]', 'NULL::int')} AS usable
         FROM data_hub_physical_terms p JOIN data_hub_source_tables st ON st.id = p.source_table_id
         WHERE p.id = $1 AND ${liveSql('p')} FOR UPDATE OF p`,
        [id, depts],
      );
      if (rows.length === 0) throw new NotFoundException('PHYSICAL_TERM_NOT_FOUND');
      if (!rows[0].usable) throw new ForbiddenException('SOURCE_TABLE_FORBIDDEN');
      if (rows[0].status === status) throw new BadRequestException(`NO_CHANGES: status is already ${status}`);
      if (status === DataHubStatus.INACTIVE) {
        const using: Array<{ service_code: string }> = await manager.query(
          `SELECT DISTINCT s.service_code FROM data_hub_data_service_version_physical_terms l
           JOIN data_hub_data_services s ON s.active_version_id = l.data_service_version_id AND ${liveSql('s')}
           WHERE l.physical_term_id = $1 ORDER BY s.service_code`,
          [id],
        );
        if (using.length > 0) {
          throw new ConflictException(`PHYSICAL_TERM_IN_USE: ${using.map((u) => u.service_code).join(', ')}`);
        }
      }
      await manager.query(
        'UPDATE data_hub_physical_terms SET status = $2, updated_by = $3, updated_at = NOW() WHERE id = $1',
        [id, status, caller.id],
      );
      return { id, status };
    });
  }
}
