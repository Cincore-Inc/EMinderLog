import { createPool, type Pool } from "mysql2/promise";
import type { ManageConfig } from "./config.js";

export type Db = {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string, params?: unknown[]): Promise<void>;
  close(): Promise<void>;
};

export function createDb(config: ManageConfig): Db {
  let pool: Pool | undefined;

  function getPool(): Pool {
    pool ??= createPool({
      uri: config.mysql.uri,
      user: config.mysql.username,
      password: config.mysql.password,
      database: config.mysql.database,
      waitForConnections: true,
      connectionLimit: 10,
      namedPlaceholders: false
    });
    return pool;
  }

  return {
    async query<T>(sql: string, params: unknown[] = []) {
      if (config.dryRun) return [];
      const [rows] = await getPool().query({ sql, values: params });
      return rows as T[];
    },
    async exec(sql: string, params: unknown[] = []) {
      if (config.dryRun) return;
      await getPool().execute({ sql, values: params });
    },
    async close() {
      await pool?.end();
    }
  };
}
