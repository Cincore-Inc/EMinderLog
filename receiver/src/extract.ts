import type { LogRow, ProjectSetting, QueryCriteria, Region } from "./types.js";

type JsonObject = Record<string, unknown>;

function str(value: unknown): string {
  if (value == null) return "";
  return String(value);
}

function num(value: unknown): number | null {
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function localDateTime(ms: number): { dateTime: string; date: string; hour: string } | null {
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;

  const pad = (value: number, size = 2) => String(value).padStart(size, "0");
  const ymd = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const hour = pad(date.getHours());
  return {
    dateTime: `${ymd} ${hour}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`,
    date: ymd,
    hour
  };
}

function getObject(value: unknown): JsonObject {
  return value != null && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {};
}

function processPathRule(rawUriPath: string, projectSetting: ProjectSetting | undefined): string {
  let uriPath = rawUriPath;
  for (const rule of projectSetting?.pathRuleList ?? []) {
    uriPath = uriPath.replace(new RegExp(rule.value, "g"), rule.target);
  }
  return uriPath;
}

function parseUrlPath(rawUrl: string, projectSetting: ProjectSetting | undefined): string {
  if (!rawUrl) return "/";
  try {
    const hash = rawUrl.lastIndexOf("#");
    let path = "/";
    if (hash !== -1) {
      const queryAfterHash = rawUrl.indexOf("?", hash + 1);
      path = queryAfterHash === -1 ? rawUrl.slice(hash) : rawUrl.slice(hash, queryAfterHash);
    } else if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
      path = new URL(rawUrl).pathname || "/";
    } else {
      const query = rawUrl.indexOf("?");
      path = query === -1 ? rawUrl : rawUrl.slice(0, query);
    }
    if (!path.startsWith("/") && path.includes("/")) path = `/${path}`;
    return processPathRule(path, projectSetting);
  } catch {
    return "/";
  }
}

function excludedUrl(rawUrl: string, excludedParams: string | undefined): string {
  if (!rawUrl || !excludedParams) return rawUrl;
  const names = excludedParams
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
  if (names.length === 0) return rawUrl;

  try {
    const url = new URL(rawUrl);
    for (const name of names) {
      if (url.searchParams.has(name)) url.searchParams.set(name, "");
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}

function searchword(rawUrl: string, keys: string | undefined): string {
  if (!rawUrl || !keys) return "";
  const keySet = new Set(keys.split(",").map((item) => item.trim()).filter(Boolean));
  if (keySet.size === 0) return "";

  try {
    const url = rawUrl.startsWith("http://") || rawUrl.startsWith("https://")
      ? new URL(rawUrl)
      : new URL(rawUrl, "http://local");
    for (const [key, value] of url.searchParams.entries()) {
      if (keySet.has(key)) return value;
      if (keySet.has(value)) return key;
    }
  } catch {
    return "";
  }
  return "";
}

function ipExcluded(excludedIp: string | undefined, clientIp: string): boolean {
  if (!excludedIp || !clientIp) return false;
  return excludedIp
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean)
    .some((rule) => {
      if (rule === clientIp) return true;
      const pattern = `^${rule.split(".").map((part) => (part === "*" ? "\\d{1,3}" : part)).join("\\.")}$`;
      return new RegExp(pattern).test(clientIp);
    });
}

function uaExcluded(excludedUa: string | undefined, userAgent: string): boolean {
  if (!excludedUa || !userAgent) return false;
  return excludedUa
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean)
    .some((rule) => new RegExp(rule).test(userAgent));
}

function isValid(row: LogRow, anonymousId: string, projectSetting: ProjectSetting | undefined): boolean {
  const time = Number(row.time);
  const flushTime = Number(row.flush_time);
  if (!Number.isFinite(time) || !Number.isFinite(flushTime)) return false;
  if (flushTime - time > 60_000 || flushTime <= 0 || time <= 0) return false;
  if (!anonymousId || !row.distinct_id) return false;
  if (!row.log_time) return false;
  if (ipExcluded(projectSetting?.excludedIp, row.client_ip)) return false;
  if (uaExcluded(projectSetting?.excludedUa, row.user_agent)) return false;
  return true;
}

export function extractRows(
  decodedPayload: string,
  criteria: QueryCriteria,
  region: Region,
  projectSetting: ProjectSetting | undefined
): LogRow[] {
  const parsed = JSON.parse(decodedPayload) as unknown;
  const events = Array.isArray(parsed) ? parsed : [parsed];
  const rows: LogRow[] = [];

  for (const event of events) {
    const json = getObject(event);
    const properties = getObject(json.properties);
    const identities = getObject(json.identities);
    const lib = getObject(json.lib);

    const time = Number(json.time ?? 0);
    const flushTime = Number(json._flush_time ?? time);
    const logTime = localDateTime(time);
    const rawUrl = str(properties.$url);
    let urlPath = str(properties.$url_path);
    const libName = str(lib.$lib);
    if (libName.toLowerCase() === "js" && (!urlPath || urlPath === "/")) {
      urlPath = parseUrlPath(rawUrl, projectSetting);
    } else {
      urlPath = processPathRule(urlPath, projectSetting);
    }

    const distinctId = str(json.distinct_id);
    const anonymousId = str(json.anonymous_id) || distinctId;
    const userKey = str(identities.user_key);
    const userAgent = str(properties.$user_agent) || criteria.ua || "";

    const row: LogRow = {
      distinct_id: distinctId,
      typeContext: str(json.type),
      event: str(json.event),
      time: String(time || 0),
      track_id: str(json._track_id),
      flush_time: String(flushTime || 0),
      identity_cookie_id: str(identities.$identity_cookie_id),
      lib: libName,
      lib_method: str(lib.$lib_method),
      lib_version: str(lib.$lib_version),
      timezone_offset: str(properties.$timezone_offset),
      screen_height: str(properties.$screen_height),
      screen_width: str(properties.$screen_width),
      viewport_height: str(properties.$viewport_height),
      viewport_width: str(properties.$viewport_width),
      referrer: str(properties.$referrer),
      url: excludedUrl(rawUrl, projectSetting?.excludedUrlParams),
      url_path: urlPath,
      title: str(properties.$title),
      latest_referrer: str(properties.$latest_referrer),
      latest_search_keyword: str(properties.$latest_search_keyword),
      latest_traffic_source_type: str(properties.$latest_traffic_source_type),
      is_first_day: str(properties.$is_first_day),
      is_first_time: str(properties.$is_first_time),
      referrer_host: str(properties.$referrer_host),
      log_time: logTime?.dateTime ?? "",
      stat_date: logTime?.date ?? "",
      stat_hour: logTime?.hour ?? "",
      element_id: str(properties.$element_id),
      project_name: criteria.project ?? "default",
      client_ip: criteria.clientIp ?? "",
      country: region.country || str(properties.$country),
      province: region.province || str(properties.$province),
      city: region.city || str(properties.$city),
      app_id: str(properties.$app_id),
      app_name: str(properties.$app_name),
      app_state: str(properties.$app_state),
      app_version: str(lib.$app_version),
      brand: str(properties.$brand),
      browser: str(properties.$browser),
      browser_version: str(properties.$browser_version),
      carrier: str(properties.$carrier),
      device_id: str(properties.$device_id),
      element_class_name: str(properties.$element_class_name),
      element_content: str(properties.$element_content),
      element_name: str(properties.$element_name),
      element_position: str(properties.$element_position),
      element_selector: str(properties.$element_selector),
      element_target_url: str(properties.$element_target_url),
      element_type: str(properties.$element_type),
      first_channel_ad_id: str(properties.$first_channel_ad_id),
      first_channel_adgroup_id: str(properties.$first_channel_adgroup_id),
      first_channel_campaign_id: str(properties.$first_channel_campaign_id),
      first_channel_click_id: str(properties.$first_channel_click_id),
      first_channel_name: str(properties.$first_channel_name),
      latest_landing_page: str(properties.$latest_landing_page),
      latest_referrer_host: str(properties.$latest_referrer_host),
      latest_scene: str(properties.$latest_scene),
      latest_share_method: str(properties.$latest_share_method),
      latest_utm_campaign: str(properties.$latest_utm_campaign),
      latest_utm_content: str(properties.$latest_utm_content),
      latest_utm_medium: str(properties.$latest_utm_medium),
      latest_utm_source: str(properties.$latest_utm_source),
      latest_utm_term: str(properties.$latest_utm_term),
      latitude: num(properties.$latitude),
      longitude: num(properties.$longitude),
      manufacturer: str(properties.$manufacturer),
      matched_key: str(properties.$matched_key),
      matching_key_list: str(properties.$matching_key_list),
      model: str(properties.$model),
      network_type: str(properties.$network_type),
      os: str(properties.$os),
      os_version: str(properties.$os_version),
      receive_time: str(properties.$receive_time),
      screen_name: str(properties.$screen_name),
      screen_orientation: str(properties.$screen_orientation),
      short_url_key: str(properties.$short_url_key),
      short_url_target: str(properties.$short_url_target),
      source_package_name: str(properties.$source_package_name),
      track_signup_original_id: str(properties.$track_signup_original_id),
      user_agent: userAgent,
      utm_campaign: str(properties.$utm_campaign),
      utm_content: str(properties.$utm_content),
      utm_matching_type: str(properties.$utm_matching_type),
      utm_medium: str(properties.$utm_medium),
      utm_source: str(properties.$utm_source),
      utm_term: str(properties.$utm_term),
      viewport_position: num(properties.$viewport_position),
      wifi: str(properties.$wifi),
      kafka_data_time: String(Math.floor(Date.now() / 1000)),
      project_token: criteria.token ?? "",
      crc: criteria.crc ?? "",
      is_compress: criteria.gzip ?? "0",
      event_duration: num(properties.event_duration ?? properties.$event_duration) ?? 0,
      user_key: userKey,
      is_logined: userKey ? 1 : 0,
      download_channel: str(properties.DownloadChannel),
      event_session_id: str(properties.$event_session_id),
      raw_url: rawUrl,
      create_time: localDateTime(Date.now())?.dateTime ?? "",
      app_crashed_reason: str(properties.app_crashed_reason)
    };

    const internalSearchKeyword = searchword(rawUrl, projectSetting?.searchwordKey);
    if (internalSearchKeyword && !row.latest_search_keyword) {
      row.latest_search_keyword = internalSearchKeyword;
    }

    if (isValid(row, anonymousId, projectSetting)) rows.push(row);
  }

  return rows;
}
