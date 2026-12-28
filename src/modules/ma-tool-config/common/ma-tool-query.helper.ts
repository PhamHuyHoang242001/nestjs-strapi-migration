import { parseIds, PageQuery, resolveSort } from '@modules/bi-hub-descriptive-report/descriptive-query.helper';
import { standardizePagination } from '@common/utils';
import { BadRequestException } from '@nestjs/common';

export { parseIds };

const MAX_PAGE_SIZE = 200;

export interface Page {
  page: number;
  limit: number;
  offset: number;
}

export function pageOf(query: PageQuery): Page {
  const page = Math.max(+(query.page || 1), 1);
  const limit = Math.min(Math.max(+(query.limit || 10), 1), MAX_PAGE_SIZE);
  return { page, limit, offset: (page - 1) * limit };
}

export function sortOf(query: PageQuery, map: Record<string, string>, defaultField: string, defaultDir = 'DESC') {
  return resolveSort(
    { sortField: query.sortField || defaultField, sortValue: query.sortValue || defaultDir },
    // Own keys only: `constructor` and the like must not pass as a sort field
    Object.assign(Object.create(null) as Record<string, string>, map),
  );
}

export function parseRequiredIds(value?: string): number[] {
  const ids = parseIds(value);
  if (!ids.length) throw new BadRequestException('Invalid id list');
  return ids;
}

export const listResponse = <T>(data: T[], total: number, { page, limit }: Page) => ({
  data,
  meta: standardizePagination(total, data.length, limit, page),
});

// Excel rejects these characters in a sheet name and cuts it at 31
export const sheetNameOf = (name: string) => name.replace(/[*?:\\/[\]]/g, '_').slice(0, 31);
