import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { InitConfig } from "./config.js";

export const DEFAULT_SCRIPT_ORDER = [
  "area_detail_bydate",
  "visituri_summary_bydate",
  "flow_trend_bydate",
  "flow_trend_byhour",
  "searchword_detail_bydate",
  "channel_detail_bydate",
  "device_detail_bydate",
  "sourcesite_detail_bydate",
  "crashed_detail_bydate",
  "user_pv_bydate",
  "user_visit_bydate",
  "user_visittime_bydate",
  "visitor_detail_bydate",
  "visitor_life_bydate",
  "visituri_detail_bydate",
  "visitor_detail_byinfo",
  "visitor_detail_bysession"
] as const;

function dateOnly(input: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${input.getFullYear()}-${pad(input.getMonth() + 1)}-${pad(input.getDate())}`;
}

function addDays(input: Date, days: number): Date {
  const result = new Date(input);
  result.setDate(result.getDate() + days);
  return result;
}

export function scriptFileName(name: string): string {
  return name.replaceAll("-", "_");
}

export async function readClickHouseScript(config: InitConfig, name: string): Promise<string> {
  const file = join(config.resourcePath, "scripts", `${scriptFileName(name)}.sql`);
  return readFile(file, "utf8");
}

export async function readMysqlInitScript(config: InitConfig): Promise<string> {
  return readFile(join(config.resourcePath, "scripts_init", "mysql", "mysql_analytics.sql"), "utf8");
}

export function renderClickHouseSql(
  sql: string,
  config: Pick<InitConfig, "logDb" | "eventSessionAcrossDay">,
  scriptName: string,
  now = new Date()
): string {
  let rendered = sql.replaceAll("${ANALYTICS_LOG_DB}", config.logDb);
  const calDate = dateOnly(now);
  const previousDate = dateOnly(addDays(now, -(config.eventSessionAcrossDay - 1)));
  rendered = rendered.replaceAll(":cal_date", calDate);
  rendered = rendered.replaceAll(":previous_date", previousDate);

  if (scriptName.toLowerCase() === "visitor_life_bydate") {
    rendered = rendered.replaceAll(":before_date_1", dateOnly(addDays(now, -1)));
    rendered = rendered.replaceAll(":before_date_2", dateOnly(addDays(now, -2)));
    rendered = rendered.replaceAll(":before_date_3", dateOnly(addDays(now, -3)));
  }

  return rendered;
}

export function optimizeSql(config: Pick<InitConfig, "logDb">, scriptName: string): string {
  return `optimize table ${config.logDb}.${scriptFileName(scriptName)} FINAL SETTINGS optimize_skip_merged_partitions=1`;
}
