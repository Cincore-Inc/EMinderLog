export type ManageConfig = {
  port: number;
  host: string;
  dryRun: boolean;
  disableRedis: boolean;
  tokenSecret: string;
  tokenExpireMinutes: number;
  mysql: {
    uri: string;
    username?: string;
    password?: string;
    database?: string;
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

function mysqlUri(input: string): string {
  if (input.startsWith("jdbc:mysql://")) {
    const raw = input.slice("jdbc:".length);
    return raw.replace("?", "?");
  }
  return input;
}

export const config: ManageConfig = {
  port: intEnv(process.env.PORT, 8080),
  host: process.env.HOST ?? "0.0.0.0",
  dryRun: boolEnv(process.env.MANAGE_DRY_RUN, false),
  disableRedis: boolEnv(process.env.MANAGE_DISABLE_REDIS, false),
  tokenSecret: process.env.TOKEN_SECRET ?? "change-me",
  tokenExpireMinutes: intEnv(process.env.TOKEN_EXPIRE_MINUTES, 300),
  mysql: {
    uri: mysqlUri(process.env.MYSQL_URL ?? "mysql://root:change-me@localhost:3306/analytics"),
    username: process.env.MYSQL_USERNAME,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE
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
