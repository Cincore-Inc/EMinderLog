import { createClient, type ClickHouseClient } from "@clickhouse/client";
import { createConnection } from "mysql2/promise";
import type { InitConfig } from "./config.js";

export function createClickHouse(config: InitConfig): ClickHouseClient {
  return createClient({
    url: config.clickhouse.url,
    database: config.clickhouse.database,
    username: config.clickhouse.username,
    password: config.clickhouse.password
  });
}

export async function executeClickHouse(
  client: ClickHouseClient,
  sql: string,
  dryRun: boolean
): Promise<void> {
  if (dryRun) {
    console.log(sql.trim());
    return;
  }
  await client.command({ query: sql });
}

export async function executeMysql(config: InitConfig, sql: string): Promise<void> {
  if (config.dryRun) {
    console.log(sql.trim());
    return;
  }

  const connection = await createConnection({
    uri: config.mysql.uri,
    user: config.mysql.username,
    password: config.mysql.password,
    database: config.mysql.database,
    multipleStatements: true
  });
  try {
    await connection.query(sql);
  } finally {
    await connection.end();
  }
}
