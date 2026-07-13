import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createClient } from "@clickhouse/client";
import type { ApiConfig } from "./config.js";
import { ok } from "./response.js";

type AnyRow = Record<string, unknown>;
type Body = Record<string, unknown>;

const metricSelect =
  "sum(pv) as pv,sum(uv) as uv,sum(new_uv) as new_uv,sum(ip_count) as ip_count,sum(visit_count) as visit_count,sum(visit_time) as visit_time,sum(bounce_count) as bounce_count";

const flowZero = {
  pv: 0,
  uv: 0,
  newUv: 0,
  ipCount: 0,
  visitCount: 0,
  visitTime: 0,
  bounceCount: 0,
  avgVisitTime: 0,
  avgPv: 0,
  bounceRate: 0,
  newUvRate: 0
};

type FlowSummary = typeof flowZero;

export const reportRouteCount = 60;

function body(request: FastifyRequest): Body {
  return (request.body ?? {}) as Body;
}

function sqlString(value: unknown): string {
  return `'${String(value ?? "").replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
}

function text(req: Body, key: string): string {
  const value = req[key];
  return value == null ? "" : String(value);
}

function int(req: Body, key: string, fallback: number): number {
  const parsed = Number(req[key]);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function page(req: Body): { size: number; offset: number } {
  const size = Math.min(500, int(req, "pageSize", 20));
  const num = int(req, "pageNum", int(req, "pageIndex", 1));
  return { size, offset: (num - 1) * size };
}

function camelKey(key: string): string {
  return key.replace(/_([a-z])/g, (_, char: string) => char.toUpperCase());
}

function camelRow(row: AnyRow): AnyRow {
  const result: AnyRow = {};
  for (const [key, value] of Object.entries(row)) result[camelKey(key)] = value;
  return result;
}

function camelRows(rows: AnyRow[]): AnyRow[] {
  return rows.map(camelRow);
}

function metric(row: AnyRow | undefined, key: string): number {
  const value = row?.[key] ?? row?.[camelKey(key)] ?? 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function flowSummary(row?: AnyRow): FlowSummary {
  const pv = metric(row, "pv");
  const uv = metric(row, "uv");
  const newUv = metric(row, "new_uv");
  const visitCount = metric(row, "visit_count");
  const visitTime = metric(row, "visit_time");
  const bounceCount = metric(row, "bounce_count");
  return {
    ...flowZero,
    pv,
    uv,
    newUv,
    ipCount: metric(row, "ip_count"),
    visitCount,
    visitTime,
    bounceCount,
    avgVisitTime: visitCount ? visitTime / visitCount : 0,
    avgPv: visitCount ? pv / visitCount : 0,
    bounceRate: visitCount ? bounceCount / visitCount : 0,
    newUvRate: uv ? newUv / uv : 0
  };
}

function withRates(row: AnyRow, total?: AnyRow): AnyRow {
  const summary = flowSummary(row);
  const totalPv = metric(total, "pv");
  const totalVisit = metric(total, "visit_count");
  const totalIp = metric(total, "ip_count");
  return {
    ...camelRow(row),
    ...summary,
    pvRate: totalPv ? summary.pv / totalPv : 0,
    visitCountRate: totalVisit ? summary.visitCount / totalVisit : 0,
    ipCountRate: totalIp ? summary.ipCount / totalIp : 0
  };
}

function dateOnly(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const raw = String(value ?? "");
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : "";
}

function dateWhere(req: Body, alias = "t"): string[] {
  const start = dateOnly(req.startTime);
  const end = dateOnly(req.endTime);
  const filters: string[] = [];
  if (start) filters.push(`${alias}.stat_date >= toDate(${sqlString(start)})`);
  if (end) filters.push(`${alias}.stat_date <= toDate(${sqlString(end)})`);
  return filters;
}

function arrayValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === "string" && value.trim()) return value.split(",").map((item) => item.trim()).filter(Boolean);
  return [];
}

function channelValues(value: unknown): string[] {
  return arrayValues(value).map((item) => {
    if (item === "AndroidApp") return "Android";
    if (item === "iOSApp") return "iOS";
    return item;
  });
}

function inFilter(column: string, values: string[]): string | null {
  return values.length ? `${column} in (${values.map(sqlString).join(",")})` : null;
}

type FilterFlags = {
  project?: boolean;
  channel?: boolean;
  country?: boolean;
  province?: boolean;
  visitorType?: boolean;
};

function filters(req: Body, alias = "t", extra: string[] = [], flags: FilterFlags = {}): string {
  const enabled = {
    project: flags.project ?? true,
    channel: flags.channel ?? true,
    country: flags.country ?? true,
    province: flags.province ?? true,
    visitorType: flags.visitorType ?? true
  };
  const parts = [...dateWhere(req, alias), ...extra];
  const projectName = text(req, "projectName");
  const country = text(req, "country");
  const province = text(req, "province");
  const visitorType = text(req, "visitorType");
  const channel = inFilter(`${alias}.lib`, channelValues(req.channel));
  if (enabled.project && projectName) parts.push(`${alias}.project_name = ${sqlString(projectName)}`);
  if (enabled.country && country) parts.push(`${alias}.country = ${sqlString(country)}`);
  if (enabled.province && province) parts.push(`${alias}.province = ${sqlString(province)}`);
  if (enabled.visitorType && visitorType) parts.push(`${alias}.is_first_day = ${sqlString(visitorType === "new" ? "true" : visitorType === "old" ? "false" : visitorType)}`);
  if (enabled.channel && channel) parts.push(channel);
  return parts.length ? ` where ${parts.join(" and ")}` : "";
}

function order(req: Body, allowed: string[], fallback: string): string {
  const requested = text(req, "sortName").replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`);
  const name = allowed.includes(requested) ? requested : fallback;
  const direction = text(req, "sortOrder").toLowerCase() === "ascending" || text(req, "sortOrder").toLowerCase() === "asc" ? "asc" : "desc";
  return ` order by ${name} ${direction}`;
}

class Reports {
  constructor(private readonly config: ApiConfig) {}

  async rows(sql: string): Promise<AnyRow[]> {
    if (this.config.dryRun) return [];
    const client = createClient({
      url: this.config.clickhouse.url,
      database: this.config.clickhouse.database,
      username: this.config.clickhouse.username,
      password: this.config.clickhouse.password
    });
    try {
      const result = await client.query({ query: sql, format: "JSONEachRow" });
      return (await result.json<AnyRow>()).map(camelRow);
    } finally {
      await client.close();
    }
  }

  async one(sql: string): Promise<AnyRow> {
    return (await this.rows(sql))[0] ?? {};
  }

  async summary(table: string, req: Body, extra: string[] = [], flags?: FilterFlags): Promise<AnyRow> {
    return flowSummary(await this.one(`select ${metricSelect} from ${table} t${filters(req, "t", extra, flags)}`));
  }

  async paged(table: string, req: Body, dimensionSelect: string, groupBy: string, extra: string[] = [], flags?: FilterFlags): Promise<AnyRow> {
    const p = page(req);
    const where = filters(req, "t", extra, flags);
    const rows = await this.rows(
      `select ${dimensionSelect},${metricSelect} from ${table} t${where} group by ${groupBy}${order(req, ["pv", "uv", "new_uv", "ip_count", "visit_count", "visit_time", "bounce_count"], "pv")} limit ${p.offset},${p.size}`
    );
    const total = await this.one(`select count(1) as total from (select ${groupBy} from ${table} t${where} group by ${groupBy})`);
    const totalRow = await this.one(`select ${metricSelect} from ${table} t${where}`);
    return { rows: rows.map((row) => withRates(row, totalRow)), total: metric(total, "total") };
  }

  async top(table: string, req: Body, key: string, alias: string, extra: string[] = [], limit = 10, flags?: FilterFlags): Promise<AnyRow[]> {
    const where = filters(req, "t", extra, flags);
    const rows = await this.rows(`select ${key} as ${alias},${metricSelect} from ${table} t${where} group by ${key} order by pv desc limit ${limit}`);
    const total = await this.one(`select ${metricSelect} from ${table} t${where}`);
    return rows.map((row) => withRates(row, total));
  }

  async flow(req: Body): Promise<AnyRow> {
    const current = await this.summary("flow_trend_bydate", req);
    return { current, previous: flowZero, samePeriod: flowZero, currentPrediction: current };
  }

  async trend(req: Body): Promise<AnyRow[]> {
    const day = text(req, "timeType").toLowerCase() === "day";
    const table = day ? "flow_trend_byhour" : "flow_trend_bydate";
    const time = day ? "stat_hour" : "toString(stat_date)";
    const rows = await this.rows(`select ${time} as stat_time,${metricSelect} from ${table} t${filters(req)} group by stat_time order by stat_time asc`);
    return rows.map((row) => ({ statTime: row.statTime, ...flowSummary(row) }));
  }

  async visitorSummary(req: Body): Promise<AnyRow> {
    const rows = await this.rows(`select is_first_day,${metricSelect} from visitor_detail_bydate t${filters(req)} group by is_first_day`);
    return {
      oldVisitor: flowSummary(rows.find((row) => row.isFirstDay === "false")),
      newVisitor: flowSummary(rows.find((row) => row.isFirstDay === "true"))
    };
  }

  async visitorList(req: Body): Promise<AnyRow> {
    const p = page(req);
    const where = filters(req, "t", text(req, "distinctId") ? [`t.distinct_id = ${sqlString(text(req, "distinctId"))}`] : []);
    const rows = await this.rows(
      `select distinct_id,is_first_day,max(latest_time) as latest_time,${metricSelect} from visitor_summary_byvisitor t${where} group by distinct_id,is_first_day order by latest_time desc limit ${p.offset},${p.size}`
    );
    const total = await this.one(`select count(1) as total from (select distinct_id from visitor_summary_byvisitor t${where} group by distinct_id)`);
    return {
      rows: rows.map((row) => ({
        ...withRates(row),
        distinctId: row.distinctId,
        visitorType: row.isFirstDay === "true" ? "新访客" : "老访客"
      })),
      total: metric(total, "total")
    };
  }

  async visitorSessions(req: Body): Promise<AnyRow> {
    const p = page(req);
    const extra = text(req, "distinctId") ? [`t.distinct_id = ${sqlString(text(req, "distinctId"))}`] : [];
    const where = filters(req, "t", extra);
    const rows = await this.rows(`select * from visitor_detail_bysession t${where} order by latest_time desc limit ${p.offset},${p.size}`);
    const total = await this.one(`select count(1) as total from visitor_detail_bysession t${where}`);
    return { rows, total: metric(total, "total") };
  }

  async visitorSessionUris(req: Body): Promise<AnyRow> {
    const p = page(req);
    const extra = [
      text(req, "distinctId") ? `t.distinct_id = ${sqlString(text(req, "distinctId"))}` : "",
      text(req, "eventSessionId") ? `t.event_session_id = ${sqlString(text(req, "eventSessionId"))}` : ""
    ].filter(Boolean);
    const where = filters(req, "t", extra);
    const rows = await this.rows(`select distinct_id,raw_url as uri,event_session_id,log_time,title,event from log_analysis t${where} order by log_time desc limit ${p.offset},${p.size}`);
    const total = await this.one(`select count(1) as total from log_analysis t${where}`);
    return { rows, total: metric(total, "total") };
  }

  async visitorInfo(req: Body): Promise<AnyRow> {
    const extra = text(req, "distinctId") ? [`t.distinct_id = ${sqlString(text(req, "distinctId"))}`] : [];
    return (await this.rows(`select * from visitor_detail_byinfo t${filters(req, "t", extra)} order by latest_time desc limit 1`))[0] ?? {};
  }

  async areaTotal(req: Body): Promise<AnyRow> {
    return this.summary("area_detail_bydate", req, ["t.country = '中国'", "t.province = 'all'", "t.city = 'all'"]);
  }

  async visitUriTotal(req: Body): Promise<AnyRow> {
    const row = await this.summary("visituri_detail_bydate", req, ["t.uri = 'all'", "t.title = 'all'", "t.uri_path = 'all'"]);
    return { ...row, exitCount: 0, downPvCount: 0, exitRate: 0 };
  }

  async visitUriTree(req: Body): Promise<AnyRow> {
    const rows = await this.rows(`select uri_path,count(1) as total,sum(pv) as pv from visituri_detail_bydate t${filters(req, "t", ["t.uri_path <> ''", "t.uri_path <> 'all'"])} group by uri_path order by pv desc limit 500`);
    return { rows: rows.map((row) => ({ path: row.uriPath, label: row.uriPath, value: row.pv, children: [] })), total: rows.length };
  }

  async osDetail(req: Body): Promise<AnyRow[]> {
    return this.rows(
      `select os,count(1) as pv,countDistinct(distinct_id) as uv,countDistinct(client_ip) as ip_count from log_analysis t${filters(req, "t", ["t.os <> ''"], { visitorType: false })} group by os order by pv desc limit 50`
    );
  }

  async userVisit(table: string, req: Body): Promise<AnyRow[]> {
    return this.rows(`select * from ${table} t${filters(req)} order by stat_date asc`);
  }

  async crashSummary(req: Body, grouped = false): Promise<AnyRow[]> {
    const group = grouped ? "lib,app_version,model" : "stat_date,lib,app_version,model";
    return this.rows(
      `select ${group},sum(visit_count) as visit_count,sum(crashed_count) as crashed_count,sum(uv) as uv,sum(crashed_uv) as crashed_uv,sum(ip_count) as ip_count from crashed_detail_bydate t${filters(req)} group by ${group} order by crashed_count desc`
    );
  }

  async crashTrend(req: Body): Promise<AnyRow[]> {
    const rows = await this.rows(
      `select toString(stat_date) as stat_time,sum(visit_count) as visit_count,sum(crashed_count) as crashed_count,sum(uv) as uv,sum(crashed_uv) as crashed_uv from crashed_detail_bydate t${filters(req)} group by stat_time order by stat_time asc`
    );
    return rows.map((row) => ({
      ...row,
      pvRate: metric(row, "visit_count") ? metric(row, "crashed_count") / metric(row, "visit_count") : 0
    }));
  }

  async crashPage(req: Body): Promise<AnyRow> {
    const p = page(req);
    const extra = ["t.event = '$AppCrashed'"];
    if (text(req, "version")) extra.push(`t.app_version = ${sqlString(text(req, "version"))}`);
    if (text(req, "model")) extra.push(`t.model = ${sqlString(text(req, "model"))}`);
    const where = filters(req, "t", extra);
    const rows = await this.rows(`select app_version,lib,os,os_version,model,log_time,event_session_id,app_crashed_reason from log_analysis t${where} order by log_time desc limit ${p.offset},${p.size}`);
    const total = await this.one(`select count(1) as total from log_analysis t${where}`);
    return { rows, total: metric(total, "total") };
  }

  async crashPagedSummary(req: Body): Promise<AnyRow> {
    const p = page(req);
    const where = filters(req);
    const rows = await this.rows(
      `select lib,app_version,model,sum(visit_count) as visit_count,sum(crashed_count) as crashed_count,sum(uv) as uv,sum(crashed_uv) as crashed_uv,sum(ip_count) as ip_count from crashed_detail_bydate t${where} group by lib,app_version,model order by crashed_count desc limit ${p.offset},${p.size}`
    );
    const total = await this.one(`select count(1) as total from (select lib,app_version,model from crashed_detail_bydate t${where} group by lib,app_version,model)`);
    return { rows, total: metric(total, "total") };
  }

  async logAnalysisList(req: Body): Promise<AnyRow> {
    const p = page(req);
    const extra = text(req, "distinctId") ? [`t.distinct_id = ${sqlString(text(req, "distinctId"))}`] : [];
    const where = filters(req, "t", extra);
    const rows = await this.rows(`select * from log_analysis t${where} order by log_time desc limit ${p.offset},${p.size}`);
    const total = await this.one(`select count(1) as total from log_analysis t${where}`);
    return { rows, total: metric(total, "total") };
  }

  async csv(table: string, req: Body): Promise<string> {
    const rows = await this.rows(`select * from ${table} t${filters(req)} limit 5000`);
    const headers = Object.keys(rows[0] ?? { empty: "" });
    return [headers.join(","), ...rows.map((row) => headers.map((key) => JSON.stringify(row[key] ?? "")).join(","))].join("\n");
  }
}

function sendCsv(reply: FastifyReply, name: string, csv: string): FastifyReply {
  return reply
    .header("content-type", "text/csv; charset=utf-8")
    .header("content-disposition", `attachment; filename="${name}.csv"`)
    .send(csv);
}

function post(app: FastifyInstance, path: string, handler: (report: Reports, req: Body, reply: FastifyReply) => Promise<unknown>): void {
  app.post(path, async (request, reply) => ok(await handler(new Reports((app as unknown as { apiConfig: ApiConfig }).apiConfig), body(request), reply)));
}

export function registerReportRoutes(app: FastifyInstance, config: ApiConfig): void {
  (app as unknown as { apiConfig: ApiConfig }).apiConfig = config;

  post(app, "/flow/getFlow", (r, req) => r.flow(req));
  post(app, "/flow/getFlowTrend", (r, req) => r.trend(req));
  post(app, "/flow/getFlowTrendDetail", (r, req) => r.paged("flow_trend_bydate", req, "toString(t.stat_date) as stat_time", "stat_time"));
  post(app, "/flow/getFlowTotal", (r, req) => r.summary("flow_trend_bydate", req));
  post(app, "/flow/getFlowDetail", (r, req) => r.paged("flow_trend_bydate", req, "toString(t.stat_date) as stat_time,t.lib", "stat_time,t.lib"));
  post(app, "/flow/getFlowDetailByCompare", (r, req) => r.paged("flow_trend_bydate", req, "toString(t.stat_date) as stat_time,t.lib", "stat_time,t.lib"));

  post(app, "/visitor/getVisitor", (r, req) => r.visitorSummary(req));
  post(app, "/visitor/getVisitorTotal", (r, req) => r.summary("visitor_detail_bydate", req));
  post(app, "/visitor/getVisitorDetail", (r, req) => r.paged("visitor_detail_bydate", req, "t.is_first_day,t.lib", "t.is_first_day,t.lib"));
  post(app, "/visitor/getVisitorChannel", (r, req) => r.top("visitor_detail_bydate", req, "t.lib", "channel"));
  post(app, "/visitor/getVisitorList", (r, req) => r.visitorList(req));
  post(app, "/visitor/getVisitorSessionList", (r, req) => r.visitorSessions(req));
  post(app, "/visitor/getVisitorSessionUriList", (r, req) => r.visitorSessionUris(req));
  post(app, "/visitor/getVisitorDetailinfo", (r, req) => r.visitorInfo(req));
  post(app, "/visitor/getLogAnalysisList", (r, req) => r.logAnalysisList(req));
  post(app, "/visitor/getVisitorProfile", (r, req) => r.visitorInfo(req));

  post(app, "/area/getArea", (r, req) => r.top("area_detail_bydate", req, "t.province", "province", ["t.country = '中国'", "t.province <> 'all'", "t.city = 'all'"]));
  post(app, "/area/getAreaDetailList", (r, req) => r.paged("area_detail_bydate", req, "t.country,t.province", "t.country,t.province", ["t.province <> 'all'"]));
  post(app, "/area/getAreaDetailCountryList", (r, req) => r.paged("area_detail_bydate", req, "t.country", "t.country", ["t.country <> 'all'", "t.province = 'all'"]));
  post(app, "/area/getAreaDetailCountryListByCompare", (r, req) => r.paged("area_detail_bydate", req, "t.country", "t.country", ["t.country <> 'all'", "t.province = 'all'"]));
  post(app, "/area/getAreaDetailProvinceListByCompare", (r, req) => r.paged("area_detail_bydate", req, "t.province", "t.province", ["t.country = '中国'", "t.province <> 'all'", "t.city = 'all'"]));
  post(app, "/area/getAreaDetailCityList", (r, req) => r.top("area_detail_bydate", req, "t.city", "city", [text(req, "province") ? `t.province = ${sqlString(text(req, "province"))}` : "t.city <> 'all'"]));
  post(app, "/area/getAreaDetailTotal", (r, req) => r.areaTotal(req));
  post(app, "/area/getAreaDetailTop10", (r, req) => r.top("area_detail_bydate", req, "t.province", "province", ["t.country = '中国'", "t.province <> 'all'", "t.city = 'all'"]));

  post(app, "/channel/getChannelDetail", (r, req) => r.paged("channel_detail_bydate", req, "t.lib as channel", "t.lib"));
  post(app, "/channel/getChannelList", (r, req) => r.top("channel_detail_bydate", req, "t.lib", "channel"));

  post(app, "/device/getDeviceDetail", (r, req) => r.top("device_detail_bydate", req, "t.device", "device", ["t.device <> 'all'"]));
  post(app, "/device/getDeviceDetailList", (r, req) => r.paged("device_detail_bydate", req, "t.device", "t.device", ["t.device <> 'all'"]));
  post(app, "/os/getOsDetail", (r, req) => r.osDetail(req));

  post(app, "/searchword/getSearchWordTop10", (r, req) => r.top("searchword_detail_bydate", req, "t.searchword", "word", ["t.searchword <> 'all'"]));
  post(app, "/searchword/getSearchWordDetail", (r, req) => r.paged("searchword_detail_bydate", req, "t.searchword as word", "t.searchword", ["t.searchword <> 'all'"]));

  post(app, "/sourcewebsite/getSourceWebsite", (r, req) => r.top("sourcesite_detail_bydate", req, "t.sourcesite", "website", ["t.sourcesite <> 'all'"]));
  post(app, "/sourcewebsite/getSourceWebSiteTop10", (r, req) => r.top("sourcesite_detail_bydate", req, "t.sourcesite", "website", ["t.sourcesite <> 'all'"]));
  post(app, "/sourcewebsite/getSourceWebSiteDetailTop10", (r, req) => r.top("sourcesite_detail_bydate", req, "t.sourcesite", "website", ["t.sourcesite <> 'all'"]));
  post(app, "/sourcewebsite/getSourceWebSiteDetail", (r, req) => r.paged("sourcesite_detail_bydate", req, "t.sourcesite as website", "t.sourcesite", ["t.sourcesite <> 'all'"]));
  post(app, "/sourcewebsite/getSourceWebSiteTotal", (r, req) => r.summary("sourcesite_detail_bydate", req));

  post(app, "/visituri/getVisitUri", (r, req) => r.top("visituri_summary_bydate", req, "t.uri", "uri", ["t.uri <> 'all'"], 10, { country: false, province: false, visitorType: false }));
  post(app, "/visituri/getVisitUriTotal", (r, req) => r.visitUriTotal(req));
  post(app, "/visituri/getVisitUriDetailList", (r, req) => r.paged("visituri_detail_bydate", req, "t.uri,t.uri_path,t.title", "t.uri,t.uri_path,t.title", ["t.uri <> 'all'", "t.uri_path <> ''"]));
  post(app, "/visituri/getVisitUriPathTreeTotal", (r, req) => r.visitUriTree(req));
  post(app, "/visituri/getVisitUriListOfUriPath", (r, req) => r.top("visituri_detail_bydate", req, "t.uri", "uri", [text(req, "uriPath") ? `t.uri_path = ${sqlString(text(req, "uriPath"))}` : "t.uri_path <> ''"]));

  post(app, "/uservisit/getUserVisit", (r, req) => r.userVisit("user_visit_bydate", req));
  post(app, "/uservisit/getUserVisitTime", (r, req) => r.userVisit("user_visittime_bydate", req));
  post(app, "/uservisit/getUserPv", (r, req) => r.userVisit("user_pv_bydate", req));
  post(app, "/uservisit/getUserLatestTime", (r, req) => r.userVisit("visitor_summary_byvisitor", req));

  post(app, "/appCrashed/totalSummary", (r, req) => r.crashSummary(req));
  post(app, "/appCrashed/trendSummary", (r, req) => r.crashTrend(req));
  post(app, "/appCrashed/groupedSummary", (r, req) => r.crashSummary(req, true));
  post(app, "/appCrashed/getPagedSummary", (r, req) => r.crashPagedSummary(req));
  post(app, "/appCrashed/getPage", (r, req) => r.crashPage(req));

  const downloads: Record<string, string> = {
    exportFlowTrendDetail: "flow_trend_bydate",
    exportSearchWordDetail: "searchword_detail_bydate",
    exportAreaDetail: "area_detail_bydate",
    exportVisitUriDetail: "visituri_detail_bydate",
    exportSourceWebsiteDetail: "sourcesite_detail_bydate",
    exportVisitorDetail: "visitor_detail_bydate",
    exportDeviceDetail: "device_detail_bydate",
    exportChannelDetail: "channel_detail_bydate",
    exportVisitorList: "visitor_summary_byvisitor",
    exportVisitor: "visitor_life_bydate"
  };
  for (const [name, table] of Object.entries(downloads)) {
    app.post(`/download/${name}`, async (request, reply) => sendCsv(reply, name, await new Reports(config).csv(table, body(request))));
  }
}

export function implementedReportPaths(): string[] {
  return [
    "/flow/getFlow",
    "/flow/getFlowTrend",
    "/flow/getFlowTrendDetail",
    "/flow/getFlowTotal",
    "/flow/getFlowDetail",
    "/flow/getFlowDetailByCompare",
    "/visitor/getVisitor",
    "/visitor/getVisitorTotal",
    "/visitor/getVisitorDetail",
    "/visitor/getVisitorChannel",
    "/visitor/getVisitorList",
    "/visitor/getVisitorSessionList",
    "/visitor/getVisitorSessionUriList",
    "/visitor/getVisitorDetailinfo",
    "/visitor/getLogAnalysisList",
    "/visitor/getVisitorProfile",
    "/area/getArea",
    "/area/getAreaDetailList",
    "/area/getAreaDetailCountryList",
    "/area/getAreaDetailCountryListByCompare",
    "/area/getAreaDetailProvinceListByCompare",
    "/area/getAreaDetailCityList",
    "/area/getAreaDetailTotal",
    "/area/getAreaDetailTop10",
    "/channel/getChannelDetail",
    "/channel/getChannelList",
    "/device/getDeviceDetail",
    "/device/getDeviceDetailList",
    "/os/getOsDetail",
    "/searchword/getSearchWordTop10",
    "/searchword/getSearchWordDetail",
    "/sourcewebsite/getSourceWebsite",
    "/sourcewebsite/getSourceWebSiteTop10",
    "/sourcewebsite/getSourceWebSiteDetailTop10",
    "/sourcewebsite/getSourceWebSiteDetail",
    "/sourcewebsite/getSourceWebSiteTotal",
    "/visituri/getVisitUri",
    "/visituri/getVisitUriTotal",
    "/visituri/getVisitUriDetailList",
    "/visituri/getVisitUriPathTreeTotal",
    "/visituri/getVisitUriListOfUriPath",
    "/uservisit/getUserVisit",
    "/uservisit/getUserVisitTime",
    "/uservisit/getUserPv",
    "/uservisit/getUserLatestTime",
    "/appCrashed/totalSummary",
    "/appCrashed/trendSummary",
    "/appCrashed/groupedSummary",
    "/appCrashed/getPagedSummary",
    "/appCrashed/getPage",
    ...Object.keys({
      exportFlowTrendDetail: "",
      exportSearchWordDetail: "",
      exportAreaDetail: "",
      exportVisitUriDetail: "",
      exportSourceWebsiteDetail: "",
      exportVisitorDetail: "",
      exportDeviceDetail: "",
      exportChannelDetail: "",
      exportVisitorList: "",
      exportVisitor: ""
    }).map((name) => `/download/${name}`)
  ];
}
