import { BadRequestException } from '@nestjs/common';

export interface PageQuery {
  page?: string;
  limit?: string;
  sortField?: string;
  sortValue?: string;
}

export function resolvePage(query: PageQuery): { page: number; limit: number; offset: number } {
  const page = Math.max(+(query.page || 1), 1);
  const limit = Math.min(Math.max(+(query.limit || 10), 1), 100);
  return { page, limit, offset: (page - 1) * limit };
}

export function resolveSort(query: PageQuery, map: Record<string, string>): { column: string; dir: 'ASC' | 'DESC' } {
  const column = map[query.sortField || 'createdAt'];
  const dir = (query.sortValue || 'DESC').toUpperCase();
  if (!column) throw new BadRequestException('Invalid sortField');
  if (dir !== 'ASC' && dir !== 'DESC') throw new BadRequestException('Invalid sortValue');
  return { column, dir };
}

// "1,2,3" (or an id array) -> unique positive ids; a non-numeric item is a 400, not a silently wider result
export function parseIds(value?: string | number[] | null): number[] {
  if (value === undefined || value === null || value === '') return [];
  const items = Array.isArray(value) ? value : String(value).split(',');
  const ids = items.map((item) => String(item).trim()).filter(Boolean).map(Number);
  if (ids.some((id) => !Number.isInteger(id) || id < 0)) throw new BadRequestException('Invalid id list');
  return [...new Set(ids.filter((id) => id > 0))];
}

export function parseTexts(value?: string): string[] {
  return (value || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

// Date (not the raw string) so filters compare in the same time zone the rows were saved in
export function parseDate(value: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new BadRequestException('Invalid date');
  return date;
}
