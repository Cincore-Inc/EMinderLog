import assert from "node:assert/strict";
import { extractRows } from "./extract.js";
import { parseKafkaLine } from "./message.js";
import { extractPathRules } from "./project-cache.js";

const now = Date.now();
const event = {
  distinct_id: "did-1",
  anonymous_id: "anon-1",
  type: "track",
  event: "ViewPage",
  time: now,
  _flush_time: now + 10,
  lib: { $lib: "js", $lib_method: "code", $lib_version: "1.0.0" },
  properties: {
    $url: "https://example.com/order/123?r=1&q=shoe",
    $url_path: "/",
    $user_agent: "Mozilla/5.0",
    $title: "Home",
    $screen_height: 1080,
    $screen_width: 1920
  }
};

const line = `${now},shop,tok,crc1,0,127.0.0.1,${JSON.stringify(event)}`;
const parsed = parseKafkaLine(line);
assert.ok(parsed);
assert.equal(parsed.criteria.project, "shop");
assert.equal(parsed.criteria.token, "tok");
assert.equal(parsed.criteria.crc, "crc1");

const pathRuleList = extractPathRules("{OrderID},(?<=order/)[\\d]+");
const rows = extractRows(parsed.payload, parsed.criteria, { clientIp: "127.0.0.1", country: "中国", province: "上海", city: "上海" }, {
  excludedUrlParams: "r",
  searchwordKey: "q",
  pathRuleList
});

assert.equal(rows.length, 1);
assert.equal(rows[0]?.project_name, "shop");
assert.equal(rows[0]?.project_token, "tok");
assert.equal(rows[0]?.latest_search_keyword, "shoe");
assert.equal(rows[0]?.url_path, "/order/{OrderID}");
assert.equal(rows[0]?.country, "中国");
