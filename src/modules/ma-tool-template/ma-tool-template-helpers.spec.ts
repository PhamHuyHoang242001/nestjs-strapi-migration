import { MaToolTemplateStatus as S } from '@common/enums/ma-tool.enums';
import * as ExcelJS from 'exceljs';
import { resolveChangeGroups } from './ma-tool-template-change-groups.helper';
import { buildTemplateWorkbook, toListValidation, toSheetName } from './ma-tool-template-export.helper';
import { formatTemplateDetail } from './ma-tool-template-format.helper';
import { diffSheets, formatChangeLog } from './ma-tool-template-history-diff.helper';
import {
  assertCreateRules,
  assertImagePath,
  assertPeopleRules,
  assertSheetRules,
  canMoveStatus,
  isDue,
  toSafeName,
} from './ma-tool-template-rules.helper';

const column = (extra: object = {}): any => ({ name: 'Amount', type: 'number', order: 1, ...extra });
const sheet = (extra: object = {}): any => ({ name: 'Main', order: 1, columns: [column()], ...extra });

describe('template rules', () => {
  it('allows only the known status moves', () => {
    const moves = Object.values(S).flatMap((from) =>
      Object.values(S)
        .filter((to) => canMoveStatus(from, to))
        .map((to) => `${from}>${to}`),
    );
    expect(moves.sort()).toEqual(
      [
        'draft>submit',
        'submit>approval',
        'submit>rejected',
        'approval>active',
        'active>inactive',
        'active>submit',
        'active>draft',
        'inactive>active',
        'rejected>draft',
        'rejected>submit',
      ].sort(),
    );
    expect(canMoveStatus(null, S.ACTIVE)).toBe(false);
  });

  it('compares start days, not hours', () => {
    const now = new Date(2026, 5, 10, 8);
    expect(isDue(new Date(2026, 5, 10, 23), now)).toBe(true);
    expect(isDue(new Date(2026, 5, 9), now)).toBe(true);
    expect(isDue(new Date(2026, 5, 11), now)).toBe(false);
  });

  it('checks names, image paths and people', () => {
    expect(toSafeName('  Sales_2026 ')).toBe('Sales_2026');
    expect(() => toSafeName('Sales/2026')).toThrow('Invalid name');
    expect(() => assertImagePath('https://x.test/a.png')).toThrow('Invalid imageUrl');
    expect(() => assertImagePath('/uploads/a.png')).not.toThrow();
    expect(() => assertPeopleRules([], [1])).toThrow('Invalid uploaderIds');
    expect(() => assertPeopleRules([1], [])).toThrow('Invalid approverIds');
    expect(() => assertPeopleRules([1, 2], [2])).toThrow('must not contain duplicate');
    expect(() => assertPeopleRules([1], [2])).not.toThrow();
  });

  it.each([
    ['no sheets', [], 'Invalid sheets'],
    ['same sheet name', [sheet(), sheet({ order: 2 })], 'sheet name is duplicated'],
    ['same sheet order', [sheet(), sheet({ name: 'Two' })], 'sheet order is duplicated'],
    ['no columns', [sheet({ columns: [] })], 'columns of sheet'],
    ['same column name', [sheet({ columns: [column(), column({ name: 'AMOUNT', order: 2 })] })], 'column name is'],
    ['same column order', [sheet({ columns: [column(), column({ name: 'B' })] })], 'column order is'],
    ['no column type', [sheet({ columns: [column({ type: undefined })] })], 'type of column'],
  ])('refuses sheets with %s', (_name, sheets: any, message) => {
    expect(() => assertSheetRules(sheets)).toThrow(message);
  });

  it('creates only drafts or submitted templates', () => {
    const dto: any = { name: 'A', uploaderIds: [1], approverIds: [2], sheets: [sheet()] };
    expect(() => assertCreateRules(dto)).not.toThrow();
    expect(() => assertCreateRules({ ...dto, status: S.ACTIVE })).toThrow('Invalid status');
  });
});

describe('change groups of a submit', () => {
  const log = (from: S, to: S, fields: string[]) => ({
    change_description: fields,
    old_data: { template_status: from },
    new_data: { template_status: to },
  });

  it('adds what changed since the active template went back to draft', () => {
    const logs = [
      log(S.SUBMIT, S.ACTIVE, ['template_status']),
      log(S.ACTIVE, S.DRAFT, ['template_status', 'sheet_templates']),
      { change_description: ['uploaders'], old_data: {}, new_data: {} },
    ];
    expect(resolveChangeGroups(logs, ['description', 'version'])).toEqual([
      'sheet',
      'document_approver_uploader',
      'other',
    ]);
  });

  it('forgets a draft period that ended with an activation', () => {
    const logs = [log(S.ACTIVE, S.DRAFT, ['sheet_templates']), log(S.SUBMIT, S.ACTIVE, ['template_status'])];
    expect(resolveChangeGroups(logs, ['template_status'])).toEqual([]);
    expect(resolveChangeGroups([], ['approvers'])).toEqual(['document_approver_uploader']);
  });
});

describe('history diff', () => {
  const config = { id: 1, name: 'max' };
  const stored = (extra: object = {}) => ({ name: 'Amount', type: 'number', order: 1, validation_rules: [], ...extra });
  const wrap = (columns: object[], extra: object = {}) => ({
    id: 1,
    name: 'Main',
    order: 1,
    sheet_columns: columns,
    ...extra,
  });

  it('ignores new ids when nothing else changed', () => {
    const diff = diffSheets([wrap([stored({ id: 1 })])], [wrap([stored({ id: 7 })], { id: 5 })]);
    expect(diff).toEqual({ old: [], new: [] });
  });

  it('keeps only the changed parts of columns and rules', () => {
    const rule = (value: object) => ({ rule_value: value, validation_rule_config: config });
    const before = [wrap([stored({ validation_rules: [rule({ max: 1 })] }), stored({ name: 'Gone' })])];
    const after = [wrap([stored({ type: 'text', validation_rules: [rule({ max: 2 })] }), stored({ name: 'New' })])];
    const diff = diffSheets(before, after);
    expect(diff.old[0].sheet_columns).toEqual([
      expect.objectContaining({ name: 'Gone', type: 'number' }),
      { name: 'Amount', type: 'number', validation_rules: [{ rule_value: { max: 1 } }] },
    ]);
    expect(diff.new[0].sheet_columns).toEqual([
      { name: 'Amount', type: 'text', validation_rules: [{ rule_value: { max: 2 } }] },
      expect.objectContaining({ name: 'New' }),
    ]);
  });

  it('leaves logs without sheets alone and survives missing sides', () => {
    const plain = { change_description: ['name'], old_data: { name: 'a' }, new_data: { name: 'b' } };
    expect(formatChangeLog(plain)).toEqual(plain);
    expect(formatChangeLog(null)).toEqual({});
    const log = { change_description: ['sheet_templates'], old_data: null, new_data: { sheet_templates: [wrap([])] } };
    expect(formatChangeLog(log).new_data.sheet_templates).toHaveLength(1);
  });
});

describe('detail format and workbook', () => {
  const rule = { id: 5, rule_value: { enum: ['A', 'B'] }, validation_rule_config: { id: 8, key: 'in_list' } };
  const kind = { id: 2, name: 'Kind', type: 'text', order: 1, validation_rules: [rule] };
  const sheets: any = [{ id: 1, name: 'Main', order: 1, sheet_columns: [kind] }];

  it('renames sheet columns and rules for the web app', () => {
    const detail = formatTemplateDetail({ sheet_templates: sheets, template_updated_by: null } as any);
    expect(detail.sheet_templates[0].columns[0].validation_rules[0]).toMatchObject({
      id: 5,
      value: { enum: ['A', 'B'] },
      config_id: 8,
      key: 'in_list',
    });
  });

  it('writes headers and a dropdown Excel can read back', async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load((await buildTemplateWorkbook(sheets)) as any);
    const worksheet = workbook.getWorksheet('Main');
    expect(worksheet.getCell('A1').value).toBe('Kind');
    expect(worksheet.getCell('A2').dataValidation.formulae).toEqual(['"A,B"']);
    expect(worksheet.getCell('A1001').dataValidation.type).toBe('list');
  });

  it('stays inside the limits of Excel', () => {
    const used = new Set<string>();
    expect(toSheetName('a/b', used)).toBe('a b');
    expect(toSheetName('A:B', used)).toBe('A B 2');
    expect(toSheetName('x'.repeat(40), used)).toHaveLength(31);
    expect(toListValidation([{ rule_value: { enum: ['x'.repeat(300)] } }])).toBeNull();
    expect(toListValidation([{ rule_value: { max: 1 } }])).toBeNull();
  });
});
