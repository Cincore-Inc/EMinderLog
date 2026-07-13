import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { loadProfile } from "./profile.js";
import { ok } from "./response.js";
import { runQuery } from "./query.js";
import { implementedReportPaths, reportRouteCount } from "./reports.js";

const dir = await mkdtemp(join(tmpdir(), "eminderlog-api-"));
try {
  const profile = await loadProfile(join(dir, "profile.json"));
  assert.match(profile.clientId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(ok({ value: 1 }), { code: 200, msg: "获取成功", data: { value: 1 } });
  assert.equal(implementedReportPaths().length, reportRouteCount);
  assert.ok(implementedReportPaths().includes("/flow/getFlow"));
  assert.ok(implementedReportPaths().includes("/appCrashed/getPage"));
  assert.ok(implementedReportPaths().includes("/download/exportVisitorList"));
  await assert.rejects(
    () =>
      runQuery(
        {
          port: 0,
          host: "127.0.0.1",
          profilePath: "",
          enableQueryEndpoint: true,
          dryRun: true,
          clickhouse: { url: "http://localhost:8123", database: "default", username: "default", password: "" }
        },
        { sql: "delete from x" }
      ),
    /only SELECT/
  );
} finally {
  await rm(dir, { recursive: true, force: true });
}
