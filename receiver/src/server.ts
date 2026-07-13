import Fastify from "fastify";
import { config } from "./config.js";
import { decodePayload, kafkaLine, parseCriteria } from "./decode.js";
import { extractRows } from "./extract.js";
import { ProjectCache } from "./project-cache.js";
import { Sinks } from "./sinks.js";

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    transport: process.env.NODE_ENV === "production" ? undefined : { target: "pino-pretty" }
  },
  bodyLimit: Number.parseInt(process.env.BODY_LIMIT ?? "10485760", 10)
});

app.addContentTypeParser(
  ["application/x-www-form-urlencoded", "text/plain", "application/octet-stream"],
  { parseAs: "string" },
  (_request, body, done) => done(null, body)
);

const cache = new ProjectCache(config);
const sinks = new Sinks(config);

function clientIp(headers: Record<string, unknown>, fallback: string): string {
  const forwarded = String(headers["x-forwarded-for"] ?? "");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? "";
  const proxy = String(headers["proxy-client-ip"] ?? headers["wl-proxy-client-ip"] ?? "");
  return proxy || fallback;
}

app.get("/health", async () => ({ ok: true }));

app.route({
  method: ["GET", "POST"],
  url: "/api/gp",
  handler: async (request, reply) => {
    const criteria = parseCriteria(request.query, request.body);
    criteria.gzip = criteria.gzip ?? "0";
    criteria.crc = criteria.crc ?? "";
    criteria.clientIp = clientIp(request.headers, request.ip);
    criteria.ua = String(request.headers["user-agent"] ?? "");

    if (!criteria.project) {
      request.log.warn("missing project");
      return reply.code(200).send("");
    }

    if (config.requireProjectSetting && !cache.hasProject(criteria.project)) {
      request.log.warn({ project: criteria.project }, "unknown project");
      return reply.code(200).send("");
    }

    const decoded = decodePayload(criteria);
    if (!decoded) {
      request.log.warn({ project: criteria.project }, "empty payload");
      return reply.code(200).send("");
    }

    criteria.data = decoded;

    if (!config.enableSimpleVersion) {
      await sinks.sendKafka(kafkaLine(criteria));
      return reply.code(200).send(config.dryRun ? { ok: true, mode: "kafka", dryRun: true } : "");
    }

    const region = await cache.getRegion(criteria.clientIp);
    const projectSetting = cache.getProjectSetting(criteria.project);
    const rows = extractRows(decoded, criteria, region, projectSetting);
    await sinks.insertRows(rows);
    return reply.code(200).send(config.dryRun ? { ok: true, mode: "clickhouse", dryRun: true, rows: rows.length } : "");
  }
});

async function main(): Promise<void> {
  await cache.start();
  await sinks.start();

  const close = async () => {
    app.log.info("stopping receiver");
    await sinks.stop();
    await cache.stop();
    await app.close();
  };
  process.once("SIGINT", () => void close());
  process.once("SIGTERM", () => void close());

  await app.listen({ host: config.host, port: config.port });
}

main().catch((error) => {
  app.log.error(error);
  process.exit(1);
});
