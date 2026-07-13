import { Kafka, type Consumer } from "kafkajs";
import { config } from "./config.js";
import { extractRows } from "./extract.js";
import { parseKafkaLine } from "./message.js";
import { ProjectCache } from "./project-cache.js";
import { ClickHouseSink } from "./sink.js";
import type { LogRow } from "./types.js";

const cache = new ProjectCache(config);
const sink = new ClickHouseSink(config);
let consumer: Consumer | undefined;
let keepAlive: NodeJS.Timeout | undefined;

async function processLine(line: string): Promise<LogRow[]> {
  const parsed = parseKafkaLine(line);
  if (!parsed) return [];
  const region = await cache.getRegion(parsed.criteria.clientIp);
  const projectSetting = cache.getProjectSetting(parsed.criteria.project);
  return extractRows(parsed.payload, parsed.criteria, region, projectSetting);
}

async function flush(rows: LogRow[]): Promise<void> {
  if (rows.length === 0) return;
  await sink.insertRows(rows);
  console.log(JSON.stringify({ processedRows: rows.length, dryRun: config.dryRun }));
}

async function startKafka(): Promise<void> {
  const kafka = new Kafka({ clientId: config.kafka.clientId, brokers: config.kafka.brokers });
  consumer = kafka.consumer({ groupId: config.kafka.groupId });
  await consumer.connect();
  await consumer.subscribe({ topic: config.kafka.topic, fromBeginning: config.kafka.fromBeginning });
  await consumer.run({
    autoCommit: false,
    eachBatchAutoResolve: false,
    eachBatch: async ({ batch, heartbeat, isRunning, isStale, resolveOffset, commitOffsetsIfNecessary }) => {
      const rows: LogRow[] = [];
      for (const message of batch.messages) {
        if (!isRunning() || isStale()) break;
        const line = message.value?.toString("utf8") ?? "";
        try {
          rows.push(...(await processLine(line)));
        } catch (error) {
          console.error(JSON.stringify({ malformedOffset: message.offset, error: error instanceof Error ? error.message : String(error) }));
        }
        if (rows.length >= config.batchSize) {
          await flush(rows.splice(0, rows.length));
        }
        resolveOffset(message.offset);
        await heartbeat();
      }
      await flush(rows);
      await commitOffsetsIfNecessary();
    }
  });
  console.log(JSON.stringify({ running: true, topic: config.kafka.topic, groupId: config.kafka.groupId }));
}

async function close(): Promise<void> {
  if (keepAlive) clearInterval(keepAlive);
  await consumer?.disconnect();
  await sink.close();
  await cache.stop();
}

async function main(): Promise<void> {
  await cache.start();
  if (config.sampleMessage) await flush(await processLine(config.sampleMessage));

  process.once("SIGINT", () => void close().finally(() => process.exit(0)));
  process.once("SIGTERM", () => void close().finally(() => process.exit(0)));

  if (config.disableKafka) {
    console.log(JSON.stringify({ running: true, kafka: "disabled", dryRun: config.dryRun }));
    keepAlive = setInterval(() => undefined, 3_600_000);
    return;
  }

  await startKafka();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
