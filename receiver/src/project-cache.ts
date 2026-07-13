import { createClient, type RedisClientType } from "redis";
import type { AppConfig } from "./config.js";
import type { ProjectSetting, Region } from "./types.js";

export class ProjectCache {
  private readonly redis: RedisClientType | undefined;
  private readonly settings = new Map<string, ProjectSetting>();
  private refreshTimer: NodeJS.Timeout | undefined;

  constructor(private readonly config: AppConfig) {
    this.redis = config.disableRedis ? undefined : createClient(config.redis);
  }

  async start(): Promise<void> {
    if (!this.redis) return;
    this.redis.on("error", (error) => {
      console.error("redis error", error);
    });
    await this.redis.connect();
    await this.refresh();
    this.refreshTimer = setInterval(() => {
      this.refresh().catch((error) => console.error("refresh project cache error", error));
    }, 30_000);
    this.refreshTimer.unref();
  }

  async stop(): Promise<void> {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    await this.redis?.quit();
  }

  hasProject(project: string | undefined): boolean {
    if (!project) return false;
    return this.settings.has(project);
  }

  getProjectSetting(project: string | undefined): ProjectSetting | undefined {
    return this.settings.get(project ?? "") ?? this.settings.get("default-global");
  }

  async getRegion(clientIp: string): Promise<Region> {
    if (!this.redis) return { clientIp, country: "", province: "", city: "" };
    const value = await this.redis.hGet("ClientIpRegionHash", clientIp);
    if (!value) return { clientIp, country: "", province: "", city: "" };

    const parts = value.split(",");
    return {
      clientIp,
      country: parts[1] ?? "",
      province: parts[2] ?? "",
      city: parts[3] ?? ""
    };
  }

  private async refresh(): Promise<void> {
    if (!this.redis) return;
    const content = await this.redis.get("ProjectSettingKey");
    if (!content) return;

    const parsed = JSON.parse(content) as Record<string, ProjectSetting>;
    this.settings.clear();
    for (const [project, setting] of Object.entries(parsed)) {
      this.settings.set(project, {
        ...setting,
        pathRuleList: extractPathRules(setting.uriPathRules)
      });
    }
  }
}

function extractPathRules(content: string | undefined): ProjectSetting["pathRuleList"] {
  if (!content) return [];
  return content
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const index = line.indexOf(",");
      if (index === -1) return undefined;
      return {
        target: line.slice(0, index),
        value: line.slice(index + 1)
      };
    })
    .filter((rule): rule is NonNullable<ProjectSetting["pathRuleList"]>[number] => Boolean(rule));
}
