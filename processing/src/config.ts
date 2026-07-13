export type ProcessingConfig = {
  dryRun: boolean;
  disableKafka: boolean;
  disableRedis: boolean;
  sampleMessage?: string;
  projectSettingFile?: string;
  batchSize: number;
  kafka: {
    brokers: string[];
    clientId: string;
    topic: string;
    groupId: string;
    fromBeginning: boolean;
  };
  clickhouse: {
    url: string;
    database: string;
    username: string;
    password: string;
  };
  redis: {
    socket: { host: string; port: number };
    password?: string;
    database: number;
  };
};

function boolEnv(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function intEnv(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeClickHouse(input: string): { url: string; database?: string } {
  if (input.startsWith("jdbc:clickhouse://")) {
    const raw = input.slice("jdbc:clickhouse://".length);
    const slash = raw.indexOf("/");
    const authority = slash === -1 ? raw : raw.slice(0, slash);
    const database = slash === -1 ? undefined : raw.slice(slash + 1).split("?")[0];
    return { url: `http://${authority}`, database: database || undefined };
  }

  try {
    const parsed = new URL(input);
    const database = parsed.pathname.replace(/^\/+/, "") || undefined;
    parsed.pathname = "";
    parsed.search = "";
    parsed.hash = "";
    return { url: parsed.toString().replace(/\/$/, ""), database };
  } catch {
    return { url: input };
  }
}

const clickhouse = normalizeClickHouse(process.env.CLICKHOUSE_URL ?? "jdbc:clickhouse://localhost:8123/default");

export const config: ProcessingConfig = {
  dryRun: boolEnv(process.env.PROCESSING_DRY_RUN, false),
  disableKafka: boolEnv(process.env.PROCESSING_DISABLE_KAFKA, false),
  disableRedis: boolEnv(process.env.PROCESSING_DISABLE_REDIS, false),
  sampleMessage: process.env.PROCESSING_SAMPLE_MESSAGE || undefined,
  projectSettingFile: process.env.PROCESSING_PROJECT_SETTING_FILE || undefined,
  batchSize: intEnv(process.env.PROCESSING_BATCH_SIZE, 1000),
  kafka: {
    brokers: (process.env.KAFKA_BOOTSTRAP_SERVERS ?? "localhost:9092").split(",").map((item) => item.trim()).filter(Boolean),
    clientId: process.env.KAFKA_CLIENT_ID ?? "eminderlog-processing",
    topic: process.env.KAFKA_TOPIC ?? "eminderlog",
    groupId: process.env.KAFKA_GROUP_ID ?? "eminderlog-group",
    fromBeginning: boolEnv(process.env.KAFKA_FROM_BEGINNING, true)
  },
  clickhouse: {
    url: clickhouse.url,
    database: process.env.CLICKHOUSE_DATABASE ?? clickhouse.database ?? "default",
    username: process.env.CLICKHOUSE_USERNAME ?? "default",
    password: process.env.CLICKHOUSE_PASSWORD ?? ""
  },
  redis: {
    socket: {
      host: process.env.REDIS_HOST ?? "localhost",
      port: intEnv(process.env.REDIS_PORT, 6379)
    },
    password: process.env.REDIS_PASSWORD || undefined,
    database: intEnv(process.env.REDIS_DATABASE, 0)
  }
};
