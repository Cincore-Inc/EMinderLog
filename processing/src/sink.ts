import { createClient, type ClickHouseClient } from "@clickhouse/client";
import type { ProcessingConfig } from "./config.js";
import type { LogRow } from "./types.js";

export class ClickHouseSink {
  private readonly client: ClickHouseClient;

  constructor(private readonly config: ProcessingConfig) {
    this.client = createClient({
      url: config.clickhouse.url,
      database: config.clickhouse.database,
      username: config.clickhouse.username,
      password: config.clickhouse.password
    });
  }

  async close(): Promise<void> {
    await this.client.close();
  }

  async insertRows(rows: LogRow[]): Promise<void> {
    if (rows.length === 0) return;
    if (this.config.dryRun) return;
    await this.client.insert({
      table: "log_analysis",
      values: rows,
      format: "JSONEachRow"
    });
  }
}
