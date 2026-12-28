import { parseDate, parseIds, resolvePage, resolveSort } from './descriptive-query.helper';

describe('descriptive query helpers', () => {
  it('keeps the page and its size within limits', () => {
    expect(resolvePage({})).toEqual({ page: 1, limit: 10, offset: 0 });
    expect(resolvePage({ page: '3', limit: '500' })).toEqual({ page: 3, limit: 100, offset: 200 });
    expect(resolvePage({ page: '-1', limit: '-5' })).toEqual({ page: 1, limit: 1, offset: 0 });
  });

  it('sorts only by known columns', () => {
    const map = { createdAt: 'r.created_at' };
    expect(resolveSort({}, map)).toEqual({ column: 'r.created_at', dir: 'DESC' });
    expect(() => resolveSort({ sortField: 'id; DROP TABLE x' }, map)).toThrow('Invalid sortField');
    expect(() => resolveSort({ sortValue: 'ASC; DROP TABLE x' }, map)).toThrow('Invalid sortValue');
  });

  it('refuses a broken id list instead of ignoring part of the filter', () => {
    expect(parseIds('1, 2,2')).toEqual([1, 2]);
    expect(parseIds('')).toEqual([]);
    expect(() => parseIds('1,abc')).toThrow('Invalid id list');
    expect(() => parseDate('abc')).toThrow('Invalid date');
  });
});
