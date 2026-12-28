export const PREVIEW_ROWS = 50;
const MISSING_VALUE = 'Not available';

/** Splits one line of a `;` separated file. Quoted values may contain `;` and doubled quotes. */
export function splitCsvLine(line: string): string[] {
  const values: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (quoted && char === '"' && line[i + 1] === '"') {
      value += char;
      i++;
    } else if (char === '"' && (quoted || value === '')) {
      quoted = !quoted;
    } else if (char === ';' && !quoted) {
      values.push(value);
      value = '';
    } else {
      value += char;
    }
  }
  return [...values, value];
}

/** Sample rows as objects that hold exactly the columns described in the contract. */
export function buildPreview(lines: string[], metadata?: Record<string, any>): Record<string, string>[] {
  const columns: string[] = (metadata?.columns ?? []).map((column: { column_name: string }) => column.column_name);
  const [header = '', ...rows] = lines;
  const names = splitCsvLine(header.replace(/^\uFEFF/, ''));
  return rows.slice(0, PREVIEW_ROWS).map((row) => {
    const values = splitCsvLine(row);
    return Object.fromEntries(columns.map((name) => [name, values[names.indexOf(name)] || MISSING_VALUE]));
  });
}
