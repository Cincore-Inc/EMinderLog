import { resolve } from "node:path";

export type ApiConfig = {
  port: number;
  host: string;
  profilePath: string;
  enableQueryEndpoint: boolean;
  dryRun: boolean;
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

export const config: ApiConfig = {
  port: intEnv(process.env.PORT, 8080),
  host: process.env.HOST ?? "0.0.0.0",
  profilePath: resolve(process.env.API_PROFILE_PATH ?? "setting/profile.json"),
  enableQueryEndpoint: boolEnv(process.env.API_ENABLE_QUERY_ENDPOINT, false),
  dryRun: boolEnv(process.env.API_DRY_RUN, false),
  clickhouse: {
    url: clickhouse.url,
    database: process.env.CLICKHOUSE_DATABASE ?? clickhouse.database ?? "default",
    username: process.env.CLICKHOUSE_USERNAME ?? "default",
    password: process.env.CLICKHOUSE_PASSWORD ?? ""
  }
};
