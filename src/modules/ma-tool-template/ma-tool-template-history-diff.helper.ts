// The history screen shows only what changed inside the sheets, not both full copies.

type Dict = Record<string, any>;
interface Diff {
  old: Dict[];
  new: Dict[];
}

const COLUMN_FIELDS = ['type', 'order', 'is_require', 'is_unique', 'is_composite_unique'];

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const isDict = (value: unknown): value is Dict => !!value && typeof value === 'object' && !Array.isArray(value);

const pickPresent = (source: Dict, fields: string[]): Dict =>
  Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]));

const changedFields = (before: Dict, after: Dict, fields: string[]) =>
  fields.filter((field) => !isSame(before[field], after[field]));

// Pairs two lists by key: only in `before`, only in `after`, or in both
function pair(before: Dict[], after: Dict[], keyOf: (item: Dict) => string) {
  const oldMap = new Map(before.map((item) => [keyOf(item), item]));
  const newMap = new Map(after.map((item) => [keyOf(item), item]));
  return {
    removed: [...oldMap].filter(([key]) => !newMap.has(key)).map(([, item]) => item),
    added: [...newMap].filter(([key]) => !oldMap.has(key)).map(([, item]) => item),
    kept: [...oldMap].filter(([key]) => newMap.has(key)).map(([key, item]) => [item, newMap.get(key)]),
  };
}

const ruleKey = (rule: Dict) => {
  const config = rule.validation_rule_config ?? {};
  return String(config.name ?? config.id ?? config.key ?? 'unknown');
};

function diffRules(before: Dict[], after: Dict[]): Diff {
  const { removed, added, kept } = pair(before, after, ruleKey);
  const diff: Diff = { old: [...removed], new: [] };
  for (const [oldRule, newRule] of kept) {
    const oldPart: Dict = {};
    const newPart: Dict = {};
    for (const field of ['rule_value', 'validation_rule_config']) {
      const [a, b] = [oldRule[field], newRule[field]];
      if (isSame(a, b)) continue;
      if (isDict(a) || isDict(b)) {
        const [x, y] = [isDict(a) ? a : {}, isDict(b) ? b : {}];
        const fields = changedFields(x, y, [...new Set([...Object.keys(x), ...Object.keys(y)])]);
        const [xPart, yPart] = [pickPresent(x, fields), pickPresent(y, fields)];
        if (Object.keys(xPart).length) oldPart[field] = xPart;
        if (Object.keys(yPart).length) newPart[field] = yPart;
      } else {
        oldPart[field] = a;
        newPart[field] = b;
      }
    }
    if (Object.keys(oldPart).length) diff.old.push(oldPart);
    if (Object.keys(newPart).length) diff.new.push(newPart);
  }
  diff.new.push(...added);
  return diff;
}

const wholeColumn = (column: Dict): Dict => pickPresent(column, ['name', ...COLUMN_FIELDS, 'validation_rules']);

function diffColumns(before: Dict[], after: Dict[]): Diff {
  const { removed, added, kept } = pair(before, after, (column) => column.name);
  const diff: Diff = { old: removed.map(wholeColumn), new: [] };
  for (const [oldColumn, newColumn] of kept) {
    const fields = changedFields(oldColumn, newColumn, COLUMN_FIELDS);
    const rules = diffRules(oldColumn.validation_rules ?? [], newColumn.validation_rules ?? []);
    const oldPart = pickPresent(oldColumn, fields);
    const newPart = pickPresent(newColumn, fields);
    if (rules.old.length) oldPart.validation_rules = rules.old;
    if (rules.new.length) newPart.validation_rules = rules.new;
    if (Object.keys(oldPart).length) diff.old.push({ name: oldColumn.name, ...oldPart });
    if (Object.keys(newPart).length) diff.new.push({ name: newColumn.name, ...newPart });
  }
  diff.new.push(...added.map(wholeColumn));
  return diff;
}

const wholeSheet = (sheet: Dict): Dict => ({
  ...pickPresent(sheet, ['name', 'order']),
  sheet_columns: (sheet.sheet_columns ?? []).map((column: Dict) => pickPresent(column, ['name', 'validation_rules'])),
});

export function diffSheets(before: Dict[], after: Dict[]): Diff {
  const { removed, added, kept } = pair(before, after, (sheet) => sheet.name);
  const diff: Diff = { old: removed.map(wholeSheet), new: [] };
  for (const [oldSheet, newSheet] of kept) {
    const fields = changedFields(oldSheet, newSheet, ['order']);
    const columns = diffColumns(oldSheet.sheet_columns ?? [], newSheet.sheet_columns ?? []);
    const oldPart = pickPresent(oldSheet, fields);
    const newPart = pickPresent(newSheet, fields);
    if (columns.old.length) oldPart.sheet_columns = columns.old;
    if (columns.new.length) newPart.sheet_columns = columns.new;
    if (Object.keys(oldPart).length) diff.old.push({ name: oldSheet.name, ...oldPart });
    if (Object.keys(newPart).length) diff.new.push({ name: newSheet.name, ...newPart });
  }
  diff.new.push(...added.map(wholeSheet));
  return diff;
}

export function formatChangeLog(changeLog: Dict | null | undefined): Dict {
  if (!changeLog?.change_description?.includes?.('sheet_templates')) return { ...(changeLog ?? {}) };
  const { old_data: oldData = {}, new_data: newData = {} } = changeLog;
  const listOf = (data: Dict) => (Array.isArray(data?.sheet_templates) ? data.sheet_templates : []);
  const diff = diffSheets(listOf(oldData), listOf(newData));
  return {
    ...changeLog,
    old_data: { ...oldData, sheet_templates: diff.old },
    new_data: { ...newData, sheet_templates: diff.new },
  };
}
