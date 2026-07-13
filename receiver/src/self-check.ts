import assert from "node:assert/strict";
import { decodePayload } from "./decode.js";
import { extractRows } from "./extract.js";
import type { QueryCriteria, Region } from "./types.js";

const now = Date.now();
const payload = JSON.stringify([
  {
    distinct_id: "user-1",
    anonymous_id: "anon-1",
    type: "track",
    event: "pageview",
    time: now,
    _flush_time: now,
    lib: {
      $lib: "js",
      $lib_method: "code",
      $lib_version: "1.0.0"
    },
    properties: {
      $url: "https://example.com/search?q=abc&secret=1",
      $title: "Search",
      $user_agent: "self-check",
      $is_first_day: "true"
    }
  }
]);

const criteria: QueryCriteria = {
  project: "default",
  token: "token-1",
  data: Buffer.from(payload).toString("base64"),
  gzip: "0",
  crc: "",
  clientIp: "127.0.0.1",
  ua: "self-check"
};

assert.equal(decodePayload(criteria), payload);

const region: Region = {
  clientIp: "127.0.0.1",
  country: "中国",
  province: "上海",
  city: "上海"
};

const rows = extractRows(payload, { ...criteria, data: payload }, region, {
  excludedUrlParams: "secret",
  searchwordKey: "q",
  pathRuleList: []
});

assert.equal(rows.length, 1);
assert.equal(rows[0]?.distinct_id, "user-1");
assert.equal(rows[0]?.url_path, "/search");
assert.equal(rows[0]?.latest_search_keyword, "abc");
assert.equal(rows[0]?.country, "中国");
