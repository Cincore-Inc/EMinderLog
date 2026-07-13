export type AppConfig = {
  port: number;
  host: string;
  enableSimpleVersion: boolean;
  dryRun: boolean;
  disableRedis: boolean;
  requireProjectSetting: boolean;
  redis: {
    socket: {
      host: string;
      port: number;
    };
    password?: string;
    database: number;
  };
  kafka: {
    brokers: string[];
    clientId: string;
    topic: string;
  };
  clickhouse: {
    url: string;
    database: string;
    username: string;
    password: string;
  };
};

function boolEnv(value: string | undefined, fallback: boolean): boolean {
  if (value == null || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function intEnv(value: string | undefined, fallback: number): number {
  if (value == null || value === "") return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeClickHouse(input: string): { url: string; database?: string } {
  if (input.startsWith("jdbc:clickhouse://")) {
    const withoutJdbc = input.slice("jdbc:clickhouse://".length);
    const slash = withoutJdbc.indexOf("/");
    const authority = slash === -1 ? withoutJdbc : withoutJdbc.slice(0, slash);
    const database = slash === -1 ? undefined : withoutJdbc.slice(slash + 1).split("?")[0];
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

const clickhouse = normalizeClickHouse(
  process.env.CLICKHOUSE_URL ?? "jdbc:clickhouse://localhost:8123/default"
);

export const config: AppConfig = {
  port: intEnv(process.env.PORT, 8080),
  host: process.env.HOST ?? "0.0.0.0",
  enableSimpleVersion: boolEnv(process.env.RECEIVER_ENABLE_SIMPLE_VERSION, true),
  dryRun: boolEnv(process.env.RECEIVER_DRY_RUN, false),
  disableRedis: boolEnv(process.env.RECEIVER_DISABLE_REDIS, false),
  requireProjectSetting: boolEnv(process.env.RECEIVER_REQUIRE_PROJECT_SETTING, false),
  redis: {
    socket: {
      host: process.env.REDIS_HOST ?? "localhost",
      port: intEnv(process.env.REDIS_PORT, 6379)
    },
    password: process.env.REDIS_PASSWORD || undefined,
    database: intEnv(process.env.REDIS_DATABASE, 0)
  },
  kafka: {
    brokers: (process.env.KAFKA_BOOTSTRAP_SERVERS ?? "localhost:9092")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    clientId: process.env.KAFKA_CLIENT_ID ?? "eminderlog-receiver",
    topic: process.env.KAFKA_TOPIC ?? "eminderlog"
  },
  clickhouse: {
    url: clickhouse.url,
    database: process.env.CLICKHOUSE_DATABASE ?? clickhouse.database ?? "default",
    username: process.env.CLICKHOUSE_USERNAME ?? "default",
    password: process.env.CLICKHOUSE_PASSWORD ?? ""
  }
};
