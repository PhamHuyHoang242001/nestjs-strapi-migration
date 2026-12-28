import { DB_HOST, DB_NAME, DB_PASSWORD, DB_PORT, DB_USERNAME } from '@configuration/env.config';
import { DataSource } from 'typeorm';
import { getOrmConfig } from './datasource';

export interface SourceConnection {
  db_host: string;
  db_port: string;
  db_username: string;
  db_name: string;
  db_password: string;
}

export interface TableCopy {
  table: string;
  // Destination columns; `select` must return a value under each of these names
  columns: string[];
  select: string;
  // Column of `select` that orders the pages; it must be unique
  orderBy?: string;
  // Extra condition on the row `x`, e.g. to skip links whose report was not copied
  where?: string;
  // update = a second run refreshes the rows; skip = rows already there are left alone
  onConflict?: 'update' | 'skip';
}

const PAGE_SIZE = 5000;

export async function withConnections(
  connection: SourceConnection,
  work: (source: DataSource, destination: DataSource) => Promise<void>,
): Promise<void> {
  const destination = new DataSource(
    getOrmConfig({ host: DB_HOST, port: DB_PORT, username: DB_USERNAME, password: DB_PASSWORD, db_name: DB_NAME }),
  );
  const source = new DataSource(
    getOrmConfig({
      host: connection.db_host,
      port: +connection.db_port,
      username: connection.db_username,
      password: connection.db_password,
      db_name: connection.db_name,
    }),
  );
  try {
    await destination.initialize();
    await source.initialize();
    await work(source, destination);
  } finally {
    if (source.isInitialized) await source.destroy();
    if (destination.isInitialized) await destination.destroy();
  }
}

// Stops before the first write when the source is not the database we expect
export async function assertTablesExist(source: DataSource, tables: string[]): Promise<void> {
  const rows: { name: string }[] = await source.query(
    `SELECT t.name FROM unnest($1::text[]) AS t(name) WHERE to_regclass(t.name) IS NULL`,
    [tables],
  );
  if (rows.length) throw new Error(`Source database has no table: ${rows.map((row) => row.name).join(', ')}`);
}

export async function forEachPage<T>(
  source: DataSource,
  select: string,
  orderBy: string,
  handle: (rows: T[]) => Promise<void>,
): Promise<number> {
  let count = 0;
  for (;;) {
    const rows: T[] = await source.query(`SELECT * FROM (${select}) s ORDER BY ${orderBy} LIMIT $1 OFFSET $2`, [
      PAGE_SIZE,
      count,
    ]);
    if (rows.length) await handle(rows);
    count += rows.length;
    if (rows.length < PAGE_SIZE) return count;
  }
}

export async function copyTable(source: DataSource, destination: DataSource, copy: TableCopy): Promise<void> {
  const types = await getColumnTypes(destination, copy.table);
  const missing = copy.columns.filter((column) => !types.has(column));
  if (missing.length) throw new Error(`${copy.table} has no column: ${missing.join(', ')}. Run the migrations first.`);

  const names = copy.columns.map((column) => `"${column}"`).join(', ');
  const updates = copy.columns.filter((column) => column !== 'id').map((column) => `"${column}" = EXCLUDED."${column}"`);
  const conflict = copy.onConflict === 'skip' ? 'DO NOTHING' : `(id) DO UPDATE SET ${updates.join(', ')}`;
  const count = await forEachPage(source, copy.select, copy.orderBy ?? 'id', async (rows) => {
    await destination.query(
      `INSERT INTO ${copy.table} (${names})
       SELECT ${copy.columns.map((column) => `x."${column}"`).join(', ')}
       FROM json_to_recordset($1::json) AS x(${copy.columns.map((c) => `"${c}" ${types.get(c)}`).join(', ')})
       ${copy.where ? `WHERE ${copy.where}` : ''}
       ON CONFLICT ${conflict}`,
      [JSON.stringify(rows)],
    );
  });
  if (copy.columns.includes('id')) {
    await destination.query(
      `SELECT setval(pg_get_serial_sequence($1, 'id'), COALESCE((SELECT MAX(id) FROM ${copy.table}), 1))`,
      [copy.table],
    );
  }
  console.log(`  [${copy.table}] read ${count} rows`);
}

// Typing the JSON with the destination's own types also covers enum columns.
// Dates arrive as UTC text, so they are read with a zone and then stored in the session's zone.
async function getColumnTypes(destination: DataSource, table: string): Promise<Map<string, string>> {
  const rows: { name: string; type: string }[] = await destination.query(
    `SELECT attname AS name, format_type(atttypid, atttypmod) AS type
     FROM pg_attribute WHERE attrelid = to_regclass($1) AND attnum > 0 AND NOT attisdropped`,
    [table],
  );
  return new Map(rows.map((row) => [row.name, row.type.startsWith('timestamp') ? 'timestamptz' : row.type]));
}
