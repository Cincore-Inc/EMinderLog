import assert from "node:assert/strict";
import { optimizeSql, renderClickHouseSql, scriptFileName } from "./scripts.js";

const rendered = renderClickHouseSql(
  "use ${ANALYTICS_LOG_DB}; select ':cal_date', ':previous_date', ':before_date_1';",
  { logDb: "analytics", eventSessionAcrossDay: 2 },
  "visitor_life_bydate",
  new Date("2026-07-12T08:00:00+08:00")
);

assert.equal(scriptFileName("flow-trend-bydate"), "flow_trend_bydate");
assert.match(rendered, /use analytics/);
assert.match(rendered, /2026-07-12/);
assert.match(rendered, /2026-07-11/);
assert.equal(
  optimizeSql({ logDb: "analytics" }, "flow-trend-bydate"),
  "optimize table analytics.flow_trend_bydate FINAL SETTINGS optimize_skip_merged_partitions=1"
);
