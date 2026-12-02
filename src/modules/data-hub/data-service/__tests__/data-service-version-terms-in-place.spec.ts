import { makeSqlMock } from '../../dictionary/__tests__/dictionary-test-helpers';
import { rewriteVersionTerms } from '../data-service-version-terms-in-place.util';

const HISTORY = /FROM data_hub_data_service_histories h/;
const PATCH = /UPDATE data_hub_data_service_histories SET changes/;
const term = (key: number, label: string) => ({ key, label });
const empty = { physicalTerms: [], sourceTables: [] };
const added = { physicalTerms: [term(809, 'T.DOB')], sourceTables: [term(72, 'T')] };

describe('rewriteVersionTerms', () => {
  it('unchanged terms: writes nothing and returns false', async () => {
    const { manager, calls } = makeSqlMock([]);
    await expect(rewriteVersionTerms(manager as never, 70, [809], added, added)).resolves.toBe(false);
    expect(calls).toEqual([]);
  });

  it('replaces the links of the same version and patches its CREATE entry (no new version, no new history)', async () => {
    const create = [{ field: 'name', old: null, new: 'svc' }];
    const { manager, calls } = makeSqlMock([[HISTORY, () => [{ id: 5, action: 'CREATE', changes: create }]]]);
    await expect(rewriteVersionTerms(manager as never, 70, [809, 809], empty, added)).resolves.toBe(true);
    expect(calls[0]).toMatchObject({ params: [70] });
    expect(calls[0].sql).toContain('DELETE FROM data_hub_data_service_version_physical_terms');
    expect(calls[1].params).toEqual([70, [809]]);
    expect(calls.some((c) => /INSERT INTO data_hub_data_service_(versions|histories)/.test(c.sql))).toBe(false);
    const patch = calls.find((c) => PATCH.test(c.sql));
    const changes = JSON.parse(patch?.params[1] as string) as Array<{ field: string; old: unknown; new: unknown }>;
    expect(patch?.params[0]).toBe(5);
    expect(changes.map((c) => [c.field, c.old, c.new])).toEqual([
      ['name', null, 'svc'],
      ['source_tables', [], ['T']],
      ['physical_terms', [], ['T.DOB']],
    ]);
  });

  it('UPDATE entry keeps the value of the version before it', async () => {
    const before = { physicalTerms: [term(808, 'T.CIF')], sourceTables: [term(72, 'T')] };
    const after = { physicalTerms: [term(808, 'T.CIF'), term(809, 'T.DOB')], sourceTables: [term(72, 'T')] };
    const prior = [{ field: 'physical_terms', old: [], new: ['T.CIF'] }];
    const { manager, calls } = makeSqlMock([[HISTORY, () => [{ id: 6, action: 'UPDATE', changes: prior }]]]);
    await rewriteVersionTerms(manager as never, 71, [808, 809], before, after);
    const changes = JSON.parse(calls.find((c) => PATCH.test(c.sql))?.params[1] as string) as Array<{
      field: string;
      old: unknown;
      new: unknown;
    }>;
    expect(changes.map((c) => [c.field, c.old, c.new])).toEqual([['physical_terms', [], ['T.CIF', 'T.DOB']]]);
  });
});
