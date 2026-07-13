import { createClient, type ClickHouseClient } from "@clickhouse/client";
import { Kafka, type Producer } from "kafkajs";
import type { AppConfig } from "./config.js";
import type { LogRow } from "./types.js";

export class Sinks {
  private readonly clickhouse: ClickHouseClient;
  private producer: Producer | undefined;

  constructor(private readonly config: AppConfig) {
    this.clickhouse = createClient({
      url: config.clickhouse.url,
      database: config.clickhouse.database,
      username: config.clickhouse.username,
      password: config.clickhouse.password
    });
  }

  async start(): Promise<void> {
    if (!this.config.dryRun && !this.config.enableSimpleVersion) {
      this.producer = new Kafka({
        clientId: this.config.kafka.clientId,
        brokers: this.config.kafka.brokers
      }).producer();
      await this.producer.connect();
    }
  }

  async stop(): Promise<void> {
    if (!this.config.dryRun && !this.config.enableSimpleVersion) {
      await this.producer?.disconnect();
    }
    await this.clickhouse.close();
  }

  async insertRows(rows: LogRow[]): Promise<void> {
    if (rows.length === 0) return;
    if (this.config.dryRun) return;
    await this.clickhouse.insert({
      table: "log_analysis",
      values: rows,
      format: "JSONEachRow"
    });
  }

  async sendKafka(message: string): Promise<void> {
    if (this.config.dryRun) return;
    if (!this.producer) {
      throw new Error("Kafka producer is not connected");
    }
    await this.producer.send({
      topic: this.config.kafka.topic,
      acks: 0,
      messages: [{ value: message }]
    });
  }
}
