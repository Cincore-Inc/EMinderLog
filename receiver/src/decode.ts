import { gunzipSync } from "node:zlib";
import type { QueryCriteria } from "./types.js";

function asRecord(value: unknown): Record<string, string> {
  if (value == null || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry != null) result[key] = String(entry);
  }
  return result;
}

function parseBody(body: unknown): Record<string, string> {
  if (body == null) return {};
  if (Buffer.isBuffer(body)) return parseBody(body.toString("utf8"));
  if (typeof body !== "string") return asRecord(body);

  const trimmed = body.trim();
  if (!trimmed) return {};

  if (trimmed.startsWith("{")) {
    try {
      return asRecord(JSON.parse(trimmed));
    } catch {
      return {};
    }
  }

  const params = new URLSearchParams(trimmed);
  const result: Record<string, string> = {};
  for (const [key, value] of params.entries()) {
    result[key] = value;
  }
  return result;
}

function decodeMaybeUri(value: string): string {
  if (/[+/=]/.test(value)) return value;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function parseCriteria(query: unknown, body: unknown): QueryCriteria {
  return {
    ...asRecord(query),
    ...parseBody(body)
  };
}

export function decodePayload(criteria: QueryCriteria): string | null {
  const encoded = criteria.data_list ?? criteria.data;
  if (!encoded) return null;

  const raw = Buffer.from(decodeMaybeUri(encoded), "base64");
  if ((criteria.gzip ?? "0") === "1") {
    return gunzipSync(raw).toString("utf8");
  }
  return raw.toString("utf8");
}

export function kafkaLine(criteria: QueryCriteria): string {
  return [
    Date.now(),
    criteria.project ?? "",
    criteria.token ?? "",
    criteria.crc ?? "",
    criteria.gzip ?? "0",
    criteria.clientIp ?? "",
    criteria.data ?? ""
  ].join(",");
}
