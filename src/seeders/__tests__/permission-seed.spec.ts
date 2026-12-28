import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { dataModules } from '../module-seed-data';
import { dataPermissions } from '../permission.seeder';

// Checked by the shared category API but not part of the permission seed: only super admins pass it on a
// database where no older migration created the code.
const CODES_OUTSIDE_SEED = ['asset_category_manage'];

function controllerSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return controllerSources(path);
    return entry.name.endsWith('.controller.ts') ? [readFileSync(path, 'utf8')] : [];
  });
}

describe('permission and module seeds', () => {
  const codes = dataPermissions.map((item) => item.code);
  const moduleCodes = dataModules.map((item) => item.code);

  it('has no duplicate codes', () => {
    expect(new Set(codes).size).toBe(codes.length);
    expect(new Set(moduleCodes).size).toBe(moduleCodes.length);
  });

  it('attaches every permission to a seeded module', () => {
    expect(dataPermissions.filter((item) => !moduleCodes.includes(item.module_code))).toEqual([]);
  });

  it('lists a parent before its children', () => {
    dataModules.forEach((item, index) => {
      if (item.parent_code) expect(moduleCodes.slice(0, index)).toContain(item.parent_code);
    });
  });

  it('maps a table to one module only, so lookups by table name are not ambiguous', () => {
    const tables = dataModules.map((item) => item.table_name).filter(Boolean);
    expect(new Set(tables).size).toBe(tables.length);
  });

  it('contains every code written in a @RequirePermission', () => {
    const used = controllerSources(join(__dirname, '../../modules')).flatMap((source) =>
      [...source.matchAll(/@RequirePermission\(([^)]*)\)/g)].flatMap((match) =>
        [...match[1].matchAll(/'([a-z0-9_]+)'/g)].map((code) => code[1]),
      ),
    );
    expect(used.length).toBeGreaterThan(0);
    expect([...new Set(used)].filter((code) => !codes.includes(code) && !CODES_OUTSIDE_SEED.includes(code))).toEqual([]);
  });
});
