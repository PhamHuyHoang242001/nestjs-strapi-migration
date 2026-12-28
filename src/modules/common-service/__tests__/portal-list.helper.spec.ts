import { BadRequestException } from '@nestjs/common';
import { containsPattern, orderBy, pageOf } from '../helpers/portal-list.helper';

describe('portal list helpers', () => {
  const columns = { name: 't.name' };

  it('builds ORDER BY only from the allowed columns and directions', () => {
    expect(orderBy({}, columns, 'name')).toBe('t.name DESC');
    expect(orderBy({ sortField: 'name', sortValue: 'asc' }, columns, 'name')).toBe('t.name ASC');
    for (const query of [{ sortField: 'id; DROP TABLE x' }, { sortField: 'constructor' }, { sortValue: 'ASC, 1' }]) {
      expect(() => orderBy(query, columns, 'name')).toThrow(BadRequestException);
    }
  });

  it('matches wildcard characters of a keyword literally', () => {
    expect(containsPattern(' 50%_a\\ ')).toBe('%50\\%\\_a\\\\%');
    expect(containsPattern(undefined)).toBe('%%');
  });

  it('caps the page size', () => {
    expect(pageOf({ page: 3, limit: 5000 })).toEqual({ page: 3, limit: 100, offset: 200 });
    expect(pageOf({})).toEqual({ page: 1, limit: 10, offset: 0 });
  });
});
