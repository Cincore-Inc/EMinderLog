import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type InitConfig = {
  resourcePath: string;
  logDb: string;
  eventSessionAcrossDay: number;
  dryRun: boolean;
  clickhouse: {
    url: string;
    database: string;
    username: string;
    password: string;
  };
  mysql: {
    uri: string;
    username?: string;
    password?: string;
    database?: string;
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

export const config: InitConfig = {
  resourcePath: resolve(process.env.INIT_RESOURCE_PATH ?? fileURLToPath(new URL("..", import.meta.url))),
  logDb: process.env.ANALYTICS_LOG_DB ?? "analytics",
  eventSessionAcrossDay: intEnv(process.env.INIT_EVENT_SESSION_ACROSS_DAY, 2),
  dryRun: boolEnv(process.env.INIT_DRY_RUN, false),
  clickhouse: {
    url: clickhouse.url,
    database: process.env.CLICKHOUSE_DATABASE ?? clickhouse.database ?? "default",
    username: process.env.CLICKHOUSE_USERNAME ?? "default",
    password: process.env.CLICKHOUSE_PASSWORD ?? ""
  },
  mysql: {
    uri: process.env.MYSQL_URL ?? "mysql://root:change-me@localhost:3306/analytics",
    username: process.env.MYSQL_USERNAME,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE
  }
};
