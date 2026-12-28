import { standardizePagination } from '@common/utils';
import { BadRequestException } from '@nestjs/common';

// People and workspace pickers load long lists in one call
const MAX_LIMIT = 1000;

export interface PageQuery {
  page?: string;
  limit?: string;
  sortField?: string;
  sortValue?: string;
}

export function resolvePage(query: PageQuery): { page: number; limit: number; offset: number } {
  const page = Math.max(Math.trunc(+(query.page || 1)), 1);
  const limit = Math.min(Math.max(Math.trunc(+(query.limit || 10)), 1), MAX_LIMIT);
  return { page, limit, offset: (page - 1) * limit };
}

export function resolveSort(
  query: PageQuery,
  map: Record<string, string>,
  fallback = 'createdAt',
): { column: string; dir: 'ASC' | 'DESC' } {
  const field = query.sortField || fallback;
  const dir = (query.sortValue || 'DESC').toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(map, field)) throw new BadRequestException('Invalid sortField');
  if (dir !== 'ASC' && dir !== 'DESC') throw new BadRequestException('Invalid sortValue');
  return { column: map[field], dir };
}

// "1,2,3" -> unique positive ids; a non-numeric item is a 400, not a silently wider result
export function parseIds(value?: string | string[] | null): number[] {
  const items = (Array.isArray(value) ? value : String(value ?? '').split(','))
    .map((item) => String(item).trim())
    .filter(Boolean)
    .map(Number);
  if (items.some((id) => !Number.isInteger(id) || id <= 0)) throw new BadRequestException('Invalid id list');
  return [...new Set(items)];
}

export function pageOf<T>(data: T[], total: number, { page, limit }: { page: number; limit: number }) {
  return { data, meta: standardizePagination(total, data.length, limit, page) };
}
