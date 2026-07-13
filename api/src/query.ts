import { createClient } from "@clickhouse/client";
import type { ApiConfig } from "./config.js";

export type QueryRequest = {
  sql?: string;
  params?: Record<string, unknown>;
};

export async function runQuery(config: ApiConfig, request: QueryRequest): Promise<unknown[]> {
  const sql = request.sql?.trim();
  if (!sql) throw new Error("sql is required");
  if (!/^select\b/i.test(sql)) throw new Error("only SELECT queries are allowed");
  if (config.dryRun) return [];

  const client = createClient({
    url: config.clickhouse.url,
    database: config.clickhouse.database,
    username: config.clickhouse.username,
    password: config.clickhouse.password
  });
  try {
    const result = await client.query({
      query: sql,
      query_params: request.params,
      format: "JSONEachRow"
    });
    return await result.json<unknown[]>();
  } finally {
    await client.close();
  }
}
