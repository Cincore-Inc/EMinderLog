import Fastify from "fastify";
import { config } from "./config.js";
import { createDb } from "./db.js";
import { RedisCache } from "./redis-cache.js";
import { registerRoutes } from "./routes.js";

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    transport: process.env.NODE_ENV === "production" ? undefined : { target: "pino-pretty" }
  }
});

const db = createDb(config);
const cache = new RedisCache(config, db);

registerRoutes(app, { config, db, cache });

async function main(): Promise<void> {
  await cache.start();
  const close = async () => {
    await cache.stop();
    await db.close();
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
