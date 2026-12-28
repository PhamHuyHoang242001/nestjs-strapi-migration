import { Module } from '@modules/databases/module.entity';
import { Injectable } from '@nestjs/common';
import { Seeder } from 'nestjs-seeder';
import { DataSource } from 'typeorm';
import { dataModules } from './module-seed-data';

@Injectable()
export class ModuleSeeder implements Seeder {
  constructor(private connection: DataSource) {}

  private dataRef: number[] = [];

  /** Inserts the modules whose code does not exist yet. Existing rows are left as they are. */
  async seed(): Promise<void> {
    const tableName = this.connection.getMetadata(Module).tableName;
    const rows = await this.connection.query<{ id: number; code: string; mpath: string }[]>(
      `SELECT id, code, mpath FROM ${tableName} WHERE code IS NOT NULL AND deleted_at IS NULL`,
    );
    const byCode = new Map(rows.map((row) => [row.code, row]));

    for (const item of dataModules) {
      if (byCode.has(item.code)) continue;
      const parent = item.parent_code ? byCode.get(item.parent_code) : null;
      const [inserted] = await this.connection.query<{ id: number }[]>(
        `INSERT INTO ${tableName} (code, path, name, table_name, is_active, "parentId", created_at, updated_at)
         VALUES ($1, $2, $3, $4, true, $5, NOW(), NOW()) RETURNING id`,
        [item.code, `/${item.code}`, item.name, item.table_name, parent?.id ?? null],
      );
      // TypeORM materialized path format: "parentId.childId."
      const mpath = `${parent?.mpath ?? ''}${inserted.id}.`;
      await this.connection.query(`UPDATE ${tableName} SET mpath = $1 WHERE id = $2`, [mpath, inserted.id]);
      byCode.set(item.code, { id: inserted.id, code: item.code, mpath });
      this.dataRef.push(inserted.id);
    }
  }

  async drop(): Promise<void> {
    if (!this.dataRef.length) return;
    await this.connection
      .createQueryBuilder()
      .delete()
      .from(Module)
      .where('"id" IN (:...ids)', { ids: this.dataRef })
      .execute();
  }
}
