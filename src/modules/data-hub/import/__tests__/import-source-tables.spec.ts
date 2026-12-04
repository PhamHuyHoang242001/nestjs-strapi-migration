import { ConflictException } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { ExistingSourceTable, SourceTableService } from '../import-lookups.service';
import { SourceTableImportService } from '../import-source-tables.service';
import { SourceTableImportTemplateService } from '../import-templates.service';
import { SOURCE_TABLE_IMPORT_LAYOUT as LAYOUT } from '../import-layouts';
import { cellText } from '../import-workbook.util';
import { colOf, letterOfKey } from './import-test-helpers';

const CALLER = { id: 1, type: 'super_admin' };
const SHEET = 'BANG_NGUON_THUAT_NGU';

const templateDataSource = {
  query: jest.fn((sql: string) =>
    sql.includes('data_hub_data_services')
      ? [{ code: 'API_EDA_C360_7' }]
      : [{ code: 'DATE_OF_BIRTH' }, { code: 'CUSTOMER_CIF' }],
  ),
};
const exampleFile = () => new SourceTableImportTemplateService(templateDataSource as never).build(true);

// The service the example points at: one table of its own with one term.
const existingService = (): SourceTableService => ({
  id: 7,
  code: 'API_EDA_C360_7',
  activeVersionId: 70,
  departmentId: 2,
  tables: [
    {
      id: 500,
      name: 'OWN_TABLE',
      description: 'own',
      terms: [
        {
          id: 900,
          code: 'OLD_COL',
          technical_description: 'old',
          data_type: 'INT',
          is_required: false,
          example_value: null,
          logical_term: null,
        },
      ],
    },
  ],
});

// A live source table of the system (by name) with the given terms.
const systemTable = (
  name: string,
  id: number,
  terms: Array<{ id: number; code: string; status?: string }> = [],
): ExistingSourceTable => ({
  id,
  name,
  description: 'sys',
  terms: new Map(
    terms.map((t) => [
      t.code.toLowerCase(),
      {
        id: t.id,
        code: t.code,
        technical_description: 'stored',
        data_type: 'VARCHAR',
        is_required: false,
        example_value: null,
        logical_term: null,
        status: t.status ?? 'active',
      },
    ]),
  ),
});

function harness(opts: { canUpdate?: boolean; tables?: ExistingSourceTable[]; services?: SourceTableService[] } = {}) {
  const services = new Map((opts.services ?? [existingService()]).map((s) => [s.code.toLowerCase(), s]));
  const lookup = {
    services: jest.fn(() => Promise.resolve(services)),
    logicals: jest.fn(() =>
      Promise.resolve(
        new Map([
          ['customer_cif', 70],
          ['date_of_birth', 71],
        ]),
      ),
    ),
    tables: jest.fn(() => Promise.resolve(new Map((opts.tables ?? []).map((t) => [t.name.toLowerCase(), t])))),
  };
  const access = {
    writableDepartmentIds: jest.fn(() => Promise.resolve(null)),
    hasCode: jest.fn(() => Promise.resolve(opts.canUpdate ?? true)),
  };
  // The terms go onto the active version (v1 of a service created by the import): no new version.
  const writeService = {
    attachSourceTables: jest.fn(() =>
      Promise.resolve({ id: 7, service_code: 'API_EDA_C360_7', version_id: 70, version_no: 1 }),
    ),
  };
  const service = new SourceTableImportService(lookup as never, access as never, writeService as never);
  return { service, writeService, lookup };
}

async function edit(file: Buffer, change: (sheet: ExcelJS.Worksheet) => void) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(file as unknown as ArrayBuffer);
  change(wb.getWorksheet(SHEET));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

type Body = { source_tables: Array<Record<string, any>> };
type Res = { issues: Array<{ code: string; column?: string; row: number; warning?: boolean }> };
const errorsOf = (res: Res) => res.issues.filter((i) => !i.warning).map((i) => i.code);
const warningsOf = (res: Res) => res.issues.filter((i) => i.warning).map((i) => `${i.code}@${i.column}${i.row}`);
const col = (key: string) => letterOfKey(LAYOUT, key);
const bodyOf = (h: ReturnType<typeof harness>): Body => ({
  source_tables: (h.writeService.attachSourceTables.mock.calls[0] as unknown[])[1] as Body['source_tables'],
});

describe('SourceTableImportService', () => {
  it('template has exactly one data sheet', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await exampleFile()) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual([SHEET]);
  });

  it('dry run of the example: valid, nothing written', async () => {
    const h = harness();
    const res = await h.service.import(await exampleFile(), true, CALLER);
    expect(res.issues).toEqual([]);
    expect(res.summary.rows).toEqual({ total: 3, valid: 3, updated: 0, failed: 0 });
    expect(res.summary.services).toEqual({ total: 1, valid: 1, updated: 0, failed: 0 });
    expect(h.writeService.attachSourceTables).not.toHaveBeenCalled();
  });

  it('puts the terms on the active version (no new version), keeping the existing table and adding the new one', async () => {
    const h = harness();
    const res = await h.service.import(await exampleFile(), false, CALLER);
    expect(res.summary.services.updated).toBe(1);
    expect(res.source_tables[0]).toMatchObject({ status: 'updated', id: 7, version_no: 1 });
    expect(h.writeService.attachSourceTables).toHaveBeenCalledTimes(1);
    const body = bodyOf(h);
    expect(body.source_tables).toHaveLength(2);
    expect(body.source_tables[0]).toMatchObject({ id: 500, name: 'OWN_TABLE', terms: [{ id: 900, code: 'OLD_COL' }] });
    expect(body.source_tables[1].id).toBeUndefined();
    expect(body.source_tables[1].terms.map((t: any) => [t.code, t.is_required, t.logical_term_id])).toEqual([
      ['CIF_NO', true, 70],
      ['DOB', false, 71],
      ['FULL_NAME', true, null],
    ]);
  });

  it('appends terms to a table the service already uses, without a name conflict', async () => {
    const h = harness({ tables: [systemTable('OWN_TABLE', 500, [{ id: 900, code: 'OLD_COL' }])] });
    const file = await edit(await exampleFile(), (s) => {
      for (const r of [2, 3, 4]) s.getCell(`B${r}`).value = 'own_table';
    });
    const res = await h.service.import(file, false, CALLER);
    expect(errorsOf(res)).toEqual([]);
    // the table already exists: its stored description is kept, the file's one is flagged
    expect(warningsOf(res)).toEqual([`TABLE_DESCRIPTION_IGNORED@${col('table_description')}2`]);
    const body = bodyOf(h);
    expect(body.source_tables).toHaveLength(1);
    expect(body.source_tables[0].terms.map((t: any) => t.code)).toEqual(['OLD_COL', 'CIF_NO', 'DOB', 'FULL_NAME']);
  });

  it('reports by cell and applies nothing when one row of the service is bad', async () => {
    const h = harness({ tables: [systemTable('other_table', 600)] });
    const file = await edit(await exampleFile(), (s) => {
      s.getCell(2, colOf(LAYOUT, 'logical_code')).value = 'NO_SUCH_LOGICAL';
      s.getCell(4, colOf(LAYOUT, 'code')).value = 'dob';
    });
    const res = await h.service.import(file, false, CALLER);
    const at = (cell: string) => res.issues.filter((i) => `${i.column}${i.row}` === cell).map((i) => i.code);
    expect(at(`${letterOfKey(LAYOUT, 'logical_code')}2`)).toEqual(['LOGICAL_TERM_NOT_FOUND']);
    expect(at(`${letterOfKey(LAYOUT, 'code')}4`)).toEqual(['PHYSICAL_CODE_DUPLICATE']);
    expect(h.writeService.attachSourceTables).not.toHaveBeenCalled();
    expect(res.source_tables.map((e) => e.status)).toEqual(['failed', 'skipped', 'failed']);
  });

  it('a code already on the service is skipped (warning, not an error); unknown service and missing permission fail', async () => {
    const h = harness({ tables: [systemTable('C360_X', 600)] });
    const file = await edit(await exampleFile(), (s) => {
      s.getCell(2, colOf(LAYOUT, 'table_name')).value = 'C360_X';
      s.getCell(3, colOf(LAYOUT, 'table_name')).value = 'OWN_TABLE';
      s.getCell(3, colOf(LAYOUT, 'code')).value = 'old_col';
      s.getCell(4, colOf(LAYOUT, 'service_code')).value = 'NO_SUCH_SERVICE';
    });
    const res = await h.service.import(file, true, CALLER);
    const at = (cell: string) => res.issues.filter((i) => `${i.column}${i.row}` === cell).map((i) => i.code);
    // a table of the system the service does not use yet takes the row (no name conflict)
    expect(at(`${letterOfKey(LAYOUT, 'table_name')}2`)).toEqual([]);
    expect(at(`${letterOfKey(LAYOUT, 'code')}3`)).toEqual(['PHYSICAL_TERM_ALREADY_LINKED']);
    expect(res.issues.find((i) => i.code === 'PHYSICAL_TERM_ALREADY_LINKED')?.warning).toBe(true);
    expect(at(`${letterOfKey(LAYOUT, 'service_code')}4`)).toEqual(['SERVICE_NOT_FOUND']);

    const denied = await harness({ canUpdate: false }).service.import(await exampleFile(), true, CALLER);
    expect(denied.issues.map((i) => i.code)).toEqual(['PERMISSION_DENIED', 'PERMISSION_DENIED', 'PERMISSION_DENIED']);
  });

  it('table A with code X shared by two services, file lists X for both: no error; the one that has it is unchanged', async () => {
    const other: SourceTableService = {
      ...existingService(),
      id: 8,
      code: 'API_EDA_C360_8',
      activeVersionId: 80,
      tables: [],
    };
    // OLD_COL of OWN_TABLE is already on service 7; service 8 does not use the table yet
    const h = harness({
      services: [existingService(), other],
      tables: [systemTable('OWN_TABLE', 500, [{ id: 900, code: 'OLD_COL' }])],
    });
    const file = await edit(await exampleFile(), (s) => {
      for (const r of [2, 3]) {
        s.getCell(r, colOf(LAYOUT, 'table_name')).value = 'OWN_TABLE';
        s.getCell(r, colOf(LAYOUT, 'code')).value = 'OLD_COL';
      }
      s.getCell(3, colOf(LAYOUT, 'service_code')).value = 'API_EDA_C360_8';
      s.getRow(4).values = [];
    });
    const res = await h.service.import(file, false, CALLER);
    expect(errorsOf(res)).toEqual([]);
    expect(warningsOf(res)).toEqual(
      expect.arrayContaining([`PHYSICAL_TERM_ALREADY_LINKED@${col('code')}2`, `PHYSICAL_TERM_REUSED@${col('code')}3`]),
    );
    // service 7 already has OLD_COL: nothing written for it; service 8 links the same term
    const calls = h.writeService.attachSourceTables.mock.calls as unknown as Array<
      [number, Array<Record<string, any>>]
    >;
    expect(calls.map((c) => c[0])).toEqual([8]);
    expect((calls[0][1][0].terms as Array<Record<string, unknown>>).map((t) => [t.id, t.code])).toEqual([
      [900, 'OLD_COL'],
    ]);
    expect(res.source_tables.map((e) => e.status)).toEqual(['valid', 'updated']);
  });

  it('uses a table of another service: a code already there picks that term as stored, a new code creates one', async () => {
    const h = harness({ tables: [systemTable('C360_X', 600, [{ id: 950, code: 'CIF_NO' }])] });
    const file = await edit(await exampleFile(), (s) => {
      for (const r of [2, 3, 4]) s.getCell(r, colOf(LAYOUT, 'table_name')).value = 'c360_x';
    });
    const res = await h.service.import(file, false, CALLER);
    // the reuse is reported as a warning on the code cell; the service is still written
    expect(errorsOf(res)).toEqual([]);
    const reused = warningsOf(res).filter((w) => w.endsWith('2'));
    expect(reused).toEqual(
      expect.arrayContaining([
        `TABLE_DESCRIPTION_IGNORED@${col('table_description')}2`,
        `PHYSICAL_TERM_REUSED@${col('code')}2`,
        `PHYSICAL_TERM_FIELD_IGNORED@${col('technical_description')}2`,
      ]),
    );
    // the stored term is kept as is (the file's columns are not applied)
    const body = bodyOf(h);
    expect(body.source_tables[1]).toMatchObject({ id: 600, name: 'C360_X', description: 'sys' });
    const terms = body.source_tables[1].terms as Array<Record<string, unknown>>;
    expect(terms.map((t) => [t.id, t.code, t.technical_description])).toEqual([
      [950, 'CIF_NO', 'stored'],
      [undefined, 'DOB', expect.any(String)],
      [undefined, 'FULL_NAME', expect.any(String)],
    ]);
  });

  it('one NEW table on two services of the file: the first creates it, the second uses it and shares its codes', async () => {
    const other: SourceTableService = { ...existingService(), id: 8, code: 'API_EDA_C360_8', activeVersionId: 80 };
    const h = harness({ services: [existingService(), other] });
    // Check time: the table does not exist; when the second service is written, the first one has created it.
    h.lookup.tables
      .mockImplementationOnce(() => Promise.resolve(new Map<string, ExistingSourceTable>()))
      .mockImplementationOnce(() => Promise.resolve(new Map<string, ExistingSourceTable>()))
      .mockImplementationOnce(() =>
        Promise.resolve(new Map([['c360_new', systemTable('C360_NEW', 700, [{ id: 970, code: 'CIF_NO' }])]])),
      );
    const file = await edit(await exampleFile(), (s) => {
      for (const r of [2, 3, 4]) s.getCell(r, colOf(LAYOUT, 'table_name')).value = 'C360_NEW';
      s.getCell(4, colOf(LAYOUT, 'service_code')).value = 'API_EDA_C360_8';
      s.getCell(4, colOf(LAYOUT, 'code')).value = 'cif_no';
    });
    const res = await h.service.import(file, false, CALLER);
    expect(errorsOf(res)).toEqual([]);
    // row 4 repeats a code first declared on row 2: it shares that term, its differing cells are flagged
    expect(warningsOf(res)).toEqual(
      expect.arrayContaining([`PHYSICAL_TERM_FIELD_IGNORED@${col('technical_description')}4`]),
    );
    expect(res.summary.services).toMatchObject({ total: 2, updated: 2 });
    const calls = h.writeService.attachSourceTables.mock.calls as unknown as Array<
      [number, Array<Record<string, any>>]
    >;
    const first = calls.find((c) => c[0] === 7)?.[1] ?? [];
    const second = calls.find((c) => c[0] === 8)?.[1] ?? [];
    // first service: a new table (no id) with its codes
    expect(first[1]).toMatchObject({ name: 'C360_NEW' });
    expect(first[1].id).toBeUndefined();
    // second service: the table just created, and CIF_NO picked as stored (shared, not created again)
    expect(second[1]).toMatchObject({ id: 700, name: 'C360_NEW' });
    expect((second[1].terms as Array<Record<string, unknown>>).map((t) => [t.id, t.code])).toEqual([[970, 'CIF_NO']]);
  });

  it('EXISTING table, a new code on two services of the file: the second one shares the term the first created', async () => {
    const other: SourceTableService = { ...existingService(), id: 8, code: 'API_EDA_C360_8', activeVersionId: 80 };
    const h = harness({ services: [existingService(), other] });
    const table = systemTable('C360_X', 600);
    h.lookup.tables
      .mockImplementationOnce(() => Promise.resolve(new Map([['c360_x', table]])))
      .mockImplementationOnce(() => Promise.resolve(new Map([['c360_x', table]])))
      .mockImplementationOnce(() =>
        Promise.resolve(new Map([['c360_x', systemTable('C360_X', 600, [{ id: 980, code: 'DOB' }])]])),
      );
    const file = await edit(await exampleFile(), (s) => {
      for (const r of [2, 3, 4]) s.getCell(r, colOf(LAYOUT, 'table_name')).value = 'C360_X';
      s.getCell(4, colOf(LAYOUT, 'service_code')).value = 'API_EDA_C360_8';
      s.getCell(4, colOf(LAYOUT, 'code')).value = 'dob';
    });
    const res = await h.service.import(file, false, CALLER);
    expect(errorsOf(res)).toEqual([]);
    // row 4 repeats a code first declared on row 2: it shares that term, its differing cells are flagged
    expect(warningsOf(res)).toEqual(
      expect.arrayContaining([`PHYSICAL_TERM_FIELD_IGNORED@${col('technical_description')}4`]),
    );
    expect(res.summary.services).toMatchObject({ total: 2, updated: 2 });
    const calls = h.writeService.attachSourceTables.mock.calls as unknown as Array<
      [number, Array<Record<string, any>>]
    >;
    const second = calls.find((c) => c[0] === 8)?.[1] ?? [];
    expect(second[1]).toMatchObject({ id: 600, name: 'C360_X' });
    expect((second[1].terms as Array<Record<string, unknown>>).map((t) => [t.id, t.code])).toEqual([[980, 'DOB']]);
  });

  it('a new code repeated in the file takes the values of its FIRST row, whichever service is written first', async () => {
    const other: SourceTableService = { ...existingService(), id: 8, code: 'API_EDA_C360_8', activeVersionId: 80 };
    const h = harness({ services: [existingService(), other] });
    let firstDescription = '';
    const file = await edit(await exampleFile(), (s) => {
      for (const r of [2, 3, 4]) s.getCell(r, colOf(LAYOUT, 'table_name')).value = 'C360_NEW';
      // service 8 appears first (row 2), so it is written first; the code X is first declared on row 3 (service 7)
      s.getCell(2, colOf(LAYOUT, 'service_code')).value = 'API_EDA_C360_8';
      s.getCell(3, colOf(LAYOUT, 'code')).value = 'X_COL';
      s.getCell(4, colOf(LAYOUT, 'service_code')).value = 'API_EDA_C360_8';
      s.getCell(4, colOf(LAYOUT, 'code')).value = 'x_col';
      s.getCell(4, colOf(LAYOUT, 'technical_description')).value = 'other description';
      firstDescription = cellText(s.getCell(3, colOf(LAYOUT, 'technical_description')).value);
    });
    const res = await h.service.import(file, false, CALLER);
    expect(errorsOf(res)).toEqual([]);
    expect(warningsOf(res)).toContain(`PHYSICAL_TERM_FIELD_IGNORED@${col('technical_description')}4`);
    const calls = h.writeService.attachSourceTables.mock.calls as unknown as Array<
      [number, Array<Record<string, any>>]
    >;
    expect(calls[0][0]).toBe(8);
    const created = (calls[0][1][1].terms as Array<Record<string, unknown>>).find((t) => t.code === 'x_col');
    expect(created).toMatchObject({ technical_description: firstDescription });
  });

  it('rejects a code whose term in the table is inactive', async () => {
    const h = harness({ tables: [systemTable('C360_X', 600, [{ id: 950, code: 'CIF_NO', status: 'inactive' }])] });
    const file = await edit(await exampleFile(), (s) => {
      for (const r of [2, 3, 4]) s.getCell(r, colOf(LAYOUT, 'table_name')).value = 'c360_x';
    });
    const res = await h.service.import(file, false, CALLER);
    expect(errorsOf(res)).toEqual(['PHYSICAL_TERM_INACTIVE']);
    expect(h.writeService.attachSourceTables).not.toHaveBeenCalled();
  });

  it('a failing update marks the service rows and does not throw', async () => {
    const h = harness();
    h.writeService.attachSourceTables.mockImplementationOnce(() =>
      Promise.reject(new ConflictException('SOURCE_TABLE_NAME_EXISTS')),
    );
    const res = await h.service.import(await exampleFile(), false, CALLER);
    expect(res.summary.services).toEqual({ total: 1, valid: 0, updated: 0, failed: 1 });
    expect(res.issues[0]).toMatchObject({ code: 'UPDATE_FAILED', message: 'SOURCE_TABLE_NAME_EXISTS' });
    const out = new ExcelJS.Workbook();
    await out.xlsx.load(Buffer.from(res.result_file.content_base64, 'base64') as unknown as ArrayBuffer);
    expect(cellText(out.getWorksheet(SHEET).getCell(1, 10).value)).toBe('Kết quả');
  });
});
