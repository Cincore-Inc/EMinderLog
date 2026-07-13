import { readFile } from "node:fs/promises";
import { createClient, type RedisClientType } from "redis";
import type { ProcessingConfig } from "./config.js";
import type { PathRule, ProjectSetting, Region } from "./types.js";

export class ProjectCache {
  private readonly redis: RedisClientType | undefined;
  private readonly settings = new Map<string, ProjectSetting>();
  private refreshTimer: NodeJS.Timeout | undefined;

  constructor(private readonly config: ProcessingConfig) {
    this.redis = config.disableRedis ? undefined : createClient(config.redis);
  }

  async start(): Promise<void> {
    if (this.config.projectSettingFile) await this.loadProjectSettingFile(this.config.projectSettingFile);
    if (!this.redis) return;
    this.redis.on("error", (error) => console.error("redis error", error));
    await this.redis.connect();
    await this.loadProjectSettingsFromRedis();
    this.refreshTimer = setInterval(() => void this.loadProjectSettingsFromRedis(), 60_000);
  }

  async stop(): Promise<void> {
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    await this.redis?.quit();
  }

  getProjectSetting(projectName: string | undefined): ProjectSetting | undefined {
    return this.settings.get(projectName ?? "") ?? this.settings.get("default-global");
  }

  async getRegion(clientIp: string | undefined): Promise<Region> {
    const ip = clientIp ?? "";
    if (!this.redis || !ip) return { clientIp: ip, country: "", province: "", city: "" };
    const cached = await this.redis.hGet("ClientIpRegionHash", ip);
    if (!cached) return { clientIp: ip, country: "", province: "", city: "" };
    const parts = cached.split(",");
    return {
      clientIp: ip,
      country: parts[1] ?? "",
      province: parts[2] ?? "",
      city: parts[3] ?? ""
    };
  }

  private async loadProjectSettingFile(file: string): Promise<void> {
    const content = await readFile(file, "utf8");
    this.loadProjectSettings(JSON.parse(content) as Record<string, ProjectSetting>);
  }

  private async loadProjectSettingsFromRedis(): Promise<void> {
    if (!this.redis) return;
    const content = await this.redis.get("ProjectSettingKey");
    if (!content) return;
    this.loadProjectSettings(JSON.parse(content) as Record<string, ProjectSetting>);
  }

  private loadProjectSettings(input: Record<string, ProjectSetting>): void {
    this.settings.clear();
    for (const [name, setting] of Object.entries(input)) {
      this.settings.set(name, {
        ...setting,
        pathRuleList: setting.pathRuleList ?? extractPathRules(setting.uriPathRules)
      });
    }
  }
}

export function extractPathRules(content: string | undefined): PathRule[] {
  if (!content) return [];
  return content
    .split("\n")
    .map((line) => {
      const comma = line.indexOf(",");
      if (comma <= 0) return null;
      return { target: line.slice(0, comma), value: line.slice(comma + 1) };
    })
    .filter((rule): rule is PathRule => rule != null);
}
