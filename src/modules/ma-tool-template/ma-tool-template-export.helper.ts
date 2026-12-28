import * as ExcelJS from 'exceljs';
import { TemplateView } from './ma-tool-template-loader.service';

const VALIDATED_ROWS = 1000;
// Excel limits: a sheet name and the list of a dropdown
const MAX_SHEET_NAME = 31;
const MAX_LIST_LENGTH = 255;

// Excel refuses some characters in a sheet name, long names and two names that differ only in case
export function toSheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[*?:\\/[\]]/g, ' ').replace(/^'+|'+$/g, '').trim() || 'Sheet';
  let candidate = base.slice(0, MAX_SHEET_NAME);
  for (let n = 2; used.has(candidate.toLowerCase()); n++) {
    const suffix = ` ${n}`;
    candidate = base.slice(0, MAX_SHEET_NAME - suffix.length) + suffix;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

// Dropdown for a column with an "in list" rule; null when Excel could not hold the list
export function toListValidation(rules: Array<{ rule_value: any }>): ExcelJS.DataValidation | null {
  const values = rules.find((rule) => Array.isArray(rule.rule_value?.enum))?.rule_value.enum as unknown[] | undefined;
  if (!values?.length) return null;
  const list = values.join(',').replace(/"/g, '""');
  if (list.length > MAX_LIST_LENGTH) return null;
  return {
    type: 'list',
    allowBlank: true,
    formulae: [`"${list}"`],
    promptTitle: 'Chọn giá trị',
    prompt: 'Vui lòng chọn một giá trị từ danh sách',
  };
}

// Empty workbook users fill in: one sheet per template sheet, headers only
export async function buildTemplateWorkbook(sheets: TemplateView['sheet_templates']): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const used = new Set<string>();
  for (const sheet of sheets) {
    const worksheet = workbook.addWorksheet(toSheetName(sheet.name, used));
    worksheet.columns = sheet.sheet_columns.map((column) => ({ header: column.name, key: column.name }));
    sheet.sheet_columns.forEach((column, index) => {
      const validation = toListValidation(column.validation_rules);
      if (!validation) return;
      for (let row = 2; row <= VALIDATED_ROWS + 1; row++) worksheet.getCell(row, index + 1).dataValidation = validation;
    });
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
