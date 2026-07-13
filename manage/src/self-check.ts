import assert from "node:assert/strict";
import { hashPassword, verifyPassword, createToken, verifyToken } from "./auth.js";
import { projectDto, userDto } from "./models.js";
import { ok } from "./response.js";

const hash = hashPassword("Change-me-123!");
assert.equal(verifyPassword("Change-me-123!", hash), true);
assert.equal(verifyPassword("wrong", hash), false);

const config = {
  port: 0,
  host: "127.0.0.1",
  dryRun: true,
  disableRedis: true,
  tokenSecret: "test",
  tokenExpireMinutes: 5,
  mysql: { uri: "mysql://root:pw@localhost:3306/analytics" },
  redis: { socket: { host: "localhost", port: 6379 }, database: 0 }
};
const token = createToken(config, { userId: "u1", userName: "admin", displayName: "管理员" });
assert.equal(verifyToken(config, `Bearer ${token}`)?.userName, "admin");

assert.deepEqual(ok({ id: 1 }), { code: 200, msg: null, data: { id: 1 } });
assert.equal(projectDto({ id: "p1", project_name: "default", project_display_name: "Default", excluded_ip: null, excluded_ua: null, excluded_url_params: null, searchword_key: null, searchword_category_key: null, root_urls: "", status: "已保存", token: "t" }).projectName, "default");
assert.equal(userDto({ user_id: "u1", user_name: "admin", display_name: "管理员", password: "" }).userName, "admin");
