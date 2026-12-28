import { RequestWithInfo } from '@common/types/request-with-info';
import { standardizePagination } from '@common/utils';
import { BadRequestException } from '@nestjs/common';
import { PortalSearchQueryDto } from '../dto/portal-list-query.dto';

const MAX_LIMIT = 100;

export const userIdOf = (req: RequestWithInfo): number => Number(req.info?.user?.id);

/** SQL condition: the row is not deleted. */
export const liveRow = (alias: string): string => `${alias}.is_deleted IS NOT TRUE AND ${alias}.deleted_at IS NULL`;

/** SQL condition for tables with drafts: only published rows are visible. */
export const publishedRow = (alias: string): string => `${alias}.is_published IS TRUE AND ${liveRow(alias)}`;

/** ILIKE pattern that matches the keyword literally. */
export const containsPattern = (keyword?: string): string => `%${(keyword ?? '').trim().replace(/[\\%_]/g, '\\$&')}%`;

/** ORDER BY text built only from the given map, never from the request. */
export function orderBy(query: PortalSearchQueryDto, columns: Record<string, string>, defaultField: string): string {
  const field = query.sortField || defaultField;
  const direction = (query.sortValue || 'DESC').toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(columns, field) || !['ASC', 'DESC'].includes(direction)) {
    throw new BadRequestException('Invalid sortField or sortValue');
  }
  return `${columns[field]} ${direction}`;
}

export function pageOf(query: { page?: number; limit?: number }) {
  const page = Number(query.page || 1);
  const limit = Math.min(Number(query.limit || 10), MAX_LIMIT);
  return { page, limit, offset: (page - 1) * limit };
}

/** Envelope of a list that is not paged. */
export const allRows = <T>(rows: T[]) => ({
  data: rows,
  meta: standardizePagination(rows.length, rows.length, rows.length, 1),
});
