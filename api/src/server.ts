import Fastify from "fastify";
import { config } from "./config.js";
import { loadProfile } from "./profile.js";
import { fail, ok } from "./response.js";
import { runQuery, type QueryRequest } from "./query.js";
import { registerReportRoutes } from "./reports.js";

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    transport: process.env.NODE_ENV === "production" ? undefined : { target: "pino-pretty" }
  }
});

app.get("/health", async () => ({ ok: true }));

app.get("/profile", async () => ok(await loadProfile(config.profilePath)));

registerReportRoutes(app, config);

app.post<{ Body: QueryRequest }>("/query", async (request, reply) => {
  if (!config.enableQueryEndpoint) {
    return reply.code(404).send(fail("query endpoint disabled", 404));
  }

  try {
    return ok(await runQuery(config, request.body), "查询成功");
  } catch (error) {
    request.log.warn({ error }, "query failed");
    return reply.code(400).send(fail(error instanceof Error ? error.message : "query failed", 400));
  }
});

async function main(): Promise<void> {
  await app.listen({ host: config.host, port: config.port });
}

main().catch((error) => {
  app.log.error(error);
  process.exit(1);
});
