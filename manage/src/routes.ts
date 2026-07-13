import type { FastifyInstance, FastifyRequest } from "fastify";
import { randomBytes, randomUUID } from "node:crypto";
import type { ManageConfig } from "./config.js";
import type { Db } from "./db.js";
import type { RedisCache } from "./redis-cache.js";
import { createToken, hashPassword, verifyPassword, verifyToken } from "./auth.js";
import { apiKeyDto, projectDto, userDto, type ApiKeyRow, type ProjectRow, type UserRow } from "./models.js";
import { fail, list, ok } from "./response.js";

type Ctx = {
  config: ManageConfig;
  db: Db;
  cache: RedisCache;
};

function body<T extends Record<string, unknown>>(request: FastifyRequest): T {
  return (request.body ?? {}) as T;
}

function page(bodyValue: Record<string, unknown>): { pageIndex: number; pageSize: number; offset: number } {
  const pageIndex = Math.max(1, Number(bodyValue.pageIndex ?? bodyValue.page ?? 1));
  const pageSize = Math.max(1, Math.min(500, Number(bodyValue.pageSize ?? 20)));
  return { pageIndex, pageSize, offset: (pageIndex - 1) * pageSize };
}

async function currentUser(request: FastifyRequest, config: ManageConfig): Promise<ReturnType<typeof verifyToken>> {
  return verifyToken(config, request.headers.authorization);
}

function validPassword(password: string | undefined): password is string {
  return Boolean(
    password &&
      password.length >= 12 &&
      password.length <= 18 &&
      /[0-9]/.test(password) &&
      /[a-z]/.test(password) &&
      /[A-Z]/.test(password) &&
      /[^0-9A-Za-z]/.test(password)
  );
}

export function registerRoutes(app: FastifyInstance, ctx: Ctx): void {
  const { config, db, cache } = ctx;

  app.get("/health", async () => ({ ok: true }));
  app.get("/", async (request, reply) => {
    const host = request.hostname || request.headers.host || "";
    return reply.redirect(host.includes("localhost") ? "/doc.html" : "/authmanage/doc.html");
  });

  app.post("/auth/login", async (request) => {
    const req = body<{ username?: string; password?: string }>(request);
    if (!req.username || !req.password) return fail("用户名或密码为空", 501);
    const users = await db.query<UserRow>("select * from sys_user where user_name=? limit 1", [req.username]);
    const user = users[0];
    if (!user || !verifyPassword(req.password, user.password)) return fail("用户名或密码错误", 502);
    const token = createToken(config, {
      userId: user.user_id,
      userName: user.user_name,
      displayName: user.display_name
    });
    await db.exec("insert into sys_userlogin(token, create_time, user_name) values(?, now(6), ?)", [token, user.user_name]);
    return ok({ token, displayName: user.display_name, userName: user.user_name }, "成功");
  });

  app.post("/auth/getUser", async (request) => {
    const user = await currentUser(request, config);
    if (!user) return fail("用户未登录", 403);
    return ok({ user: { userName: user.userName, displayName: user.displayName } }, "成功");
  });

  app.post("/auth/modifyPassword", async (request) => {
    const user = await currentUser(request, config);
    if (!user) return fail("用户未登录", 403);
    const req = body<{ oldPassword?: string; oldpassword?: string; newPassword?: string; newpassword?: string }>(request);
    const newPassword = req.newPassword ?? req.newpassword;
    if (!validPassword(newPassword)) return fail("必须包含大小写字母、数字、特殊字符（例如：!@#%&*.）且长度不得小于12位且不超过18位");
    const rows = await db.query<UserRow>("select * from sys_user where user_id=? limit 1", [user.userId]);
    const row = rows[0];
    if (!row) return fail("修改密码失败");
    if (!verifyPassword(req.oldPassword ?? req.oldpassword ?? "", row.password)) return fail("原密码错误");
    await db.exec("update sys_user set password=?, modifytime=now(6) where user_id=?", [hashPassword(newPassword), user.userId]);
    return ok(null, "修改密码成功");
  });

  app.post("/user/get", async (request) => {
    const req = body<{ userId?: string }>(request);
    const rows = await db.query<UserRow>("select * from sys_user where user_id=? limit 1", [req.userId]);
    return ok(rows[0] ? userDto(rows[0]) : null, "成功");
  });

  app.post("/user/add", async (request) => {
    const req = body<{ userName?: string; displayName?: string; password?: string }>(request);
    if (!req.userName || !req.password) return fail("用户名或密码为空");
    const exists = await db.query("select user_id from sys_user where user_name=? limit 1", [req.userName]);
    if (exists.length > 0) return fail("用户已存在");
    const userId = randomUUID();
    await db.exec(
      "insert into sys_user(user_id, user_name, display_name, password, createtime) values(?, ?, ?, ?, now(6))",
      [userId, req.userName, req.displayName ?? req.userName, hashPassword(req.password)]
    );
    return ok({ id: userId }, "成功");
  });

  app.post("/user/edit", async (request) => {
    const req = body<{ userId?: string; displayName?: string; password?: string; oldpassword?: string }>(request);
    if (!req.userId) return fail("userId 为空");
    if (req.password) {
      const rows = await db.query<UserRow>("select * from sys_user where user_id=? limit 1", [req.userId]);
      if (!rows[0] || !req.oldpassword || !verifyPassword(req.oldpassword, rows[0].password)) return fail("密码错误", 502);
      await db.exec("update sys_user set display_name=?, password=?, modifytime=now(6) where user_id=?", [
        req.displayName ?? rows[0].display_name,
        hashPassword(req.password),
        req.userId
      ]);
    } else {
      await db.exec("update sys_user set display_name=?, modifytime=now(6) where user_id=?", [req.displayName, req.userId]);
    }
    return ok(true, "成功");
  });

  app.post("/user/modifyPassword", async (request) => {
    const req = body<{ userId?: string; newPassword?: string; newpassword?: string }>(request);
    const newPassword = req.newPassword ?? req.newpassword;
    if (!req.userId) return fail("userId 为空");
    if (!validPassword(newPassword)) return fail("必须包含大小写字母、数字、特殊字符（例如：!@#%&*.）且长度不得小于12位且不超过18位");
    await db.exec("update sys_user set password=?, modifytime=now(6) where user_id=?", [hashPassword(newPassword), req.userId]);
    return ok(null, "修改密码成功");
  });

  app.post("/user/delete", async (request) => {
    const req = body<{ userId?: string }>(request);
    const rows = await db.query<UserRow>("select * from sys_user where user_id=? limit 1", [req.userId]);
    if (rows[0]?.user_name === "admin") return fail("admin 用户不允许删除");
    await db.exec("delete from sys_user where user_id=?", [req.userId]);
    return ok(true, "成功");
  });

  app.post("/user/getlistpage", async (request) => {
    const req = body<Record<string, unknown>>(request);
    const p = page(req);
    const filters: string[] = [];
    const params: unknown[] = [];
    if (req.userName) {
      filters.push("user_name like ?");
      params.push(`%${req.userName}%`);
    }
    if (req.displayName) {
      filters.push("display_name like ?");
      params.push(`%${req.displayName}%`);
    }
    const where = filters.length ? `where ${filters.join(" and ")}` : "";
    const rows = await db.query<UserRow>(`select * from sys_user ${where} order by user_name asc limit ? offset ?`, [
      ...params,
      p.pageSize,
      p.offset
    ]);
    const total = await db.query<{ total: number }>(`select count(1) as total from sys_user ${where}`, params);
    return ok({ rows: rows.map(userDto), total: Number(total[0]?.total ?? 0) }, "成功");
  });

  app.post("/project/get", async (request) => {
    const req = body<{ id?: string }>(request);
    const rows = await db.query<ProjectRow>("select * from tbl_project where id=? and status <> '已删除' limit 1", [req.id]);
    return ok(rows[0] ? projectDto(rows[0]) : null);
  });

  app.post("/project/add", async (request) => {
    const req = body<Record<string, string | undefined>>(request);
    if (!req.projectName || req.projectName.toLowerCase() === "all") return fail("项目编码不合法");
    const exists = await db.query("select id from tbl_project where project_name=? and status <> '已删除' limit 1", [req.projectName]);
    if (exists.length > 0) return fail(`${req.projectName}项目已存在`);
    const id = randomUUID();
    const token = randomUUID();
    await db.exec(
      "insert into tbl_project(id, project_name, project_display_name, excluded_ip, excluded_ua, excluded_url_params, searchword_key, searchword_category_key, root_urls, status, token, create_time, update_time) values(?,?,?,?,?,?,?,?,?,'已保存',?,now(6),now(6))",
      [
        id,
        req.projectName,
        req.projectDisplayName ?? req.projectName,
        req.excludedIp ?? null,
        req.excludedUa ?? null,
        req.excludedUrlParams ?? null,
        req.searchwordKey ?? null,
        req.searchwordCategoryKey ?? null,
        req.rootUrls ?? "",
        token
      ]
    );
    await cache.reloadProjectSetting();
    return ok({ id, token });
  });

  app.post("/project/edit", async (request) => {
    const req = body<Record<string, string | undefined>>(request);
    if (!req.id) return fail("id 为空");
    await db.exec(
      "update tbl_project set project_display_name=?, excluded_ip=?, excluded_ua=?, excluded_url_params=?, searchword_key=?, searchword_category_key=?, root_urls=?, update_time=now(6) where id=?",
      [
        req.projectDisplayName ?? null,
        req.excludedIp ?? null,
        req.excludedUa ?? null,
        req.excludedUrlParams ?? null,
        req.searchwordKey ?? null,
        req.searchwordCategoryKey ?? null,
        req.rootUrls ?? "",
        req.id
      ]
    );
    await cache.reloadProjectSetting();
    return ok(null);
  });

  app.post("/project/delete", async (request) => {
    const req = body<{ id?: string }>(request);
    await db.exec("update tbl_project set status='已删除', update_time=now(6) where id=?", [req.id]);
    await cache.reloadProjectSetting();
    return ok(null);
  });

  app.post("/project/getlist", async (request) => {
    const req = body<Record<string, unknown>>(request);
    const p = page(req);
    const rows = await db.query<ProjectRow>(
      "select * from tbl_project where status <> '已删除' order by create_time desc limit ? offset ?",
      [p.pageSize, p.offset]
    );
    const total = await db.query<{ total: number }>("select count(1) as total from tbl_project where status <> '已删除'");
    return list(rows.map(projectDto), Number(total[0]?.total ?? 0));
  });

  app.post("/project/getMyList", async () => {
    const rows = await db.query<ProjectRow>("select * from tbl_project where status <> '已删除' order by project_name asc");
    return ok(rows.map(projectDto));
  });

  app.post("/global/getSetting", async () => {
    const rows = await db.query<Record<string, unknown>>("select * from tbl_global_setting limit 1");
    const row = rows[0] ?? {};
    return ok({
      excludedIp: row.excluded_ip ?? null,
      excludedUa: row.excluded_ua ?? null,
      excludedUrlParams: row.excluded_url_params ?? null,
      searchwordKey: row.searchword_key ?? null,
      searchwordCategoryKey: row.searchword_category_key ?? null
    });
  });

  app.post("/global/saveSetting", async (request) => {
    const req = body<Record<string, string | undefined>>(request);
    const existing = await db.query<{ id: string }>("select id from tbl_global_setting limit 1");
    if (existing[0]) {
      await db.exec(
        "update tbl_global_setting set excluded_ip=?, excluded_ua=?, excluded_url_params=?, searchword_key=?, searchword_category_key=?, update_time=now(6) where id=?",
        [req.excludedIp ?? null, req.excludedUa ?? null, req.excludedUrlParams ?? null, req.searchwordKey ?? null, req.searchwordCategoryKey ?? null, existing[0].id]
      );
    } else {
      await db.exec(
        "insert into tbl_global_setting(id, excluded_ip, excluded_ua, excluded_url_params, searchword_key, searchword_category_key, update_time) values(?,?,?,?,?,?,now(6))",
        [randomUUID(), req.excludedIp ?? null, req.excludedUa ?? null, req.excludedUrlParams ?? null, req.searchwordKey ?? null, req.searchwordCategoryKey ?? null]
      );
    }
    await cache.reloadProjectSetting();
    return ok(null);
  });

  app.post("/global/getStat", async () => {
    const rows = await db.query<Record<string, unknown>>("select * from tbl_project_stat order by project_name asc");
    return ok(rows);
  });

  app.post("/apikey/add", async (request) => {
    const req = body<{ displayName?: string; expiresAt?: string; username?: string; userId?: string }>(request);
    const user = (await currentUser(request, config)) ?? {
      userId: req.userId ?? "manual",
      userName: req.username ?? "admin",
      displayName: req.username ?? "admin"
    };
    const id = randomUUID();
    const apiKey = randomBytes(32).toString("hex");
    await db.exec(
      "insert into tbl_api_key(id, user_id, username, api_key, display_name, status, expires_at, created_at, updated_at) values(?,?,?,?,?,'启用',?,now(6),now(6))",
      [id, user.userId, user.userName, apiKey, req.displayName ?? "API Key", req.expiresAt ?? null]
    );
    await cache.cacheApiKey(apiKey, { userId: user.userId, user: { userName: user.userName, displayName: user.displayName } }, req.expiresAt ? new Date(req.expiresAt) : null);
    return ok({ id, apiKey });
  });

  app.post("/apikey/get", async (request) => {
    const req = body<{ id?: string }>(request);
    const rows = await db.query<ApiKeyRow>("select * from tbl_api_key where id=? limit 1", [req.id]);
    return ok(rows[0] ? apiKeyDto(rows[0]) : null);
  });

  app.post("/apikey/edit", async (request) => {
    const req = body<{ id?: string; displayName?: string; status?: string; expiresAt?: string | null }>(request);
    const rows = await db.query<ApiKeyRow>("select * from tbl_api_key where id=? limit 1", [req.id]);
    if (!rows[0]) return fail("密钥不存在");
    await db.exec("update tbl_api_key set display_name=?, status=?, expires_at=?, updated_at=now(6) where id=?", [
      req.displayName ?? rows[0].display_name,
      req.status ?? rows[0].status,
      req.expiresAt ?? null,
      req.id
    ]);
    if ((req.status ?? rows[0].status) === "启用") {
      await cache.cacheApiKey(rows[0].api_key, { userId: rows[0].user_id, user: { userName: rows[0].username } }, req.expiresAt ? new Date(req.expiresAt) : null);
    } else {
      await cache.removeApiKey(rows[0].api_key);
    }
    return ok(null);
  });

  app.post("/apikey/delete", async (request) => {
    const req = body<{ id?: string }>(request);
    const rows = await db.query<ApiKeyRow>("select * from tbl_api_key where id=? limit 1", [req.id]);
    if (rows[0]) await cache.removeApiKey(rows[0].api_key);
    await db.exec("delete from tbl_api_key where id=?", [req.id]);
    return ok(null);
  });

  app.post("/apikey/list", async (request) => {
    const req = body<Record<string, unknown>>(request);
    const p = page(req);
    const rows = await db.query<ApiKeyRow>("select * from tbl_api_key order by created_at desc limit ? offset ?", [p.pageSize, p.offset]);
    const total = await db.query<{ total: number }>("select count(1) as total from tbl_api_key");
    return list(rows.map(apiKeyDto), Number(total[0]?.total ?? 0));
  });
}
