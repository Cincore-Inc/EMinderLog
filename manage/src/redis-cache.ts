import { createClient, type RedisClientType } from "redis";
import type { ManageConfig } from "./config.js";
import type { Db } from "./db.js";

export class RedisCache {
  private readonly client: RedisClientType | undefined;

  constructor(private readonly config: ManageConfig, private readonly db: Db) {
    this.client = config.disableRedis ? undefined : createClient(config.redis);
  }

  async start(): Promise<void> {
    if (!this.client) return;
    this.client.on("error", (error) => console.error("redis error", error));
    await this.client.connect();
  }

  async stop(): Promise<void> {
    await this.client?.quit();
  }

  async reloadProjectSetting(): Promise<void> {
    if (!this.client || this.config.dryRun) return;
    const projects = await this.db.query<Record<string, unknown>>(
      "select project_name, excluded_ip, excluded_ua, excluded_url_params, searchword_key, searchword_category_key, root_urls from tbl_project where status <> 'Deleted' and status <> '已删除'"
    );
    const globals = await this.db.query<Record<string, unknown>>("select * from tbl_global_setting limit 1");
    const result: Record<string, unknown> = {};
    for (const row of projects) {
      const name = String(row.project_name ?? "");
      if (!name) continue;
      result[name] = camelProjectSetting(row);
    }
    result["default-global"] = camelProjectSetting(globals[0] ?? {});
    await this.client.set("ProjectSettingKey", JSON.stringify(result));
  }

  async cacheApiKey(apiKey: string, loginUser: unknown, expiresAt?: Date | null): Promise<void> {
    if (!this.client || this.config.dryRun) return;
    const key = `eminderlog:apikey:${apiKey}`;
    const value = JSON.stringify(loginUser);
    if (expiresAt) {
      const seconds = Math.max(1, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
      await this.client.set(key, value, { EX: seconds });
    } else {
      await this.client.set(key, value);
    }
  }

  async removeApiKey(apiKey: string): Promise<void> {
    if (!this.client || this.config.dryRun) return;
    await this.client.del(`eminderlog:apikey:${apiKey}`);
  }
}

function camelProjectSetting(row: Record<string, unknown>): Record<string, unknown> {
  return {
    excludedIp: row.excluded_ip ?? null,
    excludedUa: row.excluded_ua ?? null,
    excludedUrlParams: row.excluded_url_params ?? null,
    searchwordKey: row.searchword_key ?? null,
    searchwordCategoryKey: row.searchword_category_key ?? null,
    rootUrls: row.root_urls ?? null
  };
}
